import path from "node:path";
import { FrameworkError } from "../../lib/errors.ts";
import {
  assertLegacyDatabaseRoute,
  ConfiguredDatabaseBinding,
  ownerCoordinatorOptions,
  prepareLegacyDatabasePath,
  resolveConfiguredDatabasePath,
} from "../../lib/storage-initialization.ts";
import type { FrameworkConfig } from "../../lib/types.ts";
import { ConfinedFilesystem } from "../../lib/vault/confined-filesystem.ts";
import { type LegacyVaultAdmission, probeVaultAdmission } from "../../lib/vault/owner-admission.ts";
import { VaultOwnerBinding, type VaultPublicationTarget } from "../../lib/vault/owner-binding.ts";
import {
  VaultCoordinator,
  type VaultPublicationLease,
  verifyVaultPublication,
} from "../../lib/vault/owner-coordinator.ts";
import { OWNER_BOUND_STORAGE } from "../../lib/vault/owner-storage.ts";

/**
 * R3-C4: build the SAME cross-process coordination lock ordinary facade
 * mutations hold (FileStore's SqliteProcessLock over the configured
 * coordination database), so root-direct conversion writes fence
 * against editor/doctor writers. Returns undefined when no usable
 * coordination path can be derived from the config.
 */
export async function createConversionCoordinationLock(
  config: {
    readonly root: string;
    readonly sqlite?: {
      readonly lockPath?: string;
      readonly driver?: "better-sqlite3" | "bun";
      readonly customSQLite?: string;
    };
    readonly sync?: {
      readonly lockTimeoutMs?: number;
      readonly allowedSymlinkRoots?: readonly string[];
      readonly confinement?: FrameworkConfig["sync"]["confinement"];
    };
  },
  projectRoot: string,
): Promise<
  | {
      readonly legacyAdmission: LegacyVaultAdmission;
      readonly lock: <A>(work: () => Promise<A>, signal?: AbortSignal) => Promise<A>;
      readonly verify: () => Promise<void>;
      readonly close: () => Promise<void>;
    }
  | undefined
> {
  const lockPath = config.sqlite?.lockPath;
  const root = path.resolve(projectRoot, config.root);
  const roots = config.sync?.allowedSymlinkRoots;
  const admission = await probeVaultAdmission({
    vaultPath: root,
    ...(roots === undefined ? {} : { allowedSymlinkRoots: roots }),
    ...(config.sync?.confinement === undefined ? {} : { confinement: config.sync.confinement }),
  });
  let retained = false;
  try {
    const { SqliteProcessLock } = await import("../../lib/sqlite/process-lock.ts");
    if (admission.kind === "owner-bound")
      throw new FrameworkError(
        "VAULT_PUBLICATION_REFUSED",
        "A marked vault cannot use a legacy conversion lock.",
      );
    if (admission.kind !== "legacy-unmarked" || lockPath === ":memory:") return undefined;
    const logical =
      lockPath === undefined
        ? path.join(root, ".object-mcp-lock.sqlite")
        : path.resolve(projectRoot, lockPath);
    const physical = await resolveConfiguredDatabasePath(logical, roots);
    await prepareLegacyDatabasePath(admission, logical, physical, roots);
    const coordination = await SqliteProcessLock.open({
      path: physical,
      ...(config.sqlite?.driver === undefined ? {} : { driver: config.sqlite.driver }),
      ...(config.sqlite?.customSQLite === undefined
        ? {}
        : { customSQLite: config.sqlite.customSQLite }),
      ...(config.sync?.lockTimeoutMs === undefined ? {} : { timeoutMs: config.sync.lockTimeoutMs }),
    });
    try {
      const binding = ConfiguredDatabaseBinding.capture(logical, coordination.path, roots);
      const verify = async () => {
        await assertLegacyDatabaseRoute(admission, logical, physical, roots);
        await binding.verify();
      };
      retained = true;
      return {
        legacyAdmission: admission,
        lock: async (work, signal) => {
          await verify();
          return coordination.run(async () => {
            await verify();
            const result = await work();
            await verify();
            return result;
          }, signal);
        },
        verify,
        close: async () => {
          try {
            await coordination.close();
          } finally {
            await admission.close();
          }
        },
      };
    } catch (error) {
      await coordination.close();
      throw error;
    }
  } catch (error) {
    if (error instanceof FrameworkError && error.code === "VAULT_PUBLICATION_REFUSED") throw error;
    return undefined;
  } finally {
    if (!retained) await admission.close();
  }
}

