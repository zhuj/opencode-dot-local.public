import {
  closeSync,
  constants,
  fstatSync,
  lstatSync,
  openSync,
  readFileSync,
  statfsSync,
} from "node:fs";
import { lstat, stat } from "node:fs/promises";
import path from "node:path";
import { FrameworkError } from "../lib/errors.ts";
import { assertDatabaseSourcesDisjointSync } from "../lib/storage-source-boundary-sync.ts";
import { AllowedPathPolicy } from "../lib/vault/allowed-path.ts";
import { ConfinedDirectory } from "../lib/vault/confined-directory.ts";
import {
  ConfinedFilesystem,
  resolveAllowedPath,
  resolveAllowedPathSync,
} from "../lib/vault/index.ts";
import {
  assertLegacyStoragePath,
  assertLegacyVaultEffect,
  LEGACY_VAULT_EFFECTS,
  type LegacyVaultAdmission,
  probeVaultAdmission,
  type VaultAdmissionOptions,
} from "../lib/vault/owner-admission.ts";
import { SIDECAR_SUFFIXES, VAULT_OWNER_FILENAME } from "../lib/vault/owner-binding.ts";
import { isProjectPath, storageFilesystemOptions, storageSymlinkRoots } from "../storage-paths.ts";

export const isMissingStoragePath = (error: unknown): boolean =>
  ["ENOENT", "ENOTDIR"].includes((error as NodeJS.ErrnoException | undefined)?.code ?? "");

export function independentStorageRefused(cause?: unknown): FrameworkError {
  return new FrameworkError(
    "VAULT_PUBLICATION_REFUSED",
    "Independent file storage cannot write across an owned or unverifiable vault boundary. Use a verified disjoint route.",
    {},
    { cause },
  );
}

function optionalStatSync(filename: string) {
  try {
    return lstatSync(filename, { bigint: true });
  } catch (error) {
    if (!(error instanceof Error) || Reflect.get(error, "code") !== "ENOENT") throw error;
    return undefined;
  }
}

function storageDescriptors(): boolean {
  return process.platform === "linux" && statfsSync("/proc/self/fd").type === 0x9fa0;
}

function mountKeySync(directory: string, isDirectory = true): string {
  if (process.platform !== "linux") return String(lstatSync(directory, { bigint: true }).dev);
  if (!storageDescriptors()) throw independentStorageRefused();
  const fd = openSync(
    directory,
    constants.O_RDONLY |
      constants.O_NOFOLLOW |
      (isDirectory ? constants.O_DIRECTORY : constants.O_NONBLOCK),
  );
  try {
    const named = lstatSync(directory, { bigint: true });
    const opened = fstatSync(fd, { bigint: true });
    const id = /^mnt_id:\s*(\d+)$/m.exec(readFileSync(`/proc/self/fdinfo/${fd}`, "utf8"))?.[1];
    if (!id || named.dev !== opened.dev || named.ino !== opened.ino)
      throw independentStorageRefused();
    return id;
  } finally {
    closeSync(fd);
  }
}

/** SQLite calls synchronously and can write through an already-open handle. Check before each effect. */
export function assertIndependentStoragePathsSync(
  projectRoot: string,
  paths: readonly string[],
): void {
  try {
    const project = resolveAllowedPathSync(projectRoot, storageSymlinkRoots(projectRoot));
    const mount = mountKeySync(project);
    const checked = new Set<string>();
    for (const filename of paths) {
      let nearest = true;
      if (filename.toLowerCase().split(path.sep).includes(VAULT_OWNER_FILENAME))
        throw independentStorageRefused();
      for (let at = filename; nearest || !checked.has(at); at = path.dirname(at)) {
        const info = optionalStatSync(at);
        if (info) {
          if (info.isSymbolicLink()) throw independentStorageRefused();
          if (info.isDirectory()) {
            if (
              (nearest && mountKeySync(at) !== mount) ||
              optionalStatSync(path.join(at, VAULT_OWNER_FILENAME))
            )
              throw independentStorageRefused();
            nearest = false;
          } else if (at !== filename || !info.isFile() || mountKeySync(at, false) !== mount) {
            throw independentStorageRefused();
          }
        }
        checked.add(at);
      }
    }
  } catch (error) {
    throw independentStorageRefused(error);
  }
}

export async function openIndependentStorageProof(
  projectRoot: string,
  logicalRoot = projectRoot,
): Promise<LegacyVaultAdmission> {
  try {
    const proof = await probeVaultAdmission({
      vaultPath: path.resolve(logicalRoot),
      allowedSymlinkRoots: storageSymlinkRoots(projectRoot),
    });
    if (proof.kind === "legacy-unmarked") return proof;
    await proof.close();
    throw independentStorageRefused();
  } catch (error) {
    throw independentStorageRefused(error);
  }
}

