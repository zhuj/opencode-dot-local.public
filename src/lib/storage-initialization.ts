import { lstatSync } from "node:fs";
import { lstat, mkdir } from "node:fs/promises";
import path from "node:path";
import { FrameworkError } from "./errors.ts";
import type { FrameworkConfig } from "./types.ts";
import { resolveAllowedPath, resolveAllowedPathSync } from "./vault/allowed-path.ts";
import { ConfinedFilesystem } from "./vault/confined-filesystem.ts";

const within = (root: string, target: string): boolean => {
  const relative = path.relative(root, target);
  return (
    relative === "" ||
    (relative !== ".." && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative))
  );
};

/** Explicit external database paths remain usable, but never widen symbolic-link authority. */
export async function resolveConfiguredDatabasePath(
  filename: string,
  allowedRoots?: readonly string[],
): Promise<string> {
  if (filename === ":memory:" || allowedRoots === undefined) return filename;
  try {
    return await resolveAllowedPath(filename, allowedRoots, { allowMissing: true });
  } catch (error) {
    if (!(error instanceof FrameworkError) || error.code !== "PATH") throw error;
    const absolute = path.resolve(filename);
    let current = path.parse(absolute).root;
    for (const component of absolute.slice(current.length).split(path.sep)) {
      current = path.join(current, component);
      try {
        if ((await lstat(current)).isSymbolicLink()) throw error;
      } catch (cause) {
        if ((cause as NodeJS.ErrnoException).code === "ENOENT") return absolute;
        throw cause;
      }
    }
    return absolute;
  }
}

function resolveConfiguredDatabasePathSync(
  filename: string,
  allowedRoots: readonly string[],
): string {
  try {
    return resolveAllowedPathSync(filename, allowedRoots, { allowMissing: true });
  } catch (error) {
    if (!(error instanceof FrameworkError) || error.code !== "PATH") throw error;
    const absolute = path.resolve(filename);
    let current = path.parse(absolute).root;
    for (const component of absolute.slice(current.length).split(path.sep)) {
      current = path.join(current, component);
      try {
        if (lstatSync(current).isSymbolicLink()) throw error;
      } catch (cause) {
        if ((cause as NodeJS.ErrnoException).code === "ENOENT") return absolute;
        throw cause;
      }
    }
    return absolute;
  }
}

/** Retain a logical route and SQLite inode so two sessions cannot silently coordinate on different files. */
export class ConfiguredDatabaseBinding {
  private constructor(
    private readonly logicalPath: string,
    private readonly physicalPath: string,
    private readonly roots: readonly string[] | undefined,
    private readonly identity: { readonly dev: bigint; readonly ino: bigint } | undefined,
  ) {}

  static capture(
    logicalPath: string,
    physicalPath: string,
    allowedRoots?: readonly string[],
  ): ConfiguredDatabaseBinding {
    if (allowedRoots === undefined || physicalPath === ":memory:")
      return new ConfiguredDatabaseBinding(logicalPath, physicalPath, undefined, undefined);
    const roots = Object.freeze([...allowedRoots]);
    const identity = lstatSync(physicalPath, { bigint: true });
    if (!identity.isFile() || identity.isSymbolicLink())
      throw new FrameworkError("PATH", "The configured database is not a regular file.");
    const binding = new ConfiguredDatabaseBinding(logicalPath, physicalPath, roots, identity);
    binding.verifySync();
    return binding;
  }

  private assertIdentity(actual: {
    readonly dev: bigint;
    readonly ino: bigint;
    isFile(): boolean;
    isSymbolicLink(): boolean;
  }): void {
    if (
      !actual.isFile() ||
      actual.isSymbolicLink() ||
      actual.dev !== this.identity?.dev ||
      actual.ino !== this.identity?.ino
    )
      throw new FrameworkError(
        "PATH",
        "The configured database identity changed; reopen the storage session.",
      );
  }

