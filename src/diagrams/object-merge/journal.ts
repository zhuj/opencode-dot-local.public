import { randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { type FileHandle, link, lstat, open, opendir, realpath, unlink } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { optionalStat, sameEntry } from "../../lib/vault/owner-binding.ts";
import { DomainError } from "../contracts.js";
import {
  type DiagramMetadataDirectory,
  type PinnedDiagramRecord,
  withDiagramMetadata,
} from "../dot-local/durable-metadata.js";
import { prepareLegacyDiagramDirectory } from "../dot-local/mount-paths.js";
import { type OuterMergeLease, SourceFiles } from "../dot-local/source-files.js";
import type { SourceLeaseRetryRuntime } from "../dot-local/source-lease-admission.js";
import { evolutionDigest } from "../view-evolution/state.js";

export interface ObjectMergeJournalOptions {
  artifactDirectory: string;
  now?: () => number;
  maxEntryBytes?: number;
  maxStorageBytes?: number;
  maxPlans?: number;
  maxReceipts?: number;
  maxPending?: number;
  minimumReceiptAgeMs?: number;
  /** Internal timing seam for deterministic source-lease admission tests. */
  leaseRetryRuntime?: SourceLeaseRetryRuntime;
}
type Kind = "plan" | "intent" | "receipt";
interface Envelope<T> {
  version: 1;
  kind: Kind;
  modelId: string;
  id: string;
  digest: string;
  value: T;
}
interface Entry {
  name: string;
  kind: Kind;
  bytes: number;
  time: number;
}
const pendingTemporary =
  /^\.pending-[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}\.json$/;
const payloadHashOf = (value: unknown): unknown =>
  value !== null && typeof value === "object" ? Reflect.get(value, "payloadHash") : undefined;
const hasCode = (error: unknown, code: string) =>
  !!error && typeof error === "object" && Reflect.get(error, "code") === code;
const storageError = () =>
  new DomainError(
    "OBJECT_MERGE_STORAGE_INVALID",
    "Merge recovery storage requires bounded regular files in a real directory.",
    [],
    409,
  );

/** Immutable, bounded review/recovery records. Source models and historical artifacts live elsewhere. */
export class ObjectMergeJournal {
  readonly directory: string;
  readonly maxEntryBytes: number;
  private readonly maxStorageBytes: number;
  private readonly now: () => number;
  private ready?: Promise<void>;
  constructor(private readonly options: ObjectMergeJournalOptions) {
    this.directory = join(resolve(options.artifactDirectory), "object-merges");
    this.maxEntryBytes = options.maxEntryBytes ?? 32 * 1024 * 1024;
    this.maxStorageBytes = options.maxStorageBytes ?? 256 * 1024 * 1024;
    this.now = options.now ?? Date.now;
    for (const [label, value] of Object.entries({
      maxEntryBytes: this.maxEntryBytes,
      maxStorageBytes: this.maxStorageBytes,
      maxPlans: options.maxPlans ?? 32,
      maxReceipts: options.maxReceipts ?? 128,
      maxPending: options.maxPending ?? 32,
    }))
      if (!Number.isSafeInteger(value) || value < 1)
        throw new DomainError(
          "OBJECT_MERGE_CONFIG_INVALID",
          `${label} must be a positive safe integer.`,
        );
  }
  private async writable(): Promise<void> {
    if (!this.ready) {
      const pending = this.initialize();
      this.ready = pending;
      void pending.catch(() => {
        if (this.ready === pending) this.ready = undefined;
      });
    }
    await this.ready;
  }
  private async exists(): Promise<boolean> {
    try {
      for (const path of [resolve(this.options.artifactDirectory), this.directory]) {
        const info = await lstat(path);
        if (!info.isDirectory() || info.isSymbolicLink()) throw storageError();
      }
      return true;
    } catch (error) {
      if (hasCode(error, "ENOENT")) return false;
      throw error;
    }
  }
  private async initialize(): Promise<void> {
    const parent = resolve(this.options.artifactDirectory);
    await prepareLegacyDiagramDirectory(parent);
    const parentInfo = await lstat(parent);
    if (!parentInfo.isDirectory() || parentInfo.isSymbolicLink()) throw storageError();
    await prepareLegacyDiagramDirectory(this.directory);
    const info = await lstat(this.directory);
    if (!info.isDirectory() || info.isSymbolicLink()) throw storageError();
  }
  private filename(kind: Kind, modelId: string, id: string): string {
    return `${kind}-${evolutionDigest([modelId, id])}.json`;
  }
  async lock<T>(key: string, work: (verify: () => Promise<void>) => Promise<T>): Promise<T> {
    return this.lockWithSettlement(key, (lease) => work(lease.verify));
  }

  private async lockWithSettlement<T>(
    key: string,
    work: (lease: OuterMergeLease) => Promise<T>,
  ): Promise<T> {
    await this.writable();
    // Fixed shards bound lease-directory growth even for unknown caller model IDs.
    // A collision only serializes independent applies; receipt identity stays full.
    const scope = key === "inventory" ? "inventory" : `apply-${evolutionDigest(key).slice(0, 1)}`;
    const leases = join(this.directory, ".leases"),
      path = join(leases, scope);
    for (const directory of [leases, path]) {
      await prepareLegacyDiagramDirectory(directory);
      const info = await lstat(directory);
      if (!info.isDirectory() || info.isSymbolicLink()) throw storageError();
    }
    // Reuse descriptor confinement, process admission, atomic owner publication,
    // nonce verification and proven-dead same-host reaping from source storage.
    const lease = new SourceFiles(path, {
      existing: true,
      leaseRetryRuntime: this.options.leaseRetryRuntime,
    });
    try {
      return await lease.withOuterMergeLease(work);
    } catch (error) {
      if (error instanceof DomainError && error.code === "SOURCE_BUSY")
        throw new DomainError(
          "OBJECT_MERGE_BUSY",
          "Another reviewed merge holds the recovery lease. Retry with the same request ID after it finishes; unknown or live lock owners are never removed.",
          error.details,
          409,
        );
      throw error;
    }
  }
  private async withMetadata<T>(
    work: (metadata: DiagramMetadataDirectory) => Promise<T>,
    verify: () => Promise<void>,
  ) {
    const artifactRoot = dirname(this.directory);
    const logicalRoot = dirname(artifactRoot);
    const root = await realpath(logicalRoot);
    return withDiagramMetadata(root, [basename(artifactRoot), "object-merges"], work, {
      invalid: storageError,
      anchorOnlyParent: true,
      tooLarge: () =>
        new DomainError(
          "OBJECT_MERGE_STORAGE_LIMIT",
          "The recovery record exceeds its byte limit.",
          [],
          413,
        ),
      verify: async () => {
        await verify();
        if ((await realpath(logicalRoot)) !== root) throw storageError();
      },
    });
  }

  private parseEnvelope<T>(filename: string, contents: string): Envelope<T> {
    try {
      const value = JSON.parse(contents) as Envelope<T>;
      if (
        value?.version !== 1 ||
        !["plan", "intent", "receipt"].includes(value.kind) ||
        typeof value.modelId !== "string" ||
        typeof value.id !== "string" ||
        this.filename(value.kind, value.modelId, value.id) !== filename ||
        evolutionDigest({
          kind: value.kind,
          modelId: value.modelId,
          id: value.id,
          value: value.value,
        }) !== value.digest
      )
        throw new DomainError(
          "OBJECT_MERGE_RECORD_INVALID",
          "The recovery record failed identity or checksum validation.",
          [],
          409,
        );
      return value;
    } catch (error) {
      if (error instanceof SyntaxError) throw storageError();
      throw error;
    }
  }
  private readEnvelope<T>(metadata: DiagramMetadataDirectory, filename: string) {
    return metadata.withRecord(filename, this.maxEntryBytes, async (record) => {
      if (!record) return;
      const value = this.parseEnvelope<T>(filename, record.contents);
      await record.confirm(pendingTemporary);
      return value;
    });
  }

  async read<T>(kind: Kind, modelId: string, id: string): Promise<T | undefined> {
    if (!(await this.exists())) return;
    return this.lock("inventory", (verify) =>
      this.withMetadata(async (metadata) => {
        const value = await this.readEnvelope<T>(metadata, this.filename(kind, modelId, id));
        if (value && (value.kind !== kind || value.modelId !== modelId || value.id !== id))
          throw storageError();
        return value?.value;
      }, verify),
    );
  }
  private async entries(metadata: DiagramMetadataDirectory): Promise<Entry[]> {
    const values: Entry[] = [];
    const directory = await opendir(metadata.directory.anchor);
    let visited = 0;
    for await (const entry of directory) {
      if (++visited > 4096)
        throw new DomainError(
          "OBJECT_MERGE_STORAGE_LIMIT",
          "The merge recovery inventory exceeds its bounded capacity.",
          [],
          413,
        );
      const match = /^(plan|intent|receipt)-[a-f0-9]{64}\.json$/.exec(entry.name);
      if (!match) continue;
      const info = await lstat(metadata.directory.child(entry.name));
      if (!info.isFile() || info.isSymbolicLink()) throw storageError();
      values.push({
        name: entry.name,
        kind: match[1] as Kind,
        bytes: info.size,
        time: info.mtimeMs,
      });
    }
    return values.sort((a, b) => a.time - b.time || a.name.localeCompare(b.name));
  }
  private assertCoupledIntent(
    intent: Envelope<unknown>,
    receipt: Pick<Envelope<unknown>, "modelId" | "id" | "value">,
  ) {
    const hash = payloadHashOf(receipt.value);
    if (
      intent.kind !== "intent" ||
      intent.modelId !== receipt.modelId ||
      intent.id !== receipt.id ||
      typeof hash !== "string" ||
      payloadHashOf(intent.value) !== hash
    )
      throw storageError();
  }

  private remove(metadata: DiagramMetadataDirectory, name: string, receipt?: Envelope<unknown>) {
    return metadata.withRecord(name, this.maxEntryBytes, async (record) => {
      if (!record) return metadata.confirmAbsent(name);
      const parsed = this.parseEnvelope(name, record.contents);
      if (receipt) this.assertCoupledIntent(parsed, receipt);
      await record.confirm(pendingTemporary);
      await record.remove(pendingTemporary);
    });
  }

  private pruneReceipt(metadata: DiagramMetadataDirectory, name: string): Promise<boolean> {
    return metadata.withRecord(name, this.maxEntryBytes, async (record) => {
      if (!record) throw storageError();
      const receipt = this.parseEnvelope(name, record.contents);
      if (receipt.kind !== "receipt") throw storageError();
      await record.confirm(pendingTemporary);
      const intentName = this.filename("intent", receipt.modelId, receipt.id);
      const settled = await metadata.withRecord(intentName, this.maxEntryBytes, async (pending) => {
        if (pending) {
          this.assertCoupledIntent(this.parseEnvelope(intentName, pending.contents), receipt);
          await pending.verify(pendingTemporary);
          return false;
        }
        // A failed cleanup may leave a visible absence that is not durable yet.
        await metadata.confirmAbsent(intentName);
        return true;
      });
      if (!settled) return false;
      await record.remove(pendingTemporary);
      return true;
    });
  }

  private async finishReceipt(
    metadata: DiagramMetadataDirectory,
    record: PinnedDiagramRecord,
    receipt: Envelope<unknown>,
    lease: OuterMergeLease,
  ): Promise<void> {
    if (receipt.kind !== "receipt") throw storageError();
    await record.confirm(pendingTemporary);
    await this.remove(metadata, this.filename("intent", receipt.modelId, receipt.id), receipt);
    await lease.settleReceipt({
      digest: receipt.digest,
      verify: () => record.verify(pendingTemporary),
    });
  }

  /** A retry may return a historical receipt only after completing its exact intent cleanup. */
  async settleReceipt(modelId: string, id: string, value: unknown): Promise<void> {
    return this.lockWithSettlement("inventory", (lease) =>
      this.withMetadata(async (metadata) => {
        const filename = this.filename("receipt", modelId, id);
        await metadata.withRecord(filename, this.maxEntryBytes, async (record) => {
          if (!record) throw storageError();
          const receipt = this.parseEnvelope(filename, record.contents);
          if (receipt.digest !== evolutionDigest({ kind: "receipt", modelId, id, value }))
            throw storageError();
          await this.finishReceipt(metadata, record, receipt, lease);
        });
      }, lease.verify),
    );
  }
  async write(kind: Kind, modelId: string, id: string, value: unknown): Promise<void> {
    await this.lockWithSettlement("inventory", (lease) =>
      this.withMetadata(async (metadata) => {
        const filename = this.filename(kind, modelId, id);
        const digest = evolutionDigest({ kind, modelId, id, value });
        const exists = await metadata.withRecord(filename, this.maxEntryBytes, async (record) => {
          if (!record) return false;
          const existing = this.parseEnvelope(filename, record.contents);
          if (existing.digest !== digest)
            throw new DomainError(
              "OBJECT_MERGE_REQUEST_REUSED",
              "This immutable recovery identity belongs to a different reviewed payload.",
              [],
              409,
            );
          if (kind === "receipt") await this.finishReceipt(metadata, record, existing, lease);
          else await record.confirm(pendingTemporary);
          return true;
        });
        if (exists) return;
        const payload = JSON.stringify({ version: 1, kind, modelId, id, digest, value });
        const bytes = Buffer.byteLength(payload);
        if (bytes > this.maxEntryBytes)
          throw new DomainError(
            "OBJECT_MERGE_PREVIEW_LIMIT",
            "The complete plan or receipt exceeds its byte budget. Review fewer objects together.",
            [],
            413,
          );
        const replacingIntent =
          kind === "receipt" ? this.filename("intent", modelId, id) : undefined;
        if (replacingIntent) {
          const intent = await this.readEnvelope(metadata, replacingIntent);
          if (intent) this.assertCoupledIntent(intent, { modelId, id, value });
        }
        let entries = await this.entries(metadata);
        const retained = () => entries.filter((entry) => entry.name !== replacingIntent);
        const count = (kind: Kind) => retained().filter((entry) => entry.kind === kind).length;
        const reservations = async () => {
          let total = 0;
          for (const entry of retained().filter((entry) => entry.kind === "intent")) {
            const record = await this.readEnvelope<{ reservedReceiptBytes?: number }>(
              metadata,
              entry.name,
            );
            const reserved = record?.value?.reservedReceiptBytes;
            if (!Number.isSafeInteger(reserved) || reserved! < 0 || reserved! > this.maxEntryBytes)
              throw storageError();
            total += reserved!;
          }
          if (kind === "intent") {
            const reserved = (value as { reservedReceiptBytes?: number })?.reservedReceiptBytes;
            if (!Number.isSafeInteger(reserved) || reserved! < 0 || reserved! > this.maxEntryBytes)
              throw storageError();
            total += reserved!;
          }
          return total;
        };
        const reserved = await reservations();
        const tooLarge = () =>
          retained().reduce((sum, entry) => sum + entry.bytes, bytes) + reserved >
          this.maxStorageBytes;
        const receiptAge = this.options.minimumReceiptAgeMs ?? 24 * 60 * 60_000;
        const receiptCapacity = () =>
          (kind === "receipt" || kind === "intent") &&
          count("receipt") + count("intent") >= (this.options.maxReceipts ?? 128);
        for (const entry of [...entries]) {
          const excessPlan = kind === "plan" && count("plan") >= (this.options.maxPlans ?? 32);
          const excessReceipt = receiptCapacity();
          if (!tooLarge() && !excessPlan && !excessReceipt) break;
          if (
            entry.kind !== "plan" &&
            !(entry.kind === "receipt" && this.now() - entry.time >= receiptAge)
          )
            continue;
          if (entry.kind === "receipt") {
            if (!(await this.pruneReceipt(metadata, entry.name))) continue;
          } else await this.remove(metadata, entry.name);
          entries = entries.filter((value) => value.name !== entry.name);
        }
        if (
          tooLarge() ||
          receiptCapacity() ||
          (kind === "intent" && count("intent") >= (this.options.maxPending ?? 32))
        )
          throw new DomainError(
            "OBJECT_MERGE_STORAGE_LIMIT",
            "Merge recovery storage is full within its protected history window. No new merge was applied; resolve pending outcomes or retry after older receipts can expire.",
            [],
            413,
          );
        const temporary = metadata.directory.child(`.pending-${randomUUID()}.json`);
        let handle: FileHandle | undefined;
        let owned: { dev: bigint; ino: bigint } | undefined;
        try {
          handle = await open(
            temporary,
            constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW,
            0o600,
          );
          owned = await handle.stat({ bigint: true });
          await handle.writeFile(payload, "utf8");
          await handle.sync();
          await metadata.verify();
          const stage = await optionalStat(temporary);
          if (!stage || !sameEntry(stage, owned)) throw storageError();
          await link(temporary, metadata.directory.child(filename));
        } finally {
          await handle?.close();
          const stage = await optionalStat(temporary);
          if (owned && stage && sameEntry(stage, owned)) await unlink(temporary);
        }
        await metadata.withRecord(filename, this.maxEntryBytes, async (record) => {
          if (
            !record ||
            !owned ||
            !sameEntry(record.identity, owned) ||
            record.contents !== payload
          )
            throw storageError();
          const verified = this.parseEnvelope(filename, record.contents);
          if (kind === "receipt") await this.finishReceipt(metadata, record, verified, lease);
          else await record.confirm(pendingTemporary);
        });
      }, lease.verify),
    );
  }
}