async function checkIndependentRoute(proof: LegacyVaultAdmission, physical: string): Promise<void> {
  try {
    await assertLegacyStoragePath(proof, physical);
  } catch (error) {
    throw independentStorageRefused(error);
  }
}

// Once observed, missing owner metadata can never reactivate legacy effects for this session.
const observedOwners = new WeakSet<VaultAdmissionOptions>();

/** Preflight all known destinations before initiating a multi-effect operation. */
export async function assertIndependentStorageRoutes(
  projectRoot: string,
  logicalPaths: readonly string[],
  selection?: VaultAdmissionOptions,
): Promise<void> {
  if (logicalPaths.length === 0) return;
  const roots = storageSymlinkRoots(projectRoot);
  const authorized: { readonly logical: string; readonly physical: string }[] = [];
  for (const logical of logicalPaths) {
    const physical = await resolveAllowedPath(logical, roots, { allowMissing: true }).catch(
      storageError,
    );
    authorized.push({ logical, physical });
  }
  if (selection) {
    try {
      const selected = await probeVaultAdmission(
        observedOwners.has(selection) ? { ...selection, bindingRequired: true } : selection,
      );
      try {
        if (selected.kind === "owner-bound") {
          observedOwners.add(selection);
          const protectedPaths = [
            selected.logicalRoot,
            selected.physicalRoot,
            selected.coordinatorPath,
            ...SIDECAR_SUFFIXES.map((suffix) => selected.coordinatorPath + suffix),
          ];
          for (const { logical, physical } of authorized) {
            if (
              protectedPaths.some(
                (route) => isProjectPath(route, logical) || isProjectPath(route, physical),
              )
            )
              throw independentStorageRefused();
          }
        }
      } finally {
        await selected.close();
      }
    } catch (error) {
      throw independentStorageRefused(error);
    }
  }
  const proof = await openIndependentStorageProof(projectRoot);
  try {
    for (const { physical } of authorized) await checkIndependentRoute(proof, physical);
    assertIndependentStoragePathsSync(
      projectRoot,
      authorized.map(({ physical }) => physical),
    );
  } finally {
    await proof.close();
  }
}

/** Use the physical parent for old directory locks, including release after a logical alias moves. */
export async function withStorageEntryEffect<T>(
  projectRoot: string,
  logical: string,
  physical: string,
  work: (target: string) => Promise<T>,
): Promise<T> {
  const proof = await openIndependentStorageProof(projectRoot);
  try {
    const parent = await ConfinedDirectory.openAbsolute(
      path.dirname(physical),
      storageDescriptors(),
    );
    try {
      await assertLegacyVaultEffect(proof, {
        parent,
        name: path.basename(physical),
        logicalPath: logical,
      });
      return await work(parent.child(path.basename(physical)));
    } finally {
      await parent.close();
    }
  } finally {
    await proof.close();
  }
}

function storageError(error: unknown): never {
  if (["PATH", "ELOOP"].includes((error as { code?: string } | undefined)?.code ?? ""))
    throw new FrameworkError("UNSAFE_PATH", error instanceof Error ? error.message : String(error));
  throw error;
}

