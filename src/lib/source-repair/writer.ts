import { lstat } from "node:fs/promises";
import path from "node:path";
import {
  assertLegacyDatabaseRoute,
  ConfiguredDatabaseBinding,
  prepareConfiguredDatabasePath,
  prepareLegacyDatabasePath,
  resolveConfiguredDatabasePath,
} from "../storage-initialization.ts";
import { assertDatabaseSourcesDisjoint } from "../storage-source-boundary.ts";
import { errorCode } from "../vault/confined-directory.ts";
import { ConfinedFilesystem } from "../vault/confined-filesystem.ts";
import { LEGACY_VAULT_EFFECTS, type LegacyVaultAdmission } from "../vault/owner-admission.ts";
import { OWNER_BOUND_STORAGE, type VaultMutationScope } from "../vault/owner-storage.ts";
import type { RepairBackups } from "../vault/repair-backups.ts";
import { SourceRepairError } from "./apply.ts";
import type { SourceRepairSettings } from "./plan.ts";

export interface HeldRepairAction {
  readonly scope: VaultMutationScope;
  withBackups<A>(actionId: string, work: (backups: RepairBackups) => Promise<A>): Promise<A>;
}

export interface RepairWriter {
  readonly files: ConfinedFilesystem;
  run<A>(work: (held?: HeldRepairAction) => Promise<A>, signal: AbortSignal): Promise<A>;
  close(): Promise<void>;
}

export interface RepairRootIdentity {
  readonly dev: bigint;
  readonly ino: bigint;
}

export async function openRepairWriter(
  settings: SourceRepairSettings,
  canonicalRoot: string,
  rootIdentity: RepairRootIdentity,
  admission?: LegacyVaultAdmission,
): Promise<RepairWriter> {
  let binding: ConfiguredDatabaseBinding | undefined;
  const files = new ConfinedFilesystem(settings.root, {
    createRoot: false,
    ...(admission === undefined ? {} : { [LEGACY_VAULT_EFFECTS]: admission }),
    maxFileBytes: settings.maxBytes,
    confinement: settings.confinement,
    ...(settings.allowedSymlinkRoots ? { allowedSymlinkRoots: settings.allowedSymlinkRoots } : {}),
    verifyMutation: async () => {
      if (!binding)
        throw new SourceRepairError("COORDINATION_UNSAFE", "Repair coordination is unavailable.");
      await binding.verify();
    },
  });
  try {
    await files.initialize();
    await files[OWNER_BOUND_STORAGE](async (root) => {
      const identity = await root.handle.stat({ bigint: true });
      if (
        root.absolute !== canonicalRoot ||
        identity.dev !== rootIdentity.dev ||
        identity.ino !== rootIdentity.ino
      )
        throw new SourceRepairError("ROOT_CHANGED", "Repair root identity changed.");
    });
    const lockPath = settings.lockPath ?? path.join(settings.root, ".object-mcp-lock.sqlite");
    let coordinatorPath = lockPath;
    if (settings.allowedSymlinkRoots) {
      coordinatorPath = await resolveConfiguredDatabasePath(lockPath, settings.allowedSymlinkRoots);
      await assertDatabaseSourcesDisjoint(
        settings.root,
        [coordinatorPath],
        settings.allowedSymlinkRoots,
      );
      if (
        !admission &&
        (await prepareConfiguredDatabasePath(lockPath, settings.allowedSymlinkRoots)) !==
          coordinatorPath
      )
        throw new SourceRepairError("PATH", "Repair coordination routing changed.");
    } else await assertSafeCoordinatorPaths(lockPath);
    await assertSafeCoordinatorPaths(coordinatorPath);
    if (admission)
      await prepareLegacyDatabasePath(
        admission,
        lockPath,
        coordinatorPath,
        settings.allowedSymlinkRoots,
      );
    const verify = async () => {
      if (admission)
        await assertLegacyDatabaseRoute(
          admission,
          lockPath,
          coordinatorPath,
          settings.allowedSymlinkRoots,
        );
    };
    await verify();
    const { SqliteProcessLock: ProcessLock } = await import("../sqlite/process-lock.ts");
    const coordinator = await ProcessLock.open({
      path: coordinatorPath,
      driver: settings.driver,
      timeoutMs: settings.lockTimeoutMs,
    });
    try {
      const admitted = ConfiguredDatabaseBinding.capture(
        lockPath,
        coordinatorPath,
        settings.allowedSymlinkRoots,
      );
      binding = admitted;
      return {
        files,
        async run(work, signal) {
          await admitted.verify();
          await verify();
          return coordinator.run(async () => {
            await admitted.verify();
            await verify();
            signal.throwIfAborted();
            return work();
          }, signal);
        },
        async close() {
          try {
            await coordinator.close();
          } finally {
            await files.close();
          }
        },
      };
    } catch (error) {
      await coordinator.close();
      throw error;
    }
  } catch (error) {
    await files.close();
    throw error;
  }
}

async function assertSafeCoordinatorPaths(coordinatorPath: string): Promise<void> {
  for (const candidate of [
    coordinatorPath,
    `${coordinatorPath}-journal`,
    `${coordinatorPath}-wal`,
    `${coordinatorPath}-shm`,
  ]) {
    try {
      const details = await lstat(candidate);
      if (!details.isFile() || details.isSymbolicLink() || details.nlink !== 1)
        throw new SourceRepairError(
          "COORDINATION_UNSAFE",
          "The repair coordination path is not a regular file.",
        );
    } catch (error) {
      if (error instanceof SourceRepairError) throw error;
      if (errorCode(error) === "ENOENT") continue;
      throw new SourceRepairError(
        "COORDINATION_UNSAFE",
        "The repair coordination path cannot be safely inspected.",
      );
    }
  }
}
