import { lstatSync } from "node:fs";
import { lstat, stat } from "node:fs/promises";
import path from "node:path";
import { FrameworkError } from "../lib/errors.ts";
import { assertDatabaseSourcesDisjointSync } from "../lib/storage-source-boundary-sync.ts";
import { AllowedPathPolicy } from "../lib/vault/allowed-path.ts";
import {
  ConfinedFilesystem,
  resolveAllowedPath,
  resolveAllowedPathSync,
} from "../lib/vault/index.ts";
import { storageFilesystemOptions, storageSymlinkRoots } from "../storage-paths.ts";
import { domainSourceDirectories } from "./domain-objects/storage.ts";

export const isMissingStoragePath = (error: unknown): boolean =>
  ["ENOENT", "ENOTDIR"].includes((error as NodeJS.ErrnoException | undefined)?.code ?? "");

function storageError(error: unknown): never {
  if (["PATH", "ELOOP"].includes((error as { code?: string } | undefined)?.code ?? ""))
    throw new FrameworkError("UNSAFE_PATH", error instanceof Error ? error.message : String(error));
  throw error;
}

const semanticSourceOwners = new Set([
  ".structree",
  ".safe",
  ".tasks",
  ...domainSourceDirectories.map(([directory]) => directory.split("/")[0]),
]);

/** File records reference semantic sources; they never adopt those sources through filesystem aliases. */
function assertFileNamespace(filename: string): string {
  const parts = filename.toLowerCase().split(path.sep);
  if (
    parts.some(
      (part, index) =>
        semanticSourceOwners.has(part) ||
        (part === ".objects" &&
          (parts[index - 1] === ".memory" || parts[index - 1] === ".progress")),
    )
  )
    throw new FrameworkError(
      "UNSAFE_PATH",
      "Semantic object storage is not a memory or progress file record path.",
    );
  return filename;
}

function relativeParts(relative: string, allowRoot = false): string[] {
  if (relative === "" && allowRoot) return [];
  const parts = relative.split("/");
  if (
    !relative ||
    path.isAbsolute(relative) ||
    /^[a-z]:/i.test(relative) ||
    parts.some((part) => !part || part === "." || part === ".." || /[\\\0]/.test(part))
  )
    throw new FrameworkError("UNSAFE_PATH", "Expected a confined source-relative path.");
  return parts;
}

export async function resolveStoragePath(
  filename: string,
  projectRoot: string,
  allowMissing = false,
): Promise<string> {
  try {
    assertFileNamespace(filename);
    return assertFileNamespace(
      await resolveAllowedPath(filename, storageSymlinkRoots(projectRoot), { allowMissing }),
    );
  } catch (error) {
    return storageError(error);
  }
}

/** Validate all configured routes before synchronous SQLite initialization creates anything. */
export function resolveStorageCachePaths<
  T extends {
    readonly root: string;
    readonly projectRoot: string;
    readonly cachePath: string;
    readonly cacheLockPath: string;
  },
>(config: T): T {
  const allowed = storageSymlinkRoots(config.projectRoot);
  try {
    const admitted = (file: string) =>
      assertFileNamespace(
        resolveAllowedPathSync(assertFileNamespace(file), allowed, { allowMissing: true }),
      );
    admitted(config.root);
    const resolved = {
      ...config,
      cachePath: admitted(config.cachePath),
      cacheLockPath: admitted(config.cacheLockPath),
    };
    for (const database of [resolved.cachePath, resolved.cacheLockPath])
      for (const suffix of ["-journal", "-wal", "-shm"])
        try {
          const info = lstatSync(`${database}${suffix}`);
          if (!info.isFile() || info.isSymbolicLink())
            throw new FrameworkError("UNSAFE_PATH", "SQLite sidecars must be regular files.");
        } catch (error) {
          if (!isMissingStoragePath(error)) throw error;
        }
    assertDatabaseSourcesDisjointSync(config.root, [resolved.cachePath], allowed);
    return resolved;
  } catch (error) {
    return storageError(error);
  }
}

/** A source or lock directory stays bound to one physical location for the session. */
export class StorageDirectoryBinding {
  private identity: { readonly dev: number; readonly ino: number } | undefined;
  private readonly allowed: readonly string[];
  private readonly physical: string;