/** Internal raw writer route; an existing owner is mandatory and no legacy lock is proposed. */
export async function withOwnerBoundConversionLease<T>(
  config: FrameworkConfig,
  work: (lease: VaultPublicationLease) => Promise<T>,
  signal?: AbortSignal,
): Promise<T> {
  signal?.throwIfAborted();
  if (config.sync.confinement === "portable")
    throw new FrameworkError(
      "VAULT_PUBLICATION_REFUSED",
      "Native conversion requires descriptor confinement.",
    );
  const coordinator = await VaultCoordinator.open(ownerCoordinatorOptions(config));
  let completed = false;
  try {
    return await coordinator.run(async (lease) => {
      const result = await work(lease);
      completed = true;
      return result;
    }, signal);
  } catch (error) {
    if (!completed) throw error;
    throw new FrameworkError(
      "PUBLISH_UNCONFIRMED",
      "Native conversion may have published. Recheck the source before retrying.",
      { mayHavePublished: true },
      { cause: error },
    );
  } finally {
    await coordinator.close();
  }
}

/** Read-only proof, for batches that must authenticate their exact sources before backups. */
export async function verifyHeldConversionTarget(
  config: FrameworkConfig,
  lease: VaultPublicationLease,
  target: VaultPublicationTarget,
): Promise<void> {
  if (config.sync.confinement === "portable")
    throw new FrameworkError(
      "VAULT_PUBLICATION_REFUSED",
      "Native conversion requires descriptor confinement.",
    );
  const binding = await VaultOwnerBinding.admit(ownerCoordinatorOptions(config));
  try {
    await binding.verifyPublicationTarget(target);
    await verifyVaultPublication(lease, target);
  } finally {
    await binding.close();
  }
}

/** Only awaited write() is exposed, so no stage can leave the callback that owns the lease. */
export async function writeOwnerBoundConversion(
  config: FrameworkConfig,
  lease: VaultPublicationLease,
  write: {
    readonly path: string;
    readonly contents: string;
    readonly expectedChecksum: string | null;
    readonly maxFileBytes?: number;
    readonly verifyAdmission?: () => Promise<void>;
    readonly verifyTarget?: (target: VaultPublicationTarget) => Promise<void>;
    readonly notePublication?: () => void;
  },
  signal?: AbortSignal,
): Promise<void> {
  if (config.sync.confinement === "portable")
    throw new FrameworkError(
      "VAULT_PUBLICATION_REFUSED",
      "Native conversion requires descriptor confinement.",
    );
  const binding = await VaultOwnerBinding.admit(ownerCoordinatorOptions(config));
  try {
    const files = new ConfinedFilesystem(config.root, {
      createRoot: false,
      confinement: "descriptor",
      followSymlinks: false,
      maxFileBytes: write.maxFileBytes ?? config.sync.maxFileBytes,
      ...(config.sync.allowedSymlinkRoots === undefined
        ? {}
        : { allowedSymlinkRoots: config.sync.allowedSymlinkRoots }),
      ...(write.verifyAdmission ? { verifyMutation: write.verifyAdmission } : {}),
      [OWNER_BOUND_STORAGE]: () => ({
        verify: async (target) => {
          await binding.verifyPublicationTarget(target);
          await write.verifyTarget?.(target);
          await verifyVaultPublication(lease, target);
        },
        run: (work) => work(),
        retainStage: () => {},
        notePublication: write.notePublication ?? (() => {}),
      }),
    });
    try {
      await files.write(
        write.path,
        write.contents,
        { expectedChecksum: write.expectedChecksum },
        signal,
      );
    } finally {
      await files.close();
    }
  } finally {
    await binding.close();
  }
}
