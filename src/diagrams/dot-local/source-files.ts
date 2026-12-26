import { AsyncLocalStorage } from "node:async_hooks";
import { createHash, randomUUID } from "node:crypto";
import { constants, lstatSync, mkdirSync, realpathSync } from "node:fs";
import { link, lstat, open, readdir, realpath, rename, unlink } from "node:fs/promises";
import { hostname } from "node:os";
import { extname, join, resolve } from "node:path";
import { defaultConfig } from "../../lib/config.ts";
import { FrameworkError } from "../../lib/errors.ts";
import { JournalRetention } from "../../lib/journal-retention.ts";
import type { FrameworkConfig } from "../../lib/types.ts";
import type { ConfinedDirectory } from "../../lib/vault/confined-directory.ts";
import { ConfinedFilesystem } from "../../lib/vault/confined-filesystem.ts";
import { DomainError, type PreparedChangeReceipt } from "../contracts.js";
import {
  assertPreparedId,
  assertRequestId,
  PREPARED_CHANGE_CACHE_BYTES,
  PREPARED_CHANGE_MAX_BYTES,
  PREPARED_CHANGE_MAX_ENTRIES,
  parsePreparedChange,
  parsePreparedReceipt,
  preparedDigest,
  type StoredPreparedChange,
} from "../prepared-changes.js";
import { openModelDirectory } from "./mount-paths.js";
import { type SourcePerformanceReporter, SourcePerformanceTrace } from "./performance.js";
import {
  type SourceLeaseRetryRuntime,
  sourceLeaseRetryRuntime,
  withSourceLeaseAdmission,
} from "./source-lease-admission.js";

const MiB = 1024 * 1024;
export const SOURCE_FILE_MAX_BYTES = 64 * MiB;
const maxFileBytes = SOURCE_FILE_MAX_BYTES;
const maxScanBytes = 512 * MiB;
export const SOURCE_TRANSACTION_MAX_BYTES = 128 * MiB;
const maxTransactionBytes = SOURCE_TRANSACTION_MAX_BYTES;
export const SOURCE_JOURNAL_MAX_BYTES = 256 * MiB;
const maxJournalBytes = SOURCE_JOURNAL_MAX_BYTES;
export const SOURCE_SCAN_MAX_ENTRIES = 150_000;
const maxEntries = SOURCE_SCAN_MAX_ENTRIES;
const maxChanges = 512;
const internal = new Set([".git", ".cache", ".locks", ".transactions"]);
const checksumPattern = /^[a-f0-9]{64}$/;
const noncePattern = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const utf8 = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

export const hashSource = (contents: string): string =>
  createHash("sha256").update(contents).digest("hex");

export interface SourceChange {
  path: string;
  expectedChecksum: string | null;
  contents: string | null;
}

export interface SourceEntry {
  path: string;
  contents: string;
  checksum: string;
}

export interface SourceFilesOptions {
  onPhase?: (phase: "prepared" | "published" | "receipted", index?: number) => Promise<void>;
  journalRetention?: FrameworkConfig["journalRetention"];
  existing?: boolean;
  ownsSource?: (path: string) => boolean;
  /** Recheck a caller-admitted parent before reading or publishing through this root. */
  verifyRoot?: () => Promise<void>;
  /** A joint journal can require another canonical store's lease during explicit recovery. */
  withRecoveryLock?: (paths: readonly string[], recover: () => Promise<void>) => Promise<void>;
  /** Internal clock seam for deterministic acquisition retry tests. */
  leaseRetryRuntime?: SourceLeaseRetryRuntime;
  onPerformance?: SourcePerformanceReporter;
}

interface SourceImage {
  contents: string;
  checksum: string;
}

interface JournalChange {
  path: string;
  before: SourceImage | null;
  after: SourceImage | null;
}

interface Journal {
  version: 1;
  id: string;
  changes: JournalChange[];
  receipt?: PreparedChangeReceipt;
}

interface Owner {
  host: string;
  pid: number;
  nonce: string;
}

interface Lease {
  owner: string;
  directory: ConfinedDirectory;
  accepting: boolean;
  observations: number;
  pending?: Promise<void>;
}

function hasCode(error: unknown, code: string): boolean {
  return (error as NodeJS.ErrnoException | null | undefined)?.code === code;
}

function sourceError(code: string, message: string, status = 422): DomainError {
  return new DomainError(code, message, [], status);
}

function unsafePath(): never {
  throw sourceError(
    "INVALID_SOURCE_PATH",
    "Source paths must stay inside storage and avoid symbolic links.",
    400,
  );
}

function recoveryConflict(): never {
  throw sourceError(
    "SOURCE_RECOVERY_CONFLICT",
    "A source changed outside the interrupted transaction. Its recovery journal and original contents were retained.",
    409,
  );
}

