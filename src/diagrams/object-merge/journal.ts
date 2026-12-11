import { randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { type FileHandle, link, lstat, mkdir, open, opendir, unlink } from "node:fs/promises";
import { join, resolve } from "node:path";
import { DomainError } from "../contracts.js";
import { SourceFiles } from "../dot-local/source-files.js";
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
    await mkdir(parent, { recursive: true, mode: 0o700 });
    const parentInfo = await lstat(parent);
    if (!parentInfo.isDirectory() || parentInfo.isSymbolicLink()) throw storageError();
    await mkdir(this.directory, { mode: 0o700 }).catch((error) => {
      if (!hasCode(error, "EEXIST")) throw error;
    });
    const info = await lstat(this.directory);
    if (!info.isDirectory() || info.isSymbolicLink()) throw storageError();
  }
  private filename(kind: Kind, modelId: string, id: string): string {
    return `${kind}-${evolutionDigest([modelId, id])}.json`;
  }
  async lock<T>(key: string, work: () => Promise<T>): Promise<T> {
    await this.writable();
    // Fixed shards bound lease-directory growth even for unknown caller model IDs.
    // A collision only serializes independent applies; receipt identity stays full.
    const scope = key === "inventory" ? "inventory" : `apply-${evolutionDigest(key).slice(0, 1)}`;
    const leases = join(this.directory, ".leases"),
      path = join(leases, scope);
    for (const directory of [leases, path]) {
      await mkdir(directory, { mode: 0o700 }).catch((error) => {
        if (!hasCode(error, "EEXIST")) throw error;
      });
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
      return await lease.withLock(work, { recover: false });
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
  private async readEnvelope<T>(filename: string): Promise<Envelope<T> | undefined> {
    if (!(await this.exists())) return;
    let handle: FileHandle | undefined;
    try {
      handle = await open(
        join(this.directory, filename),
        constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
      );
      const info = await handle.stat();
      if (!info.isFile()) throw storageError();
      if (info.size > this.maxEntryBytes)
        throw new DomainError(
          "OBJECT_MERGE_STORAGE_LIMIT",
          "The recovery record exceeds its byte limit.",
          [],
          413,
        );
      const chunks: Buffer[] = [];
      let length = 0;
      while (length <= this.maxEntryBytes) {
        const chunk = Buffer.allocUnsafe(Math.min(64 * 1024, this.maxEntryBytes + 1 - length));
        const { bytesRead } = await handle.read(chunk, 0, chunk.length, length);
        if (!bytesRead) break;
        length += bytesRead;
        if (length > this.maxEntryBytes)
          throw new DomainError(
            "OBJECT_MERGE_STORAGE_LIMIT",
            "The recovery record grew beyond its byte limit.",
            [],
            413,
          );
        chunks.push(chunk.subarray(0, bytesRead));
      }
      const value = JSON.parse(Buffer.concat(chunks, length).toString("utf8")) as Envelope<T>;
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
      if (hasCode(error, "ENOENT")) return;
      if (hasCode(error, "ELOOP") || error instanceof SyntaxError) throw storageError();
      throw error;
    } finally {
      await handle?.close();
    }
  }
  async read<T>(kind: Kind, modelId: string, id: string): Promise<T | undefined> {
    const value = await this.readEnvelope<T>(this.filename(kind, modelId, id));
    if (value && (value.kind !== kind || value.modelId !== modelId || value.id !== id))
      throw storageError();
    return value?.value;
  }
  private async entries(): Promise<Entry[]> {
    const values: Entry[] = [];
    const directory = await opendir(this.directory);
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
      const info = await lstat(join(this.directory, entry.name));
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
  private async sync(): Promise<void> {
    const directory = await open(this.directory, constants.O_RDONLY | constants.O_NOFOLLOW);
    try {
      await directory.sync();
    } finally {
      await directory.close();
    }
  }
  private async remove(name: string): Promise<void> {
    await unlink(join(this.directory, name)).catch((error) => {
      if (!hasCode(error, "ENOENT")) throw error;
    });
  }
  async write(kind: Kind, modelId: string, id: string, value: unknown): Promise<void> {
    await this.lock("inventory", async () => {
      const filename = this.filename(kind, modelId, id);
      const digest = evolutionDigest({ kind, modelId, id, value });
      const existing = await this.readEnvelope(filename);
      if (existing) {
        if (existing.digest !== digest)
          throw new DomainError(
            "OBJECT_MERGE_REQUEST_REUSED",
            "This immutable recovery identity belongs to a different reviewed payload.",
            [],
            409,
          );
        if (kind === "receipt") {
          await this.remove(this.filename("intent", modelId, id));
          await this.sync();
        }
        return;
      }
      const payload = JSON.stringify({ version: 1, kind, modelId, id, digest, value });
      const bytes = Buffer.byteLength(payload);
      if (bytes > this.maxEntryBytes)
        throw new DomainError(
          "OBJECT_MERGE_PREVIEW_LIMIT",
          "The complete plan or receipt exceeds its byte budget. Review fewer objects together.",
          [],
          413,
        );
      const replacingIntent = kind === "receipt" ? this.filename("intent", modelId, id) : undefined;
      let entries = await this.entries();
      const retained = () => entries.filter((entry) => entry.name !== replacingIntent);
      const count = (kind: Kind) => retained().filter((entry) => entry.kind === kind).length;
      const reservations = async () => {
        let total = 0;
        for (const entry of retained().filter((entry) => entry.kind === "intent")) {
          const record = await this.readEnvelope<{ reservedReceiptBytes?: number }>(entry.name);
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
        await this.remove(entry.name);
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
      const temporary = join(this.directory, `.pending-${randomUUID()}.json`);
      let handle: FileHandle | undefined;
      try {
        handle = await open(
          temporary,
          constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW,
          0o600,
        );
        await handle.writeFile(payload, "utf8");
        await handle.sync();
        await handle.close();
        handle = undefined;
        await link(temporary, join(this.directory, filename));
        await this.sync();
        if (replacingIntent) {
          await this.remove(replacingIntent);
          await this.sync();
        }
      } finally {
        await handle?.close();
        await unlink(temporary).catch((error) => {
          if (!hasCode(error, "ENOENT")) throw error;
        });
      }
    });
  }
}
