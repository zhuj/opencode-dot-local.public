import { randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { type FileHandle, lstat, mkdir, open, readdir, rename, unlink } from "node:fs/promises";
import { join } from "node:path";
import {
  type ChangeSet,
  DomainError,
  type ModelRepository,
  type ModelSnapshot,
} from "../contracts.js";
import type { ViewReconciliationPlan, ViewReconciliationReceipt } from "./contracts.js";
import { evolutionDigest } from "./state.js";

export interface StoredViewPlan {
  version: 1;
  plan: ViewReconciliationPlan;
  base: ModelSnapshot;
  revertedReceiptId?: string;
}
export interface ViewUpdateIntent {
  version: 1;
  modelId: string;
  requestId: string;
  payloadHash: string;
  planId: string;
  viewIds: string[];
  before: ModelSnapshot;
  proposed: ModelSnapshot;
  change: ChangeSet;
  preparedId?: string;
  durableRequestId: string;
  recordedAt: string;
  automatic?: boolean;
  profileDigest: string;
  reservedReceiptBytes: number;
  revertedReceiptId?: string;
}
export const viewJournalLimits = {
  entryBytes: 64 * 1024 * 1024,
  planBytes: 128 * 1024 * 1024,
  plans: 32,
  receiptBytes: 256 * 1024 * 1024,
  receipts: 128,
  pendingBytes: 256 * 1024 * 1024,
  pending: 64,
  minimumReceiptAgeMs: 24 * 60 * 60_000,
} as const;
const hasCode = (error: unknown, code: string) =>
  !!error && typeof error === "object" && Reflect.get(error, "code") === code;
type Kind = "plan" | "intent" | "receipt";
interface Entry {
  file: string;
  time: number;
  size: number;
}

/** Journals are bounded recovery records, separate from both source files and disposable indexes. */
export class ViewEvolutionJournal {
  private directory?: Promise<string | undefined>;
  private writes: Promise<unknown> = Promise.resolve();
  constructor(private readonly repository: ModelRepository) {}
  private root(): Promise<string | undefined> {
    return (this.directory ??= (async () => {
      const value = this.repository.evolutionArtifactDirectory
        ? await this.repository.evolutionArtifactDirectory()
        : "directory" in this.repository && typeof this.repository.directory === "string"
          ? join(this.repository.directory, ".model-evolution")
          : undefined;
      if (!value) return;
      await mkdir(value, { recursive: true, mode: 0o700 });
      const parent = await lstat(value);
      if (!parent.isDirectory() || parent.isSymbolicLink()) throw this.invalidStorage();
      const root = join(value, "view-updates");
      await mkdir(root, { recursive: true, mode: 0o700 });
      const info = await lstat(root);
      if (!info.isDirectory() || info.isSymbolicLink()) throw this.invalidStorage();
      return root;
    })());
  }
  private invalidStorage(): DomainError {
    return new DomainError(
      "VIEW_UPDATE_STORAGE_INVALID",
      "View update recovery records require regular files in a real directory.",
      [],
      409,
    );
  }
  private key(kind: Kind, modelId: string, id: string): string {
    return `${kind}-${evolutionDigest(modelId).slice(0, 16)}-${evolutionDigest(id)}.json`;
  }
  private async readFile<T>(root: string, file: string): Promise<T | undefined> {
    let handle: FileHandle | undefined;
    try {
      handle = await open(
        join(root, file),
        constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
      );
      const info = await handle.stat();
      if (!info.isFile()) throw this.invalidStorage();
      if (info.size > viewJournalLimits.entryBytes)
        throw new DomainError(
          "VIEW_UPDATE_JOURNAL_LIMIT",
          "The view update journal entry exceeds its size limit.",
          [],
          413,
        );
      // The extra bounded byte detects a file growing after stat without an unbounded allocation.
      const bytes = Buffer.alloc(info.size + 1);
      let length = 0;
      while (length < bytes.length) {
        const read = await handle.read(bytes, length, bytes.length - length, null);
        if (!read.bytesRead) break;
        length += read.bytesRead;
      }
      if (length > info.size || length > viewJournalLimits.entryBytes)
        throw new DomainError(
          "VIEW_UPDATE_JOURNAL_CHANGED",
          "The view update journal entry changed while being read. Retry the read.",
          [],
          409,
        );
      return JSON.parse(bytes.subarray(0, length).toString("utf8")) as T;
    } catch (error) {
      if (hasCode(error, "ENOENT")) return;
      if (hasCode(error, "ELOOP")) throw this.invalidStorage();
      if (error instanceof SyntaxError)
        throw new DomainError(
          "VIEW_UPDATE_JOURNAL_INVALID",
          "The view update journal JSON is invalid.",
          [],
          422,
        );
      throw error;
    } finally {
      await handle?.close();
    }
  }
  async read<T>(kind: Kind, modelId: string, id: string): Promise<T | undefined> {
    const root = await this.root();
    return root ? this.readFile<T>(root, this.key(kind, modelId, id)) : undefined;
  }
  private async entries(root: string, kind: Kind, modelId: string): Promise<Entry[]> {
    const prefix = `${kind}-${evolutionDigest(modelId).slice(0, 16)}-`;
    const files = (await readdir(root)).filter(
      (file) => file.startsWith(prefix) && file.endsWith(".json"),
    );
    if (files.length > 512)
      throw new DomainError(
        "VIEW_UPDATE_JOURNAL_LIMIT",
        "The view update journal inventory exceeds its bounded capacity.",
        [],
        413,
      );
    const values: Entry[] = [];
    for (const file of files) {
      const info = await lstat(join(root, file)).catch((error) => {
        if (hasCode(error, "ENOENT")) return;
        throw error;
      });
      if (!info) continue;
      if (!info.isFile() || info.isSymbolicLink()) throw this.invalidStorage();
      values.push({ file, time: info.mtimeMs, size: info.size });
    }
    return values.sort((a, b) => b.time - a.time || a.file.localeCompare(b.file));
  }
  private async syncDirectory(root: string): Promise<void> {
    const handle = await open(
      root,
      constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW,
    );
    try {
      await handle.sync();
    } finally {
      await handle.close();
    }
  }
  private async remove(root: string, file: string): Promise<void> {
    await unlink(join(root, file)).catch((error) => {
      if (!hasCode(error, "ENOENT")) throw error;
    });
  }
  private async reserveReceipt(
    root: string,
    modelId: string,
    id: string,
    intent: ViewUpdateIntent,
  ): Promise<void> {
    const pending = (await this.entries(root, "intent", modelId)).filter(
      (entry) => entry.file !== this.key("intent", modelId, id),
    );
    if (
      pending.length >= viewJournalLimits.pending ||
      pending.reduce((total, entry) => total + entry.size, 0) +
        Buffer.byteLength(JSON.stringify(intent)) >
        viewJournalLimits.pendingBytes
    )
      throw new DomainError(
        "VIEW_UPDATE_PENDING_LIMIT",
        "Too many unresolved view update records remain. Recover their receipts before applying more updates.",
        [],
        413,
      );
    let reserved = intent.reservedReceiptBytes;
    for (const entry of pending) {
      const value = await this.readFile<ViewUpdateIntent>(root, entry.file);
      if (value) reserved += value.reservedReceiptBytes;
    }
    if (
      !Number.isSafeInteger(reserved) ||
      reserved < 0 ||
      intent.reservedReceiptBytes > viewJournalLimits.entryBytes
    )
      throw new DomainError(
        "VIEW_UPDATE_JOURNAL_LIMIT",
        "The reviewed update is too large for its recovery receipt. Review fewer views together.",
        [],
        413,
      );
    const receipts = await this.entries(root, "receipt", modelId);
    let count = receipts.length + pending.length + 1,
      size = reserved + receipts.reduce((total, entry) => total + entry.size, 0);
    for (const entry of [...receipts].reverse()) {
      if (count <= viewJournalLimits.receipts && size <= viewJournalLimits.receiptBytes) break;
      // No receipt is evicted during its recovery window or while its reviewed plan can still apply.
      if (Date.now() - entry.time < viewJournalLimits.minimumReceiptAgeMs) continue;
      await this.remove(root, entry.file);
      count--;
      size -= entry.size;
    }
    if (count > viewJournalLimits.receipts || size > viewJournalLimits.receiptBytes)
      throw new DomainError(
        "VIEW_UPDATE_HISTORY_LIMIT",
        "The bounded view update history is full within its 24-hour recovery window. No change was applied. Use a smaller review or retry after older records can expire.",
        [],
        413,
      );
  }
  async write(kind: Kind, modelId: string, id: string, value: unknown): Promise<boolean> {
    const work = this.writes
      .catch(() => undefined)
      .then(async () => {
        const root = await this.root();
        if (!root) return false;
        const payload = JSON.stringify(value);
        if (Buffer.byteLength(payload) > viewJournalLimits.entryBytes)
          throw new DomainError(
            "VIEW_UPDATE_JOURNAL_LIMIT",
            "This update is too large for one review journal entry. Review fewer views together.",
            [],
            413,
          );
        if (kind === "intent")
          await this.reserveReceipt(root, modelId, id, value as ViewUpdateIntent);
        const destination = join(root, this.key(kind, modelId, id)),
          temporary = `.pending-${randomUUID()}.json`;
        const existing = await lstat(destination).catch((error) => {
          if (hasCode(error, "ENOENT")) return;
          throw error;
        });
        if (existing && (!existing.isFile() || existing.isSymbolicLink()))
          throw this.invalidStorage();
        let handle: FileHandle | undefined;
        try {
          handle = await open(
            join(root, temporary),
            constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW,
            0o600,
          );
          await handle.writeFile(payload, "utf8");
          await handle.sync();
          await handle.close();
          handle = undefined;
          await rename(join(root, temporary), destination);
          await this.syncDirectory(root);
          if (kind === "receipt") {
            await this.remove(root, this.key("intent", modelId, id));
            await this.syncDirectory(root);
          }
        } finally {
          await handle?.close();
          await this.remove(root, temporary);
        }
        return true;
      });
    this.writes = work;
    return work;
  }
  async prunePlans(modelId: string): Promise<void> {
    const root = await this.root();
    if (!root) return;
    const values = await this.entries(root, "plan", modelId);
    let bytes = 0,
      count = 0,
      changed = false;
    for (const entry of values) {
      if (++count > viewJournalLimits.plans || bytes + entry.size > viewJournalLimits.planBytes) {
        await this.remove(root, entry.file);
        changed = true;
      } else bytes += entry.size;
    }
    if (changed) await this.syncDirectory(root);
  }
  async receipts(modelId: string, limit = 20): Promise<ViewReconciliationReceipt[]> {
    const root = await this.root();
    if (!root) return [];
    const entries = (await this.entries(root, "receipt", modelId)).slice(
      0,
      Math.min(50, Math.max(1, limit)),
    );
    const values: ViewReconciliationReceipt[] = [];
    let bytes = 0;
    for (const { file, size } of entries) {
      if (bytes + size > viewJournalLimits.entryBytes) break;
      const value = await this.readFile<ViewReconciliationReceipt>(root, file);
      if (
        value?.modelId === modelId &&
        value.before?.document?.id === modelId &&
        value.after?.document?.id === modelId
      ) {
        values.push(value);
        bytes += size;
      }
    }
    return values;
  }
  /** Yield one pending command at a time: recovery inventory never loads many full snapshots together. */
  async *pending(modelId: string): AsyncGenerator<ViewUpdateIntent> {
    const root = await this.root();
    if (!root) return;
    const entries = await this.entries(root, "intent", modelId);
    if (entries.length > viewJournalLimits.pending)
      throw new DomainError(
        "VIEW_UPDATE_PENDING_LIMIT",
        "The pending view update inventory exceeds its bounded capacity.",
        [],
        413,
      );
    for (const { file } of entries) {
      const value = await this.readFile<ViewUpdateIntent>(root, file);
      if (
        value?.modelId === modelId &&
        value.before?.document?.id === modelId &&
        value.proposed?.document?.id === modelId
      )
        yield value;
    }
  }
}