function validatePath(path: string, allowRoot = false): string[] {
  if (allowRoot && path === "") return [];
  if (
    typeof path !== "string" ||
    path.length > 2048 ||
    /[\x00\\]/.test(path) ||
    (process.platform === "win32" && path.includes(":"))
  )
    unsafePath();
  const parts = path.split("/");
  if (
    parts.length > 64 ||
    parts.some(
      (part) =>
        !part ||
        part === "." ||
        part === ".." ||
        internal.has(part.toLowerCase()) ||
        Buffer.byteLength(part) > 255 ||
        (process.platform === "win32" &&
          (/[ .]$/.test(part) || /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part))),
    )
  ) {
    unsafePath();
  }
  return parts;
}

async function unlinkIfExists(path: string): Promise<void> {
  try {
    await unlink(path);
  } catch (error) {
    if (!hasCode(error, "ENOENT")) throw error;
  }
}

async function writeDurably(path: string, contents: string, mode = 0o600): Promise<void> {
  const handle = await open(path, "wx", mode);
  try {
    if (mode !== 0o600) await handle.chmod(mode);
    await handle.writeFile(contents, "utf8");
    await handle.sync();
  } finally {
    await handle.close();
  }
}

async function readRegular(
  path: string,
  maxBytes: number,
): Promise<{ contents: string; mode: number } | undefined> {
  try {
    if (!(await lstat(path)).isFile()) unsafePath();
    const handle = await open(
      path,
      constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0),
    );
    try {
      const info = await handle.stat();
      if (!info.isFile()) unsafePath();
      if (info.size > maxBytes)
        throw sourceError("SOURCE_TOO_LARGE", "The source file exceeds its size limit.", 413);
      const chunks: Buffer[] = [];
      let size = 0;
      for (;;) {
        const chunk = Buffer.allocUnsafe(Math.min(64 * 1024, maxBytes + 1 - size));
        const { bytesRead } = await handle.read(chunk, 0, chunk.length, null);
        if (!bytesRead) break;
        size += bytesRead;
        if (size > maxBytes)
          throw sourceError("SOURCE_TOO_LARGE", "The source file exceeds its size limit.", 413);
        chunks.push(chunk.subarray(0, bytesRead));
      }
      let contents: string;
      try {
        contents = utf8.decode(Buffer.concat(chunks, size));
      } catch {
        throw sourceError("INVALID_SOURCE_ENCODING", "Source files must be UTF-8 text.");
      }
      return { contents, mode: info.mode & 0o777 };
    } finally {
      await handle.close();
    }
  } catch (error) {
    if (hasCode(error, "ENOENT")) return undefined;
    if (hasCode(error, "ELOOP") || hasCode(error, "ENOTDIR")) unsafePath();
    throw error;
  }
}

function parseOwner(contents: string): Owner | undefined {
  try {
    const owner = JSON.parse(contents) as Partial<Owner> | null;
    if (
      typeof owner?.host === "string" &&
      Number.isSafeInteger(owner.pid) &&
      owner.pid! > 0 &&
      owner.pid! <= 2_147_483_647 &&
      typeof owner.nonce === "string" &&
      noncePattern.test(owner.nonce)
    ) {
      return owner as Owner;
    }
  } catch {
    /* A malformed lock may still have an active owner. */
  }
}

function ownerIsDead(contents: string): boolean {
  const owner = parseOwner(contents);
  if (!owner || owner.host !== hostname()) return false;
  try {
    process.kill(owner.pid, 0);
  } catch (error) {
    return hasCode(error, "ESRCH");
  }
  return false;
}

function image(contents: string | undefined | null): SourceImage | null {
  return contents == null ? null : { contents, checksum: hashSource(contents) };
}

function validImage(value: unknown): value is SourceImage | null {
  if (value === null) return true;
  const entry = value as Partial<SourceImage> | null;
  return (
    !!entry &&
    typeof entry.contents === "string" &&
    typeof entry.checksum === "string" &&
    Buffer.byteLength(entry.contents) <= maxFileBytes &&
    Buffer.from(entry.contents).toString("utf8") === entry.contents &&
    hashSource(entry.contents) === entry.checksum
  );
}

function claimsPath(path: string, paths: Set<string>): boolean {
  const identity = process.platform === "win32" ? path.toLowerCase() : path;
  for (const existing of paths) {
    if (
      existing === identity ||
      existing.startsWith(`${identity}/`) ||
      identity.startsWith(`${existing}/`)
    )
      return false;
  }
  paths.add(identity);
  return true;
}

function parseJournal(raw: string, ownsSource?: SourceFilesOptions["ownsSource"]): Journal {
  try {
    const journal = JSON.parse(raw) as Partial<Journal> | null;
    if (
      journal?.version !== 1 ||
      typeof journal.id !== "string" ||
      !noncePattern.test(journal.id) ||
      !Array.isArray(journal.changes) ||
      !journal.changes.length ||
      journal.changes.length > maxChanges
    ) {
      throw new Error();
    }
    let bytes = 0;
    const paths = new Set<string>();
    for (const change of journal.changes) {
      if (
        !change ||
        !validImage(change.before) ||
        !validImage(change.after) ||
        change.before?.checksum === change.after?.checksum
      )
        throw new Error();
      validatePath(change.path);
      if (ownsSource && !ownsSource(change.path)) throw new Error();
      if (!claimsPath(change.path, paths)) throw new Error();
      bytes +=
        Buffer.byteLength(change.before?.contents ?? "") +
        Buffer.byteLength(change.after?.contents ?? "");
      if (bytes > maxTransactionBytes) throw new Error();
    }
    if (journal.receipt !== undefined) parsePreparedReceipt(journal.receipt);
    return journal as Journal;
  } catch {
    throw sourceError(
      "SOURCE_RECOVERY_CORRUPT",
      "The transaction recovery journal is invalid and was retained.",
      409,
    );
  }
}

