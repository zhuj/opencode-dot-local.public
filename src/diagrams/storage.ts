import { createHash, randomUUID } from "node:crypto";
import { constants, type FSWatcher, watch } from "node:fs";
import {
  type FileHandle,
  link,
  lstat,
  mkdir,
  open,
  readdir,
  rename,
  rm,
  rmdir,
} from "node:fs/promises";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import {
  type Diagnostic,
  DomainError,
  type ModelDocument,
  type ModelRepository,
  type ModelSnapshot,
  type ModelSourceScope,
  type ModelSummary,
} from "./contracts.js";
import { parseDocument } from "./domain.js";

const MAX_FILE_BYTES = 64 * 1024 * 1024;
export function assertSafeId(id: string): void {
  if (
    typeof id !== "string" ||
    !/^[A-Za-z][A-Za-z0-9_.:-]{0,95}$/.test(id) ||
    ["__proto__", "constructor", "prototype"].includes(id)
  ) {
    throw new DomainError(
      "INVALID_ID",
      "Identifiers must start with a letter and use at most 96 letters, digits, dots, colons, underscores, or hyphens.",
      [],
      400,
    );
  }
}
export const serializeDocument = (document: ModelDocument): string =>
  `${JSON.stringify(document, null, 2)}\n`;
export const checksumBytes = (bytes: string | Buffer): string =>
  createHash("sha256").update(bytes).digest("hex");
export const checksumDocument = (document: ModelDocument): string => {
  const bytes = serializeDocument(document);
  if (Buffer.byteLength(bytes) > MAX_FILE_BYTES)
    throw new DomainError("MODEL_TOO_LARGE", "Model exceeds the 64 MiB storage limit.", [], 413);
  return checksumBytes(bytes);
};
const hasCode = (e: unknown, code: string): boolean =>
  typeof e === "object" && e !== null && "code" in e && e.code === code;

