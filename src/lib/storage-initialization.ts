import { lstatSync } from "node:fs";
import { lstat, mkdir } from "node:fs/promises";
import path from "node:path";
import { authoredCoordinatorPath } from "./config.ts";
import { FrameworkError } from "./errors.ts";
import type { FrameworkConfig } from "./types.ts";
import { resolveAllowedPath, resolveAllowedPathSync } from "./vault/allowed-path.ts";
import { ConfinedFilesystem } from "./vault/confined-filesystem.ts";
import {
  assertLegacyStoragePath,
  bootstrapLegacyVault,
  type LegacyVaultAdmission,
  type MissingVaultAdmission,
  prepareLegacyDirectory,
  probeVaultAdmission,
  verifyLegacyVaultAdmission,
} from "./vault/owner-admission.ts";
import type { VaultCoordinatorOptions } from "./vault/owner-coordinator.ts";
import { assertOutsideRecoveryNamespace } from "./vault/recovery-namespace.ts";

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

export function ownerCoordinatorOptions(config: FrameworkConfig): VaultCoordinatorOptions {
  const assertedCoordinatorPath = authoredCoordinatorPath(config);
  return {
    vaultPath: config.root,
    driver: config.sqlite.driver,
    timeoutMs: config.sync.lockTimeoutMs,
    ...(config.sqlite.customSQLite === undefined
      ? {}
      : { customSQLite: config.sqlite.customSQLite }),
    ...(config.sync.allowedSymlinkRoots === undefined
      ? {}
      : { allowedSymlinkRoots: config.sync.allowedSymlinkRoots }),
    ...(assertedCoordinatorPath === undefined ? {} : { assertedCoordinatorPath }),
  };
}

/** A bound writer never resolves the legacy coordinator proposal. */
export async function resolveOwnerBoundCache(
  config: FrameworkConfig,
  source: string,
): Promise<string> {
  assertOutsideRecoveryNamespace(config.sqlite.path);
  const cache = await resolveConfiguredDatabasePath(
    config.sqlite.path,
    config.sync.allowedSymlinkRoots,
  );
  if (cache === ":memory:") return cache;
  const absolute = path.resolve(cache);
  assertOutsideRecoveryNamespace(absolute);
  if (within(source, absolute))
    throw new FrameworkError(
      "CONFIG",
      "The SQLite cache must be outside the authoritative object directory.",
    );
  if (config.sync.allowedSymlinkRoots === undefined) {
    let current = path.parse(absolute).root;
    for (const part of absolute.slice(current.length).split(path.sep)) {
      current = path.join(current, part);
      try {
        if ((await lstat(current)).isSymbolicLink())
          throw new FrameworkError(
            "PATH",
            "An owner-bound cache symlink requires an allowed path policy.",
          );
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") break;
        throw error;
      }
    }
  }
  return absolute;
}

/** Recheck the configured family before a legacy engine can open or write it. */
export async function assertLegacyDatabaseRoute(
  admission: LegacyVaultAdmission | MissingVaultAdmission,
  logical: string,
  physical: string,
  roots?: readonly string[],
): Promise<void> {
  if (logical === ":memory:" && physical === ":memory:") {
    await verifyLegacyVaultAdmission(admission);
    return;
  }
  if ((await resolveConfiguredDatabasePath(logical, roots)) !== physical)
    throw new FrameworkError("VAULT_PUBLICATION_REFUSED", "The legacy database route changed.");
  // Every filename in this family below is checked no-follow in the same physical parent.
  await assertLegacyStoragePath(admission, physical);
  for (const suffix of ["", "-journal", "-wal", "-shm"]) {
    const candidate = physical + suffix;
    try {
      const info = await lstat(candidate);
      if (!info.isFile() || info.nlink !== 1)
        throw new FrameworkError(
          "VAULT_PUBLICATION_REFUSED",
          "A legacy database entry is not a single regular file.",
        );
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
  }
}

export async function validateLegacyStorageRoutes(
  config: FrameworkConfig,
  admission: LegacyVaultAdmission | MissingVaultAdmission,
): Promise<StorageInitializationPaths> {
  const paths = await validateStorageInitialization(config);
  if (paths.sourceRoot !== admission.physicalRoot || config.root !== admission.logicalRoot)
    throw new FrameworkError("VAULT_PUBLICATION_REFUSED", "The legacy source route changed.");
  const roots = config.sync.allowedSymlinkRoots;
  const lock = config.sqlite.lockPath ?? path.join(config.root, ".object-mcp-lock.sqlite");
  await assertLegacyDatabaseRoute(admission, config.sqlite.path, paths.cachePath, roots);
  await assertLegacyDatabaseRoute(admission, lock, paths.coordinationPath, roots);
  return paths;
}

export async function prepareLegacyDatabasePath(
  admission: LegacyVaultAdmission,
  logical: string,
  physical: string,
  roots?: readonly string[],
): Promise<string> {
  await assertLegacyDatabaseRoute(admission, logical, physical, roots);
  if (physical === ":memory:") return physical;
  await prepareLegacyDirectory(admission, path.dirname(physical));
  await assertLegacyDatabaseRoute(admission, logical, physical, roots);
  return physical;
}

/** The admitted native writer must not open a derived cache inside any owning vault. */
export async function prepareAdmittedNativeCache(
  config: FrameworkConfig,
  physicalSource: string,
  admitWriter: () => Promise<string>,
): Promise<string> {
  const cache = await resolveOwnerBoundCache(config, physicalSource);
  if (cache === ":memory:") return admitWriter();
  const initial = await probeVaultAdmission({
    vaultPath: path.dirname(cache),
    confinement: config.sync.confinement,
  }).catch(() => {
    throw new FrameworkError(
      "VAULT_PUBLICATION_REFUSED",
      "The native cache route cannot be proven disjoint from an owning vault.",
    );
  });
  let created: LegacyVaultAdmission | undefined;
  try {
    if (initial.kind === "owner-bound")
      throw new FrameworkError(
        "VAULT_PUBLICATION_REFUSED",
        "The native cache must stay outside owning vaults.",
      );
    await assertLegacyDatabaseRoute(
      initial,
      config.sqlite.path,
      cache,
      config.sync.allowedSymlinkRoots,
    );
    if ((await admitWriter()) !== cache)
      throw new FrameworkError("PATH", "The native cache route changed during admission.");
    if (initial.kind === "missing") created = await bootstrapLegacyVault(initial);
    const existing = created ?? initial;
    await assertLegacyDatabaseRoute(
      existing,
      config.sqlite.path,
      cache,
      config.sync.allowedSymlinkRoots,
    );
    return cache;
  } finally {
    try {
      await created?.close();
    } finally {
      await initial.close();
    }
  }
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