export class SourceFiles {
  readonly root: string;
  journalRetention: FrameworkConfig["journalRetention"];
  private readonly receipts = new JournalRetention();
  private readonly identity: { dev: bigint; ino: bigint };
  private readonly scope = new AsyncLocalStorage<Lease>();
  private readonly performanceTrace: SourcePerformanceTrace;

  constructor(
    root: string,
    private readonly options: SourceFilesOptions = {},
  ) {
    this.performanceTrace = new SourcePerformanceTrace(options.onPerformance);
    this.journalRetention = options.journalRetention ?? defaultConfig.journalRetention;
    const path = resolve(root);
    if (!options.existing) mkdirSync(path, { recursive: true, mode: 0o700 });
    this.root = realpathSync(path);
    const identity = lstatSync(this.root, { bigint: true });
    if (!identity.isDirectory()) unsafePath();
    this.identity = identity;
  }

  /** Real storage identity, independent of an MCP connection or caller-supplied selector. */
  get workspaceId(): string {
    return hashSource(
      JSON.stringify([this.root, String(this.identity.dev), String(this.identity.ino)]),
    );
  }

  private preparedScope(): Lease {
    const scope = this.scope.getStore();
    if (!scope?.accepting || scope.pending || scope.observations)
      throw sourceError(
        "SOURCE_LOCK_REQUIRED",
        "Prepared intents require an idle source writer lease.",
        409,
      );
    return scope;
  }

  private async writeRecord(
    directory: ConfinedDirectory,
    name: string,
    value: unknown,
  ): Promise<void> {
    const payload = JSON.stringify(value),
      destination = directory.child(name);
    const previous = await readRegular(destination, PREPARED_CHANGE_MAX_BYTES);
    if (previous) {
      let fingerprint: string;
      try {
        fingerprint = preparedDigest(JSON.parse(previous.contents));
      } catch {
        throw sourceError(
          "SOURCE_RECOVERY_CORRUPT",
          "The durable operation record is invalid and was retained.",
          409,
        );
      }
      if (fingerprint !== preparedDigest(value))
        throw sourceError(
          "REQUEST_ID_CONFLICT",
          "This request identity already belongs to a different change.",
          409,
        );
      return;
    }
    const temporary = directory.child(`record-${randomUUID()}.tmp`);
    try {
      await writeDurably(temporary, payload);
      await directory.verify();
      await link(temporary, destination);
      await directory.sync();
    } finally {
      await unlinkIfExists(temporary);
    }
  }

  private async pruneReceipts(directory: ConfinedDirectory, latest?: string): Promise<void> {
    if (!this.journalRetention?.enabled) return;
    const files = new ConfinedFilesystem(this.root, {
      createRoot: false,
      confinement: "descriptor",
      maxFileBytes: 16 * 1024,
      verifyMutation: async () => {
        await this.assertRoot();
        await directory.verify();
      },
    });
    try {
      await this.receipts.prune(files, this.journalRetention, {
        directory: ".transactions",
        filename: /^receipt-[a-f0-9]{64}\.json$/,
        ...(latest === undefined ? {} : { latest: `.transactions/${this.receiptName(latest)}` }),
        recordedAt: (path, raw) => {
          const receipt = parsePreparedReceipt(JSON.parse(raw));
          if (
            receipt.workspaceId === this.workspaceId &&
            path === `.transactions/${this.receiptName(receipt.requestId)}`
          )
            return receipt.recordedAt;
        },
      });
    } catch {
      // Housekeeping failure cannot turn a durable publication into an unknown outcome.
      console.warn("[dot-local] Transaction receipt cleanup deferred until the next write.");
    } finally {
      await files.close();
    }
  }