  constructor(
    private readonly logical: string,
    projectRoot: string,
  ) {
    this.allowed = storageSymlinkRoots(projectRoot);
    this.physical = assertFileNamespace(
      resolveAllowedPathSync(assertFileNamespace(logical), this.allowed, { allowMissing: true }),
    );
    this.verifySync();
  }

  verifySync(): void {
    try {
      if (
        resolveAllowedPathSync(this.logical, this.allowed, { allowMissing: true }) !== this.physical
      )
        throw new FrameworkError(
          "UNSAFE_PATH",
          "The storage directory route changed; reopen the storage session.",
        );
      let info: import("node:fs").Stats;
      try {
        info = lstatSync(this.physical);
      } catch (error) {
        if (isMissingStoragePath(error) && this.identity === undefined) return;
        throw error;
      }
      if (
        !info.isDirectory() ||
        (this.identity && (this.identity.dev !== info.dev || this.identity.ino !== info.ino))
      )
        throw new FrameworkError(
          "UNSAFE_PATH",
          "The storage directory identity changed; reopen the storage session.",
        );
      this.identity ??= { dev: info.dev, ino: info.ino };
    } catch (error) {
      storageError(error);
    }
  }

  async verify(): Promise<void> {
    this.verifySync();
  }
}

export type StorageMutationGuard = () => Promise<void>;

export function storageMutationGuard(
  root: string,
  lockDirectory: string,
  projectRoot: string,
): StorageMutationGuard {
  const source = new StorageDirectoryBinding(root, projectRoot);
  const locks = new StorageDirectoryBinding(lockDirectory, projectRoot);
  return async () => {
    source.verifySync();
    locks.verifySync();
  };
}

export async function authorizeStorageRoot(
  root: string,
  projectRoot = root,
): Promise<{ readonly present: true; readonly absolute: string } | { readonly present: false }> {
  const relative = path.relative(projectRoot, root);
  if (relative === ".." || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative))
    throw new FrameworkError(
      "UNSAFE_PATH",
      "Configured source paths must stay inside the project.",
    );
  const absolute = await resolveStoragePath(root, projectRoot, true);
  try {
    if (!(await lstat(absolute)).isDirectory())
      throw new FrameworkError("UNSAFE_PATH", "The source root must resolve to a directory.");
  } catch (error) {
    if (isMissingStoragePath(error)) return { present: false };
    throw error;
  }
  return { present: true, absolute };
}

export interface ConfinedResolution {
  readonly absolute: string;
  readonly realRoot: string;
}

export async function confinedResolve(
  root: string,
  relative: string,
  projectRoot = root,
): Promise<ConfinedResolution> {
  const parts = relativeParts(relative);
  const realRoot = await resolveStoragePath(root, projectRoot);
  const absolute = await resolveStoragePath(path.join(root, ...parts), projectRoot, true);
  return { absolute, realRoot };
}

export async function confinedRead(
  root: string,
  relative: string,
  maxFileBytes?: number,
  projectRoot = root,
): Promise<{ readonly absolute: string; readonly bytes: Buffer }> {
  relativeParts(relative);
  const expected = await resolveStoragePath(path.join(root, relative), projectRoot);
  const io = new ConfinedFilesystem(root, {
    ...storageFilesystemOptions(projectRoot),
    readOnly: true,
    ...(maxFileBytes === undefined ? {} : { maxFileBytes }),
  });
  try {
    const bytes = Buffer.from(await io.readBytes(relative));
    const absolute = await resolveStoragePath(path.join(root, relative), projectRoot);
    if (absolute !== expected)
      throw new FrameworkError("UNSAFE_PATH", "The file record route changed while reading.");
    return { absolute, bytes };
  } catch (error) {
    return storageError(error);
  } finally {
    await io.close();
  }
}

export function hasMarkdownSuffix(relative: string): boolean {
  return relative.toLowerCase().endsWith(".md");
}

