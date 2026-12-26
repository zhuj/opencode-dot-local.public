import { lstat, stat } from "node:fs/promises";
import type { SqliteProcessLock } from "../sqlite/process-lock.ts";
import {
  ConfiguredDatabaseBinding,
  prepareConfiguredDatabasePath,
  resolveConfiguredDatabasePath,
} from "../storage-initialization.ts";
import { assertDatabaseSourcesDisjoint } from "../storage-source-boundary.ts";
import { errorCode } from "../vault/confined-directory.ts";
import { ConfinedFilesystem } from "../vault/confined-filesystem.ts";
import { SourceRepairError } from "./apply.ts";
import type { SourceRepairSettings } from "./plan.ts";

export interface RepairWriter {
  readonly files: ConfinedFilesystem;
  readonly coordinator: SqliteProcessLock;
  readonly binding: ConfiguredDatabaseBinding;
}

export async function openRepairWriter(
  settings: SourceRepairSettings,
  canonicalRoot: string,
  rootIdentity: { readonly dev: number | bigint; readonly ino: number | bigint },
): Promise<RepairWriter> {
  let binding: ConfiguredDatabaseBinding | undefined;
  const files = new ConfinedFilesystem(settings.root, {
    createRoot: false,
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
    const identity = await stat(files.root);
    if (
      files.root !== canonicalRoot ||
      identity.dev !== rootIdentity.dev ||
      identity.ino !== rootIdentity.ino
    )
      throw new SourceRepairError("ROOT_CHANGED", "Repair root identity changed.");
    let coordinatorPath = settings.lockPath;
    if (settings.allowedSymlinkRoots) {
      coordinatorPath = await resolveConfiguredDatabasePath(
        settings.lockPath,
        settings.allowedSymlinkRoots,
      );
      await assertDatabaseSourcesDisjoint(
        settings.root,
        [coordinatorPath],
        settings.allowedSymlinkRoots,
      );
      if (
        (await prepareConfiguredDatabasePath(settings.lockPath, settings.allowedSymlinkRoots)) !==
        coordinatorPath
      )
        throw new SourceRepairError("PATH", "Repair coordination routing changed.");
    } else await assertSafeCoordinatorPaths(settings.lockPath);
    await assertSafeCoordinatorPaths(coordinatorPath);
    const { SqliteProcessLock: ProcessLock } = await import("../sqlite/process-lock.ts");
    const coordinator = await ProcessLock.open({
      path: coordinatorPath,
      driver: settings.driver,
      timeoutMs: settings.lockTimeoutMs,
    });
    try {
      binding = ConfiguredDatabaseBinding.capture(
        settings.lockPath,
        coordinatorPath,
        settings.allowedSymlinkRoots,
      );
      return { files, coordinator, binding };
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