  async storePreparedChange(record: StoredPreparedChange): Promise<void> {
    const { directory } = this.preparedScope();
    const validated = parsePreparedChange(JSON.stringify(record));
    if (validated.changeSet.workspaceId !== this.workspaceId)
      throw sourceError(
        "PREPARED_CHANGE_MISMATCH",
        "The intent belongs to another workspace.",
        409,
      );
    let count = 0,
      bytes = 0;
    for (const entry of await readdir(directory.anchor, { withFileTypes: true })) {
      if (!/^preview-[a-f0-9-]{36}\.json$/u.test(entry.name)) continue;
      const existing = await readRegular(directory.child(entry.name), PREPARED_CHANGE_MAX_BYTES);
      if (!existing) continue;
      const prepared = parsePreparedChange(existing.contents);
      if (Date.parse(prepared.changeSet.expiresAt) <= Date.now()) {
        await unlink(directory.child(entry.name));
      } else {
        count++;
        bytes += Buffer.byteLength(existing.contents);
      }
    }
    const size = Buffer.byteLength(JSON.stringify(validated));
    if (
      size > PREPARED_CHANGE_MAX_BYTES ||
      count >= PREPARED_CHANGE_MAX_ENTRIES ||
      bytes + size > PREPARED_CHANGE_CACHE_BYTES
    )
      throw sourceError(
        "PREPARED_CHANGE_CAPACITY",
        "The prepared-intent cache is full. Let existing previews expire before preparing more.",
        413,
      );
    await this.writeRecord(directory, `preview-${validated.changeSet.id}.json`, validated);
    await this.pruneReceipts(directory);
  }

  async readPreparedChange(id: string): Promise<StoredPreparedChange | undefined> {
    assertPreparedId(id);
    const { directory } = this.preparedScope();
    const value = await readRegular(
      directory.child(`preview-${id}.json`),
      PREPARED_CHANGE_MAX_BYTES,
    );
    if (!value) return;
    const record = parsePreparedChange(value.contents);
    if (record.changeSet.id !== id || record.changeSet.workspaceId !== this.workspaceId)
      throw sourceError(
        "PREPARED_CHANGE_MISMATCH",
        "The prepared intent does not match this workspace and reference.",
        409,
      );
    return record;
  }

  private receiptName(requestId: string): string {
    return `receipt-${hashSource(requestId)}.json`;
  }

  async readChangeReceipt(requestId: string): Promise<PreparedChangeReceipt | undefined> {
    assertRequestId(requestId);
    const { directory } = this.preparedScope();
    const value = await readRegular(directory.child(this.receiptName(requestId)), 16 * 1024);
    if (!value) return;
    let receipt: PreparedChangeReceipt;
    try {
      receipt = parsePreparedReceipt(JSON.parse(value.contents));
    } catch {
      throw sourceError(
        "SOURCE_RECOVERY_CORRUPT",
        "The durable request receipt is invalid and was retained.",
        409,
      );
    }
    if (receipt.requestId !== requestId || receipt.workspaceId !== this.workspaceId)
      throw sourceError(
        "SOURCE_RECOVERY_CORRUPT",
        "The durable request receipt has the wrong storage identity.",
        409,
      );
    return receipt;
  }

  private async assertRoot(): Promise<void> {
    await this.options.verifyRoot?.();
    if ((await realpath(this.root)) !== this.root) unsafePath();
    const current = await lstat(this.root, { bigint: true });
    if (
      !current.isDirectory() ||
      current.dev !== this.identity.dev ||
      current.ino !== this.identity.ino
    )
      unsafePath();
  }

  private async directory(parts: string[]): Promise<string | undefined> {
    await this.assertRoot();
    let current = this.root;
    for (const part of parts) {
      const next = join(current, part);
      try {
        if (!(await lstat(next)).isDirectory()) unsafePath();
      } catch (error) {
        if (!hasCode(error, "ENOENT")) throw error;
        return undefined;
      }
      current = next;
    }
    if ((await realpath(current)) !== current) unsafePath();
    return current;
  }

  private async contents(path: string): Promise<{ contents: string; mode: number } | undefined> {
    const parts = validatePath(path);
    const name = parts.pop()!;
    const directory = await this.directory(parts);
    return directory ? readRegular(join(directory, name), maxFileBytes) : undefined;
  }

  async read(path: string): Promise<string | undefined> {
    try {
      return (await this.contents(path))?.contents;
    } catch (error) {
      if (error instanceof DomainError) throw error;
      throw sourceError("SOURCE_READ_FAILED", "The source file could not be read.", 503);
    }
  }