/** Authoritative ID lookup requires a complete source observation, not an index hit. */
export async function resolveFileRecordPath(
  id: string,
  scanSource: () => Promise<{
    readonly complete: boolean;
    readonly documents: readonly { readonly id: string | null; readonly relativePath: string }[];
  }>,
): Promise<string> {
  const normalized = id.trim();
  if (!/^[A-Za-z0-9][A-Za-z0-9-]{0,127}$/.test(normalized))
    throw new FrameworkError("INVALID_INPUT", "The record ID is not a safe identifier.");
  const scan = await scanSource();
  if (!scan.complete)
    throw new FrameworkError(
      "INCOMPLETE_SCAN",
      `Cannot establish a unique record ID ${normalized} from an incomplete source scan. Use a known path or resolve the scan limits and issues.`,
      { id: normalized },
    );
  const matches = scan.documents.filter((document) => document.id === normalized);
  if (matches.length > 1)
    throw new FrameworkError("AMBIGUOUS_ID", `Ambiguous record ID ${normalized}.`, {
      id: normalized,
      matches: matches.map((document) => document.relativePath).sort(),
    });
  const match = matches[0];
  if (match === undefined)
    throw new FrameworkError("NOT_FOUND", `Unknown record ID ${normalized}.`, { id: normalized });
  return match.relativePath;
}

/** Only caller-supplied record paths may use the suffix alias; stored identities remain exact. */
export async function readMarkdownPath(
  config: { readonly root: string; readonly projectRoot: string; readonly maxFileBytes: number },
  relative: string,
): Promise<{ readonly relative: string; readonly bytes: Buffer }> {
  const read = async (candidate: string) => ({
    relative: candidate,
    ...(await confinedRead(config.root, candidate, config.maxFileBytes, config.projectRoot)),
  });
  try {
    return await read(relative);
  } catch (error) {
    if (!isMissingStoragePath(error) || hasMarkdownSuffix(relative)) throw error;
    return read(`${relative}.md`);
  }
}

export async function confinedMkdir(
  root: string,
  relativeSegments: readonly string[],
  projectRoot = root,
): Promise<string> {
  for (const segment of relativeSegments)
    if (relativeParts(segment).length !== 1)
      throw new FrameworkError("UNSAFE_PATH", "Expected one directory component.");
  await resolveStoragePath(path.join(root, ...relativeSegments), projectRoot, true);
  const io = new ConfinedFilesystem(root, {
    ...storageFilesystemOptions(projectRoot),
    createRoot: false,
  });
  try {
    return await io.ensureDirectory(relativeSegments.join("/"));
  } catch (error) {
    return storageError(error);
  } finally {
    await io.close();
  }
}

/** Atomic publication follows an authorized file link without replacing the link itself. */
export async function writeStorageFileAtomic(
  absolute: string,
  content: string,
  projectRoot = path.dirname(absolute),
  expectedChecksum?: string | null,
  maxFileBytes = 5_000_000,
  guard?: StorageMutationGuard,
  signal?: AbortSignal,
): Promise<void> {
  const expectedRoute = await resolveStoragePath(absolute, projectRoot, true);
  const verify = async () => {
    if ((await resolveStoragePath(absolute, projectRoot, true)) !== expectedRoute)
      throw new FrameworkError("UNSAFE_PATH", "The file record route changed while writing.");
    await guard?.();
  };
  const io = new ConfinedFilesystem(path.dirname(absolute), {
    ...storageFilesystemOptions(projectRoot),
    maxFileBytes,
    verifyMutation: verify,
    createRoot: false,
  });
  const relative = path.basename(absolute);
  try {
    await io.initialize();
    await verify();
    const expected = expectedChecksum === undefined ? await io.hash(relative) : expectedChecksum;
    const staged = await io.stage(relative, content, signal);
    try {
      await verify();
      await io.publish(staged, { expectedChecksum: expected }, signal);
    } finally {
      await staged.cleanup();
    }
  } catch (error) {
    return storageError(error);
  } finally {
    await io.close();
  }
}

export interface StorageScanConfig {
  readonly root: string;
  readonly projectRoot: string;
  readonly maxFileBytes: number;
  readonly maxScanDepth: number;
  readonly maxScanFiles: number;
  readonly maxScanBytes: number;
}