  verifySync(): void {
    if (!this.roots) return;
    try {
      if (resolveConfiguredDatabasePathSync(this.logicalPath, this.roots) !== this.physicalPath)
        throw new FrameworkError(
          "PATH",
          "The configured database route changed; reopen the storage session.",
        );
      this.assertIdentity(lstatSync(this.physicalPath, { bigint: true }));
    } catch (error) {
      this.unavailable(error);
    }
  }

  async verify(): Promise<void> {
    if (!this.roots) return;
    try {
      if ((await resolveConfiguredDatabasePath(this.logicalPath, this.roots)) !== this.physicalPath)
        throw new FrameworkError(
          "PATH",
          "The configured database route changed; reopen the storage session.",
        );
      this.assertIdentity(await lstat(this.physicalPath, { bigint: true }));
    } catch (error) {
      this.unavailable(error);
    }
  }

  private unavailable(error: unknown): never {
    if (error instanceof FrameworkError) throw error;
    throw new FrameworkError(
      "PATH",
      "The configured database is unavailable; reopen the storage session.",
      {},
      { cause: error },
    );
  }
}

export interface StorageInitializationPaths {
  readonly sourceRoot: string;
  readonly cachePath: string;
  readonly coordinationPath: string;
}

export function assertStorageInitializationUnchanged(
  before: StorageInitializationPaths,
  after: StorageInitializationPaths,
): void {
  if (
    before.sourceRoot !== after.sourceRoot ||
    before.cachePath !== after.cachePath ||
    before.coordinationPath !== after.coordinationPath
  )
    throw new FrameworkError("PATH", "Configured storage routing changed during initialization.");
}

/** Inspect every configured storage route before initialization creates any directory. */
export async function validateStorageInitialization(
  config: FrameworkConfig,
): Promise<StorageInitializationPaths> {
  const roots = config.sync.allowedSymlinkRoots;
  const lock = config.sqlite.lockPath ?? path.join(config.root, ".object-mcp-lock.sqlite");
  if (roots === undefined)
    return { sourceRoot: config.root, cachePath: config.sqlite.path, coordinationPath: lock };
  const source = await resolveAllowedPath(config.root, roots, { allowMissing: true });
  try {
    if (!(await lstat(source)).isDirectory())
      throw new FrameworkError(
        "EEXIST",
        "The configured source root already exists and is not a directory.",
      );
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  const cache = await resolveConfiguredDatabasePath(config.sqlite.path, roots);
  const coordination = await resolveConfiguredDatabasePath(lock, roots);
  if (cache !== ":memory:" && within(source, cache))
    throw new FrameworkError(
      "CONFIG",
      "The SQLite cache must be outside the authoritative object directory after resolving symbolic links.",
    );
  return { sourceRoot: source, cachePath: cache, coordinationPath: coordination };
}

/** Open SQLite at its verified physical path so its sidecars share the target directory. */
export async function prepareConfiguredDatabasePath(
  filename: string,
  allowedRoots?: readonly string[],
): Promise<string> {
  const resolved = await resolveConfiguredDatabasePath(filename, allowedRoots);
  if (resolved === ":memory:") return resolved;
  for (const suffix of ["-journal", "-wal", "-shm"]) {
    const sidecar = `${resolved}${suffix}`;
    try {
      if ((await lstat(sidecar)).isSymbolicLink())
        throw new FrameworkError("PATH", "SQLite sidecars must not be symbolic links.");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
  }
  let confined = false;
  if (allowedRoots !== undefined) {
    try {
      await resolveAllowedPath(resolved, allowedRoots, { allowMissing: true });
      confined = true;
    } catch (error) {
      if (!(error instanceof FrameworkError) || error.code !== "PATH") throw error;
    }
  }
  if (confined && allowedRoots !== undefined) {
    const parent = new ConfinedFilesystem(path.dirname(resolved), {
      allowedSymlinkRoots: allowedRoots,
    });
    try {
      await parent.initialize();
    } finally {
      await parent.close();
    }
  } else await mkdir(path.dirname(resolved), { recursive: true });
  if ((await resolveConfiguredDatabasePath(filename, allowedRoots)) !== resolved)
    throw new FrameworkError("PATH", "The configured database path changed during initialization.");
  return resolved;
}