/** JSON source of truth. Cooperating processes share lock directories; commits replace one complete snapshot. */
export class FileModelRepository implements ModelRepository {
  readonly directory: string;
  private readonly ready: Promise<void>;
  private issues: Diagnostic[] = [];
  constructor(directory: string) {
    this.directory = resolve(directory);
    this.ready = this.initialize();
  }
  private async initialize(): Promise<void> {
    await mkdir(this.directory, { recursive: true, mode: 0o700 });
    await mkdir(join(this.directory, ".locks"), { recursive: true, mode: 0o700 });
  }
  private file(id: string): string {
    assertSafeId(id);
    return join(this.directory, `${id}.json`);
  }
  private async readBytes(id: string): Promise<Buffer> {
    await this.ready;
    let handle: FileHandle | undefined;
    try {
      handle = await open(this.file(id), constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
      const info = await handle.stat();
      if (!info.isFile() || info.size > MAX_FILE_BYTES)
        throw new DomainError(
          "INVALID_STORED_MODEL",
          "Stored model is not a regular file within the size limit.",
        );
      const bytes = await handle.readFile();
      if (bytes.byteLength > MAX_FILE_BYTES)
        throw new DomainError("INVALID_STORED_MODEL", "Stored model exceeds the size limit.");
      return bytes;
    } catch (error) {
      if (hasCode(error, "ENOENT"))
        throw new DomainError("NOT_FOUND", `Model ${id} does not exist.`, [], 404);
      if (hasCode(error, "ELOOP"))
        throw new DomainError("INVALID_STORED_MODEL", "Model files cannot be symbolic links.");
      throw error;
    } finally {
      await handle?.close();
    }
  }
  async get(id: string): Promise<ModelSnapshot> {
    const bytes = await this.readBytes(id);
    let document: ModelDocument;
    try {
      document = parseDocument(JSON.parse(bytes.toString("utf8")));
    } catch {
      throw new DomainError(
        "INVALID_STORED_MODEL",
        `Stored model ${id} is invalid. Restore or repair its JSON before editing.`,
        [],
        422,
      );
    }
    if (document.id !== id)
      throw new DomainError("INVALID_STORED_MODEL", "Stored model id does not match its filename.");
    return { document, checksum: checksumBytes(bytes) };
  }
  async list(): Promise<ModelSummary[]> {
    await this.ready;
    const files = await readdir(this.directory);
    const summaries: ModelSummary[] = [];
    const issues: Diagnostic[] = [];
    for (const file of files.filter((name) => name.endsWith(".json")).sort()) {
      const id = file.slice(0, -5);
      try {
        const { document } = await this.get(id);
        summaries.push({
          id: document.id,
          name: document.name,
          profile: document.profile,
          ...(document.systems ? { systems: document.systems } : {}),
          revision: document.revision,
          entityCount: Object.keys(document.entities).length,
          relationshipCount: Object.keys(document.relationships).length,
        });
      } catch (error) {
        issues.push({
          code: "UNREADABLE_MODEL",
          message: `Model ${id.slice(0, 96)} is unavailable: ${error instanceof DomainError ? error.message : "The file could not be read."}`,
          severity: "error",
          elementIds: [id.slice(0, 96)],
        });
      }
    }
    this.issues = issues;
    return summaries;
  }
  getIssues(): Diagnostic[] {
    return structuredClone(this.issues);
  }
  private async lock<T>(id: string, action: () => Promise<T>): Promise<T> {
    assertSafeId(id);
    await this.ready;
    const lock = join(this.directory, ".locks", `${id}.lock`);
    const deadline = Date.now() + 2500;
    for (;;) {
      try {
        await mkdir(lock, { mode: 0o700 });
        break;
      } catch (error) {
        if (!hasCode(error, "EEXIST")) throw error;
        if (Date.now() >= deadline)
          throw new DomainError(
            "MODEL_BUSY",
            "Another process holds this model lock. Retry shortly. A lock left by a crashed writer must be inspected before removal.",
            [],
            409,
          );
        await delay(25);
      }
    }
    let result: T;
    let primaryError: unknown;
    let releaseFailed = false;
    try {
      result = await action();
    } catch (error) {
      primaryError = error;
    }
    try {
      await rmdir(lock);
    } catch {
      releaseFailed = true;
    }
    if (releaseFailed)
      throw new DomainError(
        "LOCK_RELEASE_FAILED",
        "The model lock could not be released. Read the current model before retrying; inspect the lock before removing it.",
        [],
        503,
      );
    if (primaryError !== undefined) throw primaryError;
    return result!;
  }
  private async replace(
    document: ModelDocument,
    previousChecksum?: string,
  ): Promise<ModelSnapshot> {
    const bytes = serializeDocument(document);
    if (Buffer.byteLength(bytes) > MAX_FILE_BYTES)
      throw new DomainError("MODEL_TOO_LARGE", "Model exceeds the 64 MiB storage limit.", [], 413);
    const destination = this.file(document.id);
    const temporary = join(this.directory, `.${document.id}-${randomUUID()}.tmp`);
    let handle: FileHandle | undefined;
    let replaced = false;
    let cleanupFailed = false;
    try {
      handle = await open(temporary, "wx", 0o600);
      await handle.writeFile(bytes, "utf8");
      await handle.sync();
      await handle.close();
      handle = undefined;
      if (
        previousChecksum !== undefined &&
        checksumBytes(await this.readBytes(document.id)) !== previousChecksum
      ) {
        throw new DomainError(
          "CONFLICT",
          "The model changed on disk while the command was being prepared. Reload before retrying.",
          [],
          409,
        );
      }
      if (previousChecksum === undefined) {
        try {
          await link(temporary, destination);
        } catch (error) {
          if (hasCode(error, "EEXIST"))
            throw new DomainError(
              "ALREADY_EXISTS",
              "The model was created by another writer.",
              [],
              409,
            );
          throw error;
        }
      } else await rename(temporary, destination);
      replaced = true;
      const directory = await open(this.directory, constants.O_RDONLY);
      try {
        await directory.sync();
      } finally {
        await directory.close();
      }
      return { document: structuredClone(document), checksum: checksumBytes(bytes) };
    } catch (error) {
      if (replaced)
        throw new DomainError(
          "COMMIT_OUTCOME_UNKNOWN",
          "The snapshot was replaced but persistence confirmation failed. Read the current model before deciding whether to retry.",
          [],
          503,
        );
      throw error;
    } finally {
      await handle?.close();
      try {
        await rm(temporary, { force: true });
      } catch {
        if (replaced) cleanupFailed = true;
      }
    }
    if (cleanupFailed)
      throw new DomainError(
        "COMMIT_OUTCOME_UNKNOWN",
        "The snapshot was replaced but temporary-file cleanup failed. Read the current model before retrying.",
        [],
        503,
      );
  }
  async create(input: ModelDocument, sourceScope?: ModelSourceScope): Promise<ModelSnapshot> {
    if (sourceScope === "project")
      throw new DomainError(
        "PROJECT_SOURCE_UNAVAILABLE",
        "Project source scope requires a project-managed native storage.",
        [],
        409,
      );
    const document = parseDocument(structuredClone(input));
    return this.lock(document.id, async () => {
      try {
        await lstat(this.file(document.id));
        throw new DomainError("ALREADY_EXISTS", `Model ${document.id} already exists.`, [], 409);
      } catch (error) {
        if (!hasCode(error, "ENOENT")) throw error;
      }
      if (document.revision !== 0)
        throw new DomainError("INVALID_REVISION", "New models must start at revision zero.");
      return this.replace(document);
    });
  }
  async transact(
    id: string,
    expectedRevision: number,
    expectedChecksum: string,
    transform: (document: ModelDocument) => ModelDocument,
  ): Promise<ModelSnapshot> {
    return this.lock(id, async () => {
      const current = await this.get(id);
      if (current.document.revision !== expectedRevision || current.checksum !== expectedChecksum)
        throw new DomainError(
          "CONFLICT",
          "The model changed since it was read. Reload and review your changes before retrying.",
          [],
          409,
        );
      const updated = parseDocument(transform(structuredClone(current.document)));
      if (updated.id !== id || updated.revision !== current.document.revision + 1)
        throw new DomainError(
          "INVALID_TRANSACTION",
          "A transaction must preserve model identity and advance the revision exactly once.",
        );
      return this.replace(updated, current.checksum);
    });
  }
  async watchChanges(callback: (id: string) => void): Promise<() => void> {
    await this.ready;
    const timers = new Map<string, ReturnType<typeof setTimeout>>();
    const watcher: FSWatcher = watch(this.directory, { persistent: false }, (_event, name) => {
      if (!name?.endsWith(".json")) return;
      const id = name.slice(0, -5);
      try {
        assertSafeId(id);
      } catch {
        return;
      }
      const previous = timers.get(id);
      if (previous) clearTimeout(previous);
      timers.set(
        id,
        setTimeout(() => {
          timers.delete(id);
          callback(id);
        }, 35),
      );
    });
    watcher.on("error", () => {
      /* Explicit reload remains available if a platform stops delivering watch events. */
    });
    return () => {
      watcher.close();
      for (const timer of timers.values()) clearTimeout(timer);
      timers.clear();
    };
  }
}