/** Carry logical paths independently of physical targets; only ancestors define a cycle. */
export async function scanStorageDocuments(config: StorageScanConfig) {
  const root = await authorizeStorageRoot(config.root, config.projectRoot);
  const files: { readonly relativePath: string; readonly bytes: Buffer }[] = [];
  const directories: string[] = [];
  const issues: { readonly path: string; readonly code: string; readonly message: string }[] = [];
  const indexPaths: string[] = [];
  let totalBytes = 0;
  let scannedFiles = 0;
  let truncated = false;
  const result = () => ({
    present: root.present,
    files,
    directories: directories.sort(),
    indexFiles: indexPaths.length,
    indexPaths,
    issues,
    complete: !truncated && issues.length === 0,
    truncated,
  });
  if (!root.present) return result();
  const policy = await AllowedPathPolicy.create(storageSymlinkRoots(config.projectRoot));
  const io = new ConfinedFilesystem(config.root, {
    ...storageFilesystemOptions(config.projectRoot),
    readOnly: true,
    maxFileBytes: config.maxFileBytes,
  });
  const visit = async (
    relative: string,
    depth: number,
    ancestors: ReadonlySet<string>,
  ): Promise<void> => {
    if (truncated) return;
    if (depth > config.maxScanDepth) {
      truncated = true;
      issues.push({
        path: relative || ".",
        code: "MAX_DEPTH",
        message: "Source depth bound reached.",
      });
      return;
    }
    let absolute: string;
    let entries: import("node:fs").Dirent[];
    try {
      absolute = assertFileNamespace(await policy.resolve(path.join(config.root, relative)));
      if (ancestors.has(absolute)) {
        issues.push({
          path: relative || ".",
          code: "UNSAFE_PATH",
          message: "Symbolic-link directory cycle rejected.",
        });
        return;
      }
      entries = await io.readDirectory(relative);
    } catch (error) {
      issues.push({
        path: relative || ".",
        code: "UNREADABLE_DIRECTORY",
        message: String(error instanceof Error ? error.message : error),
      });
      return;
    }
    const nextAncestors = new Set([...ancestors, absolute]);
    for (const entry of entries) {
      if (truncated) return;
      if (entry.name.startsWith(".")) continue;
      const candidate = relative ? `${relative}/${entry.name}` : entry.name;
      let physical: string;
      let info: import("node:fs").Stats;
      try {
        physical = assertFileNamespace(await policy.resolve(path.join(config.root, candidate)));
        info = await stat(physical);
      } catch (error) {
        issues.push({
          path: candidate,
          code: "UNSAFE_PATH",
          message: String(error instanceof Error ? error.message : error),
        });
        continue;
      }
      if (info.isDirectory()) {
        directories.push(candidate);
        await visit(candidate, depth + 1, nextAncestors);
        continue;
      }
      if (!info.isFile()) {
        issues.push({
          path: candidate,
          code: "UNSAFE_PATH",
          message: "Non-regular source file rejected.",
        });
        continue;
      }
      if (!entry.name.toLowerCase().endsWith(".md")) continue;
      if (entry.name.toLowerCase() === "index.md") {
        indexPaths.push(candidate);
        continue;
      }
      if (scannedFiles >= config.maxScanFiles) {
        truncated = true;
        issues.push({ path: ".", code: "MAX_FILES", message: "Source file bound reached." });
        return;
      }
      scannedFiles++;
      if (info.size > config.maxFileBytes) {
        issues.push({
          path: candidate,
          code: "FILE_TOO_LARGE",
          message: "Source file exceeds the byte bound.",
        });
        continue;
      }
      if (totalBytes + info.size > config.maxScanBytes) {
        truncated = true;
        issues.push({ path: ".", code: "MAX_BYTES", message: "Source total byte bound reached." });
        return;
      }
      try {
        const bytes = Buffer.from(await io.readBytes(candidate));
        if (
          assertFileNamespace(await policy.resolve(path.join(config.root, candidate))) !== physical
        )
          throw new FrameworkError(
            "UNSAFE_PATH",
            "The file record route changed during discovery.",
          );
        totalBytes += bytes.byteLength;
        if (totalBytes > config.maxScanBytes) {
          truncated = true;
          issues.push({
            path: ".",
            code: "MAX_BYTES",
            message: "Source total byte bound reached.",
          });
          return;
        }
        files.push({ relativePath: candidate, bytes });
      } catch (error) {
        const code = (error as { code?: string }).code;
        issues.push({
          path: candidate,
          code:
            code === "FILE_TOO_LARGE" ? code : code === "PATH" ? "UNSAFE_PATH" : "UNREADABLE_FILE",
          message: String(error instanceof Error ? error.message : error),
        });
      }
    }
  };
  try {
    await visit("", 0, new Set());
    return result();
  } finally {
    await io.close();
  }
}
