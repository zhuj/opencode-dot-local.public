import { AsyncLocalStorage } from "node:async_hooks";
import path from "node:path";
import { ConfinedDirectory, pathComponents } from "../vault/confined-directory.ts";
import { ConfinedFilesystem } from "../vault/confined-filesystem.ts";
import type { OwnedStage } from "../vault/owned-stage.ts";
import type { OwnerBoundVaultAdmission } from "../vault/owner-admission.ts";
import { VAULT_OWNER_FILENAME } from "../vault/owner-binding.ts";
import { OWNER_BOUND_STORAGE, type VaultMutationScope } from "../vault/owner-storage.ts";
import { SourceRepairError } from "./apply.ts";
import type { SourceRepairSettings } from "./plan.ts";
import type { HeldRepairAction, RepairRootIdentity, RepairWriter } from "./writer.ts";

function within(root: string, filename: string): boolean {
  const relative = path.relative(root, filename);
  return relative !== ".." && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
}

function unconfirmed(): SourceRepairError {
  return new SourceRepairError(
    "PUBLISH_UNCONFIRMED",
    "Repair may already have published source or backup bytes. Inspect the current bytes before retrying.",
  );
}

export async function openOwnerRepairWriter(
  settings: SourceRepairSettings,
  canonicalRoot: string,
  rootIdentity: RepairRootIdentity,
  admission?: OwnerBoundVaultAdmission,
): Promise<RepairWriter> {
  const { VaultCoordinator, verifyVaultPublication, withVaultRepairBackups } = await import(
    "../vault/owner-coordinator.ts"
  );
  const context = new AsyncLocalStorage<VaultMutationScope>();
  const files = new ConfinedFilesystem(settings.root, {
    createRoot: false,
    maxFileBytes: settings.maxBytes,
    confinement: settings.confinement,
    ...(settings.allowedSymlinkRoots ? { allowedSymlinkRoots: settings.allowedSymlinkRoots } : {}),
    [OWNER_BOUND_STORAGE]: () => {
      const scope = context.getStore();
      if (!scope)
        throw new SourceRepairError(
          "COORDINATION_UNSAFE",
          "Repair publication requires its owner lease.",
        );
      return scope;
    },
  });
  let coordinator: Awaited<ReturnType<typeof VaultCoordinator.open>>;
  try {
    await files.initialize();
    coordinator = await VaultCoordinator.open(
      {
        vaultPath: settings.root,
        driver: settings.driver,
        timeoutMs: settings.lockTimeoutMs,
        ...(settings.allowedSymlinkRoots
          ? { allowedSymlinkRoots: settings.allowedSymlinkRoots }
          : {}),
        ...(settings.lockPath === undefined ? {} : { assertedCoordinatorPath: settings.lockPath }),
      },
      {
        cachePath: ":memory:", // Byte repair never admits or opens the application cache.
        withSourceRoot: (verify) =>
          files[OWNER_BOUND_STORAGE](async (root) => {
            const { dev, ino } = await root.handle.stat({ bigint: true });
            if (
              root.absolute !== canonicalRoot ||
              dev !== rootIdentity.dev ||
              ino !== rootIdentity.ino
            )
              throw new SourceRepairError("ROOT_CHANGED", "Repair root identity changed.");
            await verify(root);
          }),
      },
      admission,
    );
  } catch (error) {
    await files.close().catch(() => undefined);
    throw error;
  }
  return {
    files,
    async run(work, signal) {
      let published = false;
      try {
        return await coordinator.run(async (lease) => {
          const stages = new Set<OwnedStage>();
          let active = true;
          const checkActive = () => {
            if (!active || context.getStore() !== scope)
              throw new SourceRepairError(
                "COORDINATION_UNSAFE",
                "Repair publication requires its owner lease.",
              );
            signal.throwIfAborted();
          };
          const scope: VaultMutationScope = {
            async verify(target) {
              checkActive();
              await verifyVaultPublication(lease, target);
              checkActive();
            },
            async run(operation) {
              checkActive();
              return await operation();
            },
            retainStage(stage) {
              stages.add(stage);
            },
            notePublication() {
              published = true;
            },
          };
          let actionStarted = false;
          const held: HeldRepairAction = {
            scope,
            async withBackups(actionId, use) {
              checkActive();
              if (actionStarted)
                throw new SourceRepairError(
                  "COORDINATION_UNSAFE",
                  "A repair lease can open only one backup action.",
                );
              actionStarted = true;
              return withVaultRepairBackups(
                lease,
                settings.recoveryRoot,
                actionId,
                settings.maxBytes,
                scope.notePublication,
                use,
              );
            },
          };
          const closeStages = async () => {
            active = false;
            const settled = await Promise.allSettled([...stages].map((stage) => stage.cleanup()));
            if (settled.some((item) => item.status === "rejected"))
              throw new SourceRepairError(
                "CLOSE_FAILED",
                "Repair staging cleanup could not be confirmed.",
              );
          };
          try {
            const result = await context.run(scope, () => work(held));
            await closeStages();
            return result;
          } catch (error) {
            await closeStages().catch(() => undefined);
            throw error;
          }
        }, signal);
      } catch (error) {
        if (published) throw unconfirmed();
        if (signal.aborted) throw new SourceRepairError("ABORTED", "Repair operation was aborted.");
        throw error;
      }
    },
    async close() {
      try {
        await coordinator.close();
      } finally {
        await files.close();
      }
    },
  };
}

/** Prevent planning from returning authority bytes through either a name or a permitted link. */
export async function verifyPlanningSource(
  files: ConfinedFilesystem,
  relative: string,
): Promise<void> {
  const parts = pathComponents(relative);
  await files[OWNER_BOUND_STORAGE](async (root) => {
    const logical = path.join(root.logicalPath, ...parts);
    const physical = root.policy ? await root.policy.resolve(logical) : logical;
    if (
      path.basename(logical) === VAULT_OWNER_FILENAME ||
      path.basename(physical) === VAULT_OWNER_FILENAME
    )
      throw new SourceRepairError("INVALID_PLAN", "Repair plan targets a reserved path.");
  });
}

/** Verify both identity and ownership for source preimages and historical backup reads. */
export async function readHeldRepairBytes(
  files: ConfinedFilesystem,
  scope: VaultMutationScope,
  relative: string,
  signal?: AbortSignal,
): Promise<Uint8Array> {
  const parts = pathComponents(relative);
  let result: Uint8Array | undefined;
  await files[OWNER_BOUND_STORAGE](async (root) => {
    const logicalPath = path.join(root.logicalPath, ...parts);
    const physical = root.policy
      ? await root.policy.resolve(logicalPath)
      : path.join(root.absolute, ...parts);
    if (!within(root.absolute, physical))
      throw new SourceRepairError(
        "VAULT_PUBLICATION_REFUSED",
        "Repair source is outside the owning vault.",
      );
    const parent = await ConfinedDirectory.openAbsolute(path.dirname(physical), root.descriptors);
    try {
      const target = { parent, name: path.basename(physical), logicalPath };
      await scope.verify(target);
      result = await files.readBytes(relative, signal);
      await scope.verify(target);
    } catch (error) {
      await parent.close().catch(() => undefined);
      throw error;
    }
    await parent.close();
  });
  if (!result) throw new SourceRepairError("SOURCE_IO", "Repair source bytes are unavailable.");
  return result;
}