  async scan(
    relativeDir: string,
    extensions: readonly string[] = [".yaml", ".yml", ".json", ".md"],
  ): Promise<SourceEntry[]> {
    const parts = validatePath(relativeDir, true);
    const wanted = new Set(
      extensions.map((extension) => extension.toLowerCase().replace(/^\.?/, ".")),
    );
    const found: SourceEntry[] = [];
    type ReadResult = { ok: true; contents: string | undefined } | { ok: false; error: unknown };
    const pending: { path: string; result: Promise<ReadResult> }[] = [];
    const readWindow = 4;
    let entries = 0;
    let bytes = 0;
    let readFailed = false;
    let readError: unknown;
    const consume = async (): Promise<void> => {
      const next = pending.shift();
      if (!next) return;
      try {
        const result = await next.result;
        if (!result.ok) throw result.error;
        const { contents } = result;
        if (contents === undefined) return;
        bytes += Buffer.byteLength(contents);
        if (bytes > maxScanBytes)
          throw sourceError(
            "SOURCE_SCAN_LIMIT",
            "The source directory exceeds the scan byte limit.",
            413,
          );
        found.push({ path: next.path, contents, checksum: hashSource(contents) });
      } catch (error) {
        readFailed = true;
        readError = error;
        throw error;
      }
    };
    const walk = async (relative: string, components: string[]): Promise<void> => {
      const directory = await this.directory(components);
      if (!directory) return;
      for (const entry of await readdir(directory, { withFileTypes: true })) {
        if (++entries > maxEntries)
          throw sourceError(
            "SOURCE_SCAN_LIMIT",
            "The source directory exceeds the scan limit.",
            413,
          );
        if (internal.has(entry.name.toLowerCase())) continue;
        const path = relative ? `${relative}/${entry.name}` : entry.name;
        if (entry.isSymbolicLink()) unsafePath();
        if (entry.isDirectory()) {
          await walk(path, validatePath(path));
        } else if (wanted.has(extname(entry.name).toLowerCase())) {
          // Every file still passes read's root/path/confinement checks. Keep both
          // in-flight reads and completed-but-unconsumed results inside this window.
          pending.push({
            path,
            result: this.read(path).then(
              (contents) => ({ ok: true as const, contents }),
              (error) => ({ ok: false as const, error }),
            ),
          });
          if (pending.length >= readWindow) await consume();
        }
      }
    };
    try {
      let walkFailed = false;
      let walkError: unknown;
      try {
        await walk(relativeDir, parts);
      } catch (error) {
        walkFailed = true;
        walkError = error;
      }
      // A directory/entry failure follows the already-enqueued reads in traversal
      // order. An earlier read or byte-limit failure must retain precedence.
      if (!readFailed) while (pending.length) await consume();
      if (readFailed) throw readError;
      if (walkFailed) throw walkError;
    } catch (error) {
      if (error instanceof DomainError) throw error;
      throw sourceError("SOURCE_READ_FAILED", "The source directory could not be scanned.", 503);
    } finally {
      // Never release the observation's writer lease while reads are still active.
      await Promise.allSettled(pending.map((entry) => entry.result));
    }
    return found.sort((left, right) =>
      left.path < right.path ? -1 : Number(left.path > right.path),
    );
  }

  private async reap(directory: ConfinedDirectory, candidate: string): Promise<void> {
    await this.options.verifyRoot?.();
    const lease = directory.child("write.lock");
    const contents = (await readRegular(lease, 1024).catch(() => undefined))?.contents;
    if (!contents || !ownerIsDead(contents)) return;
    const reaper = directory.child("reap.lock");
    await this.options.verifyRoot?.();
    try {
      await link(candidate, reaper);
    } catch (error) {
      if (hasCode(error, "EEXIST")) return;
      throw error;
    }
    try {
      const current = (await readRegular(lease, 1024).catch(() => undefined))?.contents;
      if (current !== contents || !ownerIsDead(current)) return;
      // Only the reaper with the exclusive marker can detach the unchanged dead owner's lease.
      const detached = directory.child(`reaped-${randomUUID()}.lock`);
      await this.options.verifyRoot?.();
      await rename(lease, detached);
      await unlink(detached);
    } finally {
      await unlink(reaper);
      await directory.sync();
    }
  }

  /** Preliminary admission check. Operations that read model state check again under the lease. */
  async hasPendingTransaction(): Promise<boolean> {
    await this.assertRoot();
    const root = await openModelDirectory(this.root);
    try {
      const directory = await root.open(".transactions").catch((error: unknown) => {
        if (hasCode(error, "ENOENT")) return undefined;
        throw error;
      });
      if (!directory) return false;
      try {
        return await this.hasPreparedJournal(directory);
      } finally {
        await directory.close();
      }
    } finally {
      await root.close();
    }
  }

  /** Joins an observation under this model's existing lease, without trying to re-acquire it. */
  async withObservation<T>(task: () => Promise<T>): Promise<T> {
    const scope = this.scope.getStore();
    if (!scope?.accepting) return this.withLock(task, { recover: false });
    if (scope.pending)
      throw sourceError("SOURCE_BUSY", "A source transaction is being published.", 503);
    scope.observations++;
    try {
      await this.assertNoPreparedJournal(scope.directory);
      return await task();
    } finally {
      scope.observations--;
    }
  }

  async withLock<T>(task: () => Promise<T>, options: { recover?: boolean } = {}): Promise<T> {
    if (this.scope.getStore()?.accepting) {
      throw sourceError(
        "SOURCE_LOCK_REENTRY",
        "A source transaction is already active in this task.",
        500,
      );
    }
    const runtime = this.options.leaseRetryRuntime ?? sourceLeaseRetryRuntime;
    return withSourceLeaseAdmission(
      this.workspaceId,
      runtime,
      () => this.busyError(),
      async (deadline) => {
        await this.assertRoot();
        const root = await openModelDirectory(this.root);
        try {
          if (!root.descriptors)
            throw sourceError(
              "SOURCE_CONFINEMENT_UNAVAILABLE",
              "Diagram transactions require descriptor-backed filesystem confinement.",
              503,
            );
          const directory = await root.open(".transactions", true);
          try {
            return await this.withLease(
              directory,
              task,
              options.recover !== false,
              runtime,
              deadline,
            );
          } finally {
            await directory.close();
          }
        } finally {
          await root.close();
        }
      },
    );
  }

