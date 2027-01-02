import { lstat, realpath, statfs } from "node:fs/promises";
import path from "node:path";
import {
  ownerCoordinatorOptions,
  prepareLegacyDatabasePath,
  resolveConfiguredDatabasePath,
} from "../../lib/storage-initialization.ts";
import type { FrameworkConfig } from "../../lib/types.ts";
import { ConfinedDirectory } from "../../lib/vault/confined-directory.ts";
import { ConfinedFilesystem } from "../../lib/vault/confined-filesystem.ts";
import {
  assertLegacyVaultEffect,
  LEGACY_VAULT_EFFECTS,
  probeVaultAdmission,
} from "../../lib/vault/owner-admission.ts";
import { optionalStat, VaultOwnerBinding } from "../../lib/vault/owner-binding.ts";
import { DomainError } from "../contracts.js";

export function probeDiagramVault(config: FrameworkConfig, bindingRequired?: true) {
  return probeVaultAdmission({
    ...ownerCoordinatorOptions(config),
    confinement: config.sync.confinement,
    ...(bindingRequired ? { bindingRequired } : {}),
  });
}

/** A legacy-only entry may not use a marked root, even with explicit trust flags. */
export async function assertUnmarkedDiagramRoute(
  vaultPath: string,
  allowedSymlinkRoots?: readonly string[],
): Promise<void> {
  const admission = await probeVaultAdmission({
    vaultPath,
    ...(allowedSymlinkRoots ? { allowedSymlinkRoots } : {}),
  });
  try {
    if (admission.kind === "owner-bound")
      throw new DomainError(
        "VAULT_PUBLICATION_REFUSED",
        "This diagram route requires its vault owner.",
        [],
        409,
      );
  } finally {
    await admission.close();
  }
}

export async function prepareLegacyDiagramDirectory(vaultPath: string): Promise<void> {
  let ancestor = vaultPath;
  let entry = await optionalStat(ancestor);
  while (!entry) {
    ancestor = path.dirname(ancestor);
    entry = await optionalStat(ancestor);
  }
  if (!entry.isDirectory()) throw invalidStoragePath();
  const physical = await realpath(ancestor);
  const admission = await probeVaultAdmission({ vaultPath: physical });
  try {
    if (admission.kind !== "legacy-unmarked")
      throw new DomainError(
        "VAULT_PUBLICATION_REFUSED",
        "Cannot scaffold a legacy directory in an owner-bound vault.",
        [],
        409,
      );
    const relative = path.relative(ancestor, vaultPath);
    if (!relative) return;
    const verify = async () => {
      if ((await realpath(ancestor)) !== physical) throw invalidStoragePath();
    };
    const files = new ConfinedFilesystem(physical, {
      verifyMutation: verify,
      [LEGACY_VAULT_EFFECTS]: admission,
    });
    try {
      await verify();
      await files.ensureDirectory(relative);
      if ((await realpath(vaultPath)) !== path.join(physical, relative)) throw invalidStoragePath();
    } finally {
      await files.close();
    }
  } finally {
    await admission.close();
  }
}

export async function prepareLegacyStudioCache(storage: string, logical: string): Promise<string> {
  const admission = await probeVaultAdmission({ vaultPath: storage });
  try {
    if (admission.kind !== "legacy-unmarked")
      throw new DomainError(
        "VAULT_PUBLICATION_REFUSED",
        "The legacy Studio cache requires unmarked storage.",
        [],
        409,
      );
    const physical = await resolveConfiguredDatabasePath(logical, [storage]);
    return await prepareLegacyDatabasePath(admission, logical, physical, [storage]);
  } finally {
    await admission.close();
  }
}

export async function openModelDirectory(absolute: string): Promise<ConfinedDirectory> {
  if ((await realpath(absolute)) !== absolute) throw invalidStoragePath();
  const descriptors =
    process.platform === "linux" &&
    (await statfs("/proc/self/fd").catch(() => undefined))?.type === 0x9fa0;
  return ConfinedDirectory.openAbsolute(absolute, descriptors, undefined, absolute, async () => {
    if ((await realpath(absolute)) !== absolute) throw invalidStoragePath();
  });
}

export function invalidStoragePath(): DomainError {
  return new DomainError(
    "INVALID_STORAGE_PATH",
    "Model storage must be a real directory below its configured parent.",
    [],
    400,
  );
}

export async function withModelChild<T>(
  parent: ConfinedDirectory,
  options: { readonly id: string; readonly create?: boolean },
  work: (directory: ConfinedDirectory) => Promise<T>,
): Promise<T> {
  const admission = options.create
    ? await probeVaultAdmission({ vaultPath: parent.absolute })
    : undefined;
  try {
    const model = await parent.open(options.id, options.create, async () => {
      if (admission?.kind !== "legacy-unmarked")
        throw new DomainError(
          "VAULT_PUBLICATION_REFUSED",
          "Cannot scaffold a model in an owner-bound vault.",
          [],
          409,
        );
      await assertLegacyVaultEffect(admission, {
        parent,
        name: options.id,
        logicalPath: parent.logicalChild(options.id),
      });
    });
    try {
      return await work(model);
    } finally {
      await model.close();
    }
  } finally {
    await admission?.close();
  }
}

const sidecars = ["", "-journal", "-wal", "-shm"];

/** Resolve aliases before creating Studio, including aliases to native coordination files. */
export async function assertSeparateStudioCache(
  studioPath: string,
  storage: string,
  source: FrameworkConfig,
  ownerBound = false,
): Promise<void> {
  const coordinatorPath = ownerBound
    ? await admittedCoordinatorPath(source)
    : (source.sqlite.lockPath ?? path.join(source.root, ".object-mcp-lock.sqlite"));
  const nativePaths = [source.sqlite.path, coordinatorPath].filter((name) => name !== ":memory:");
  async function fileFamily(filename: string, roots?: readonly string[]) {
    const physical = await resolveConfiguredDatabasePath(filename, roots);
    return Promise.all(
      sidecars.map(async (suffix) => {
        const candidate = await resolveConfiguredDatabasePath(physical + suffix, roots);
        const stat = await lstat(candidate, { bigint: true }).catch(
          (error: NodeJS.ErrnoException) => {
            if (error.code !== "ENOENT") throw error;
          },
        );
        return { candidate, stat };
      }),
    );
  }
  if (ownerBound) {
    for (const suffix of sidecars) {
      const entry = await optionalStat(studioPath + suffix);
      if (entry && (!entry.isFile() || entry.nlink !== 1n))
        throw new DomainError(
          "INVALID_STORAGE_CONFIG",
          "Studio cannot use aliased database files or sidecars.",
          [],
          409,
        );
    }
  }
  const studio = await fileFamily(studioPath, [storage]);
  for (const filename of nativePaths) {
    const native = await fileFamily(filename, source.sync.allowedSymlinkRoots);
    if (
      studio.some((left) =>
        native.some(
          (right) =>
            left.candidate === right.candidate ||
            (left.stat &&
              right.stat &&
              left.stat.dev === right.stat.dev &&
              left.stat.ino === right.stat.ino),
        ),
      )
    )
      throw new DomainError(
        "INVALID_STORAGE_CONFIG",
        "Studio cannot share a native object cache, coordination file, or SQLite sidecar.",
        [],
        409,
      );
  }
}

async function admittedCoordinatorPath(config: FrameworkConfig): Promise<string> {
  const binding = await VaultOwnerBinding.admit(ownerCoordinatorOptions(config));
  try {
    return binding.coordinatorPath;
  } finally {
    await binding.close();
  }
}