/** File records reference semantic sources; they never adopt those sources through filesystem aliases. */
function assertFileNamespace(filename: string): string {
  const parts = filename.toLowerCase().split(path.sep);
  if (
    parts.some(
      (part, index) =>
        (parts[index - 1] === ".local" && (part === "objects" || part === "models")) ||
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
interface StorageCacheRoutes {
  readonly root: string;
  readonly projectRoot: string;
  readonly cachePath: string;
  readonly cacheLockPath: string;
  readonly vaultAdmission?: VaultAdmissionOptions;
}

export async function assertFileCacheSelection(config: StorageCacheRoutes): Promise<void> {
  if (!config.vaultAdmission) return;
  const allowed = storageSymlinkRoots(config.projectRoot);
  const family = [config.cachePath, config.cacheLockPath].flatMap((logical) => {
    const physical = resolveAllowedPathSync(logical, allowed, { allowMissing: true });
    return [logical, physical, ...SIDECAR_SUFFIXES.map((suffix) => physical + suffix)];
  });
  await assertIndependentStorageRoutes(
    config.projectRoot,
    [config.root, ...family],
    config.vaultAdmission,
  );
}

export function assertFileCacheEffect(config: StorageCacheRoutes, physicalDatabase: string): void {
  const allowed = storageSymlinkRoots(config.projectRoot);
  const resolve = (logical: string) =>
    resolveAllowedPathSync(logical, allowed, { allowMissing: true });
  const cache = resolve(config.cachePath);
  const lock = resolve(config.cacheLockPath);
  if (cache !== physicalDatabase) throw independentStorageRefused();
  const family = [cache, lock].flatMap((database) => [
    database,
    ...SIDECAR_SUFFIXES.map((suffix) => database + suffix),
  ]);
  for (const database of [cache, lock]) {
    for (const suffix of ["", "-journal", "-wal", "-shm"]) {
      const info = optionalStatSync(database + suffix);
      if (info && (!info.isFile() || info.nlink !== 1n))
        throw new FrameworkError(
          "UNSAFE_PATH",
          "SQLite databases and sidecars must be single regular files.",
        );
    }
  }
  assertIndependentStoragePathsSync(config.projectRoot, [resolve(config.root), ...family]);
}

/** Validate all configured routes before synchronous SQLite initialization creates anything. */
export function resolveStorageCachePaths<T extends StorageCacheRoutes>(config: T): T {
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
    assertFileCacheEffect(config, resolved.cachePath);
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

export type StorageMutationGuard = (logicalPath?: string) => Promise<void>;

export function storageMutationGuard(
  root: string,
  lockDirectory: string,
  projectRoot: string,
  selection?: VaultAdmissionOptions,
): StorageMutationGuard {
  const source = new StorageDirectoryBinding(root, projectRoot);
  const locks = new StorageDirectoryBinding(lockDirectory, projectRoot);
  return async (logicalPath) => {
    source.verifySync();
    locks.verifySync();
    if (selection)
      await assertIndependentStorageRoutes(
        projectRoot,
        [root, lockDirectory, ...(logicalPath ? [logicalPath] : [])],
        selection,
      );
    const roots = storageSymlinkRoots(projectRoot);
    assertIndependentStoragePathsSync(
      projectRoot,
      [root, lockDirectory].map((route) =>
        resolveAllowedPathSync(route, roots, { allowMissing: true }),
      ),
    );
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
  const logical = path.join(root, ...relativeSegments);
  await assertIndependentStorageRoutes(projectRoot, [logical]).catch(storageError);
  await resolveStoragePath(logical, projectRoot, true);
  const proof = await openIndependentStorageProof(projectRoot, root);
  const io = new ConfinedFilesystem(root, {
    ...storageFilesystemOptions(projectRoot),
    createRoot: false,
    [LEGACY_VAULT_EFFECTS]: proof,
  });
  try {
    return await io.ensureDirectory(relativeSegments.join("/"));
  } catch (error) {
    return storageError(error);
  } finally {
    await io.close().finally(() => proof.close());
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
  const expectedRoute = await resolveAllowedPath(absolute, storageSymlinkRoots(projectRoot), {
    allowMissing: true,
  }).catch(storageError);
  await assertIndependentStorageRoutes(projectRoot, [absolute]).catch(storageError);
  const proof = await openIndependentStorageProof(projectRoot, path.dirname(absolute));
  const verify = async () => {
    if ((await resolveStoragePath(absolute, projectRoot, true)) !== expectedRoute)
      throw new FrameworkError("UNSAFE_PATH", "The file record route changed while writing.");
    await guard?.(absolute);
    assertIndependentStoragePathsSync(projectRoot, [expectedRoute]);
  };
  const io = new ConfinedFilesystem(path.dirname(absolute), {
    ...storageFilesystemOptions(projectRoot),
    maxFileBytes,
    verifyMutation: verify,
    [LEGACY_VAULT_EFFECTS]: proof,
    createRoot: false,
  });
  const relative = path.basename(absolute);
  try {
    await io.initialize();
    await checkIndependentRoute(proof, expectedRoute);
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
    await io.close().finally(() => proof.close());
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

type ParsedStorageDocument<T> = Omit<T, "relativePath"> & { readonly relativePath: string };

/** Parse admitted bytes without changing discovery status, order, or logical paths. */
export async function scanParsedStorageDocuments<T extends object>(
  config: StorageScanConfig,
  parse: (bytes: Buffer, relativePath: string) => T,
) {
  const { files, ...scan } = await scanStorageDocuments(config);
  const documents = files.map<ParsedStorageDocument<T>>(({ relativePath, bytes }) => ({
    ...parse(bytes, relativePath),
    relativePath,
  }));
  return { ...scan, documents };
}

/** Count all observed non-null IDs, regardless of record validity or classification. */
export function countDuplicateIds(documents: readonly { readonly id: string | null }[]) {
  const ids = new Map<string, number>();
  const ambiguous = new Set<string>();
  for (const { id } of documents) {
    if (id === null) continue;
    ids.set(id, (ids.get(id) ?? 0) + 1);
  }
  for (const [id, count] of ids) if (count > 1) ambiguous.add(id);
  return { ids, ambiguous };
}