  private async busyError(directory?: ConfinedDirectory): Promise<DomainError> {
    let owner: Owner | undefined;
    try {
      if (directory)
        owner = parseOwner(
          (await readRegular(directory.child("write.lock"), 1024))?.contents ?? "",
        );
      else {
        await this.assertRoot();
        const root = await openModelDirectory(this.root);
        try {
          const transactions = await root.open(".transactions");
          try {
            owner = parseOwner(
              (await readRegular(transactions.child("write.lock"), 1024))?.contents ?? "",
            );
          } finally {
            await transactions.close();
          }
        } finally {
          await root.close();
        }
      }
    } catch {
      /* Lock diagnostics cannot override the acquisition timeout. */
    }
    const safeOwner =
      owner && /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,252}$/.test(owner.host) ? owner : undefined;
    return new DomainError(
      "SOURCE_BUSY",
      "Source storage is busy after waiting up to 10 seconds. Another operation may be using it. Retry shortly; if this persists, inspect the storage lock owner.",
      safeOwner
        ? [
            {
              code: "SOURCE_LOCK_OWNER",
              message: `Recorded lock owner: process ${safeOwner.pid} on host ${safeOwner.host}.`,
              severity: "info",
              elementIds: [],
            },
          ]
        : [],
      503,
    );
  }

  private async withLease<T>(
    directory: ConfinedDirectory,
    task: () => Promise<T>,
    recover: boolean,
    runtime: SourceLeaseRetryRuntime,
    deadline: number,
  ): Promise<T> {
    await this.assertRoot();
    const lease = directory.child("write.lock");
    const owner = JSON.stringify({ host: hostname(), pid: process.pid, nonce: randomUUID() });
    const candidate = directory.child(`owner-${randomUUID()}.tmp`);
    await writeDurably(candidate, owner);
    let acquired = false;
    let leaseResult: T;
    let primaryError: unknown;
    let lockLost = false;
    try {
      let backoff = 25;
      for (;;) {
        await this.options.verifyRoot?.();
        if (runtime.now() >= deadline) throw await this.busyError(directory);
        try {
          await directory.verify();
          await link(candidate, lease);
          acquired = true;
          break;
        } catch (error) {
          if (!hasCode(error, "EEXIST")) throw error;
          await this.reap(directory, candidate);
          const remaining = deadline - runtime.now();
          if (remaining <= 0) throw await this.busyError(directory);
          // Jitter avoids synchronized companion processes; the total admission
          // budget also includes time spent behind this process's own operations.
          const pause = Math.min(
            remaining,
            500,
            Math.round(backoff * (0.8 + runtime.random() * 0.4)),
          );
          await runtime.wait(pause);
          backoff = Math.min(500, backoff * 2);
        }
      }
      await unlink(candidate);
      await directory.sync();
      const scope: Lease = { owner, directory, accepting: true, observations: 0 };
      leaseResult = await this.scope.run(scope, async () => {
        try {
          await this.options.verifyRoot?.();
          // Only explicit recovery may expose bytes from a prepared transaction.
          if (recover) await this.recover(directory);
          else await this.assertNoPreparedJournal(directory);
          await this.options.verifyRoot?.();
          return await task();
        } finally {
          scope.accepting = false;
          await scope.pending;
        }
      });
    } catch (error) {
      primaryError = error;
    } finally {
      await unlinkIfExists(candidate);
      if (acquired) {
        if ((await readRegular(lease, 1024))?.contents !== owner) {
          lockLost = true;
        } else {
          await unlink(lease);
          await directory.sync();
        }
      }
    }
    if (lockLost)
      throw sourceError(
        "SOURCE_LOCK_LOST",
        "The source writer lock changed during the transaction.",
        503,
      );
    if (primaryError !== undefined) throw primaryError;
    return leaseResult!;
  }

  private async hasPreparedJournal(directory: ConfinedDirectory): Promise<boolean> {
    await directory.verify();
    const present = await lstat(directory.child("prepared.json")).then(
      () => true,
      (error: unknown) => {
        if (hasCode(error, "ENOENT")) return false;
        throw error;
      },
    );
    await directory.verify();
    return present;
  }

  private async assertNoPreparedJournal(directory: ConfinedDirectory): Promise<void> {
    if (await this.hasPreparedJournal(directory))
      throw sourceError(
        "SOURCE_RECOVERY_REQUIRED",
        "An interrupted diagram transaction requires explicit recovery before model access.",
        409,
      );
  }

  async validateChanges(changes: readonly SourceChange[]): Promise<void> {
    const scope = this.scope.getStore();
    if (!scope?.accepting || scope.pending)
      throw sourceError(
        "SOURCE_LOCK_REQUIRED",
        "Diagram preparation requires an idle source lease.",
        409,
      );
    await this.prepareChanges(changes, scope);
  }

  commit(changes: readonly SourceChange[], receipt?: PreparedChangeReceipt): Promise<void> {
    const scope = this.scope.getStore();
    if (!scope?.accepting) {
      return Promise.reject(
        sourceError(
          "SOURCE_LOCK_REQUIRED",
          "Source transactions require the active writer lock.",
          409,
        ),
      );
    }
    if (scope.pending || scope.observations > 0) {
      return Promise.reject(
        sourceError("SOURCE_BUSY", "Another source transaction is active in this task.", 503),
      );
    }
    scope.pending = this.commitLocked(changes, scope, receipt).finally(() => {
      scope.pending = undefined;
    });
    return scope.pending;
  }

  private async prepareChanges(
    changes: readonly SourceChange[],
    { directory, owner }: Lease,
    receipt?: PreparedChangeReceipt,
  ) {
    await directory.verify();
    if ((await readRegular(directory.child("write.lock"), 1024))?.contents !== owner) {
      throw sourceError(
        "SOURCE_LOCK_LOST",
        "The source writer lock changed during the transaction.",
        503,
      );
    }
    await this.assertNoPreparedJournal(directory);
    if (changes.length > maxChanges)
      throw sourceError(
        "SOURCE_TRANSACTION_LIMIT",
        "The transaction has too many source files.",
        413,
      );
    const journal: Journal = {
      version: 1,
      id: randomUUID(),
      changes: [],
      ...(receipt ? { receipt: parsePreparedReceipt(receipt) } : {}),
    };
    if (receipt && receipt.workspaceId !== this.workspaceId)
      throw sourceError(
        "PREPARED_CHANGE_MISMATCH",
        "The receipt belongs to another workspace.",
        409,
      );
    const seen = new Set<string>();
    let bytes = 0;
    for (const change of changes) {
      validatePath(change.path);
      if (this.options.ownsSource && !this.options.ownsSource(change.path))
        throw sourceError(
          "INVALID_SOURCE_TRANSACTION",
          "The transaction names a path outside the model source set.",
          400,
        );
      if (
        !claimsPath(change.path, seen) ||
        (change.expectedChecksum !== null && !checksumPattern.test(change.expectedChecksum)) ||
        (change.contents !== null && typeof change.contents !== "string")
      ) {
        throw sourceError(
          "INVALID_SOURCE_TRANSACTION",
          "The transaction contains an invalid or duplicate source change.",
          400,
        );
      }
      const before = image(await this.read(change.path));
      if ((before?.checksum ?? null) !== change.expectedChecksum) {
        throw sourceError("CONFLICT", "A source changed on disk. Reload it before retrying.", 409);
      }
      const afterBytes = Buffer.byteLength(change.contents ?? "");
      if (afterBytes > maxFileBytes)
        throw sourceError("SOURCE_TOO_LARGE", "The source file exceeds its size limit.", 413);
      bytes += Buffer.byteLength(before?.contents ?? "") + afterBytes;
      if (bytes > maxTransactionBytes)
        throw sourceError(
          "SOURCE_TRANSACTION_LIMIT",
          "The transaction exceeds the source byte limit.",
          413,
        );
      if (
        change.contents !== null &&
        Buffer.from(change.contents).toString("utf8") !== change.contents
      ) {
        throw sourceError("INVALID_SOURCE_ENCODING", "Source files must be UTF-8 text.");
      }
      const after = image(change.contents);
      if (before?.checksum !== after?.checksum)
        journal.changes.push({ path: change.path, before, after });
    }
    if (!journal.changes.length) {
      if (receipt)
        throw sourceError(
          "PREPARED_CHANGE_MISMATCH",
          "The prepared transaction has no source changes.",
          409,
        );
      return undefined;
    }
    const payload = JSON.stringify(journal);
    if (Buffer.byteLength(payload) > maxJournalBytes)
      throw sourceError(
        "SOURCE_TRANSACTION_LIMIT",
        "The transaction exceeds the journal byte limit.",
        413,
      );
    return { journal, payload };
  }

  private async commitLocked(
    changes: readonly SourceChange[],
    scope: Lease,
    receipt?: PreparedChangeReceipt,
  ): Promise<void> {
    const prepared = await this.performanceTrace.measure("source.prepare", () =>
      this.prepareChanges(changes, scope, receipt),
    );
    if (!prepared) return;
    const { journal, payload } = prepared;
    const { directory } = scope;
    const pending = directory.child("prepared.json");
    const temporary = directory.child(`prepare-${journal.id}.tmp`);
    await this.performanceTrace.measure("source.journal", async () => {
      try {
        await writeDurably(temporary, payload);
        await directory.verify();
        // Publication starts only after both the complete journal and its directory entry are durable.
        await link(temporary, pending);
        await directory.sync();
      } catch (error) {
        if (hasCode(error, "EEXIST")) {
          throw sourceError(
            "SOURCE_RECOVERY_CONFLICT",
            "A pending source transaction must be recovered before writing.",
            409,
          );
        }
        throw error;
      } finally {
        await unlinkIfExists(temporary);
      }
    });
    await this.options.onPhase?.("prepared");
    await this.performanceTrace.measure("source.finish", () =>
      this.finish(journal, directory, payload, this.options.onPhase),
    );
    if (journal.receipt) await this.pruneReceipts(directory, journal.receipt.requestId);
  }

  private async recover(directory: ConfinedDirectory): Promise<void> {
    let pending: Awaited<ReturnType<typeof readRegular>>;
    try {
      pending = await readRegular(directory.child("prepared.json"), maxJournalBytes);
    } catch {
      throw sourceError(
        "SOURCE_RECOVERY_CORRUPT",
        "The transaction recovery journal cannot be read and was retained.",
        409,
      );
    }
    if (pending) {
      const journal = parseJournal(pending.contents, this.options.ownsSource);
      const finish = () => this.finish(journal, directory, pending.contents);
      if (this.options.withRecoveryLock)
        await this.options.withRecoveryLock(
          journal.changes.map((change) => change.path),
          finish,
        );
      else await finish();
    }
  }

  private async readForRecovery(
    change: JournalChange,
  ): Promise<{ contents: string; mode: number } | undefined> {
    try {
      return await this.contents(change.path);
    } catch (error) {
      if (error instanceof DomainError) recoveryConflict();
      throw error;
    }
  }

  private async finish(
    journal: Journal,
    journalDirectory: ConfinedDirectory,
    payload: string,
    phase?: SourceFilesOptions["onPhase"],
  ): Promise<void> {
    await this.options.verifyRoot?.();
    if (journal.receipt) {
      if (journal.receipt.workspaceId !== this.workspaceId)
        throw sourceError(
          "SOURCE_RECOVERY_CONFLICT",
          "The recovery receipt belongs to another workspace.",
          409,
        );
      const existing = await readRegular(
        journalDirectory.child(this.receiptName(journal.receipt.requestId)),
        16 * 1024,
      );
      if (existing) {
        let fingerprint: string;
        try {
          fingerprint = preparedDigest(JSON.parse(existing.contents));
        } catch {
          throw sourceError(
            "SOURCE_RECOVERY_CORRUPT",
            "The durable request receipt is invalid and was retained.",
            409,
          );
        }
        if (fingerprint !== preparedDigest(journal.receipt))
          throw sourceError(
            "SOURCE_RECOVERY_CONFLICT",
            "The request identity already has a different durable receipt.",
            409,
          );
      }
    }
    for (const change of journal.changes) {
      const current = image((await this.readForRecovery(change))?.contents)?.checksum;
      if (current !== change.before?.checksum && current !== change.after?.checksum)
        recoveryConflict();
    }
    const writer = new ConfinedFilesystem(this.root, {
      createRoot: false,
      confinement: "descriptor",
      maxFileBytes,
      verifyMutation: async () => {
        await this.assertRoot();
        await journalDirectory.verify();
      },
    });
    try {
      for (const [index, change] of journal.changes.entries()) {
        if (await this.publish(writer, change)) await phase?.("published", index);
      }
    } finally {
      await writer.close();
    }
    for (const change of journal.changes) {
      if (
        image((await this.readForRecovery(change))?.contents)?.checksum !== change.after?.checksum
      )
        recoveryConflict();
    }
    if (journal.receipt) {
      // Recovery completes the outcome before removing the only durable publication intent.
      // Receipts deliberately live outside the rebuildable Studio index and never expire with previews.
      await this.options.verifyRoot?.();
      await this.writeRecord(
        journalDirectory,
        this.receiptName(journal.receipt.requestId),
        journal.receipt,
      );
      await phase?.("receipted");
    }
    const pending = journalDirectory.child("prepared.json");
    const persisted = await readRegular(pending, maxJournalBytes).catch(() => undefined);
    if (persisted?.contents !== payload) {
      throw sourceError(
        "SOURCE_RECOVERY_CORRUPT",
        "The transaction recovery journal changed during publication.",
        409,
      );
    }
    await this.options.verifyRoot?.();
    await unlink(pending);
    await journalDirectory.sync();
  }

  private async publish(writer: ConfinedFilesystem, change: JournalChange): Promise<boolean> {
    const current = await this.readForRecovery(change);
    const checksum = image(current?.contents)?.checksum;
    if (checksum === change.after?.checksum) return false;
    if (checksum !== change.before?.checksum) recoveryConflict();
    try {
      if (change.after)
        await writer.write(change.path, change.after.contents, {
          expectedChecksum: checksum ?? null,
        });
      else if (checksum) await writer.delete(change.path, checksum);
      return true;
    } catch (error) {
      if (
        error instanceof FrameworkError &&
        ["CHECKSUM_CONFLICT", "ALREADY_EXISTS", "PATH"].includes(error.code)
      )
        recoveryConflict();
      throw error;
    }
  }
}
