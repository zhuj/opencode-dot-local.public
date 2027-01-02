import { basename, dirname, join } from "node:path";
import { parseArgs } from "node:util";
import { loadConfig, loadDefaultConfig } from "../../config.ts";
import { defineConfig, type FrameworkConfigInput } from "../../lib/config.ts";
import { FileStore } from "../../lib/filesystem.ts";
import { ObjectRegistry } from "../../lib/registry.ts";
import type { FrameworkConfig } from "../../lib/types.ts";
import { type OwnerBoundVaultAdmission, VAULT_ADMISSION } from "../../lib/vault/owner-admission.ts";
import { optionalStat } from "../../lib/vault/owner-binding.ts";
import { coreDefinitions } from "../../registry.ts";
import { DomainError } from "../contracts.js";
import {
  insideMergeRoot,
  nativeMergeOwnership,
  projectMergeOwnership,
} from "../object-merge/native-ownership.js";
import {
  frameworkConfig,
  newStorageConfig,
  parseStorageConfig,
  STORAGE_CONFIG_FILE,
  storagePath,
} from "./config.js";
import { managedState } from "./diagram-vault-publication.js";
import { projectPrimaryId } from "./model-admission.js";
import {
  assertUnmarkedDiagramRoute,
  openModelDirectory,
  probeDiagramVault,
} from "./mount-paths.js";
import {
  type DiagramRecoveryChange,
  type PendingDiagramRecovery,
  SourceFiles,
} from "./source-files.js";
import { ownsDiagramSource, ownsProjectModelSource } from "./source-ownership.js";
import {
  requireSameModelAdmission,
  stagedModelAdmission,
  stagedModelScopeMismatch,
  stagedModelTarget,
} from "./staged-model-admission.js";

/** Discover only the fixed project layout; authored runtime paths never choose a recovery owner. */
async function objectOwner(
  files: SourceFiles,
): Promise<{ owner: SourceFiles; primary?: SourceFiles }> {
  const modelParent = dirname(files.root);
  const state = dirname(modelParent);
  const contents = await files.read(STORAGE_CONFIG_FILE);
  const binding = contents && parseStorageConfig(contents, files.root, false).modeler.sourceScope;
  if (binding && binding.kind === "isolated") return { owner: files };
  if (basename(modelParent) !== "models" || basename(state) !== ".local") {
    if (!binding) return { owner: files };
    throw new DomainError(
      "SOURCE_SCOPE_MISMATCH",
      "Recover this shared model from its owning project storage.",
      [],
      409,
    );
  }
  if (!binding)
    return {
      owner: new SourceFiles(state, { existing: true, ownsSource: ownsProjectModelSource }),
    };
  const primaryPath = join(modelParent, binding.primaryModelId);
  const primary = new SourceFiles(primaryPath, { existing: true, ownsSource: ownsDiagramSource });
  const manifest = await primary.read(STORAGE_CONFIG_FILE);
  if (
    manifest === undefined ||
    parseStorageConfig(manifest, primaryPath, false).modeler.id !== binding.primaryModelId
  )
    throw new DomainError(
      "SOURCE_SCOPE_MISMATCH",
      "The shared model's project owner is unavailable or has a different identity.",
      [],
      409,
    );
  return {
    owner: new SourceFiles(state, { existing: true, ownsSource: ownsProjectModelSource }),
    primary,
  };
}

async function recoveryConfiguration(
  files: SourceFiles,
  trustLegacyRuntime: boolean,
  explicitConfig?: string,
): Promise<{
  config: FrameworkConfig;
  projectRoot?: string;
}> {
  const manifest = await files.read(STORAGE_CONFIG_FILE);
  const projectRoot =
    basename(files.root) === ".local" && manifest === undefined ? dirname(files.root) : undefined;
  const config = explicitConfig
    ? await loadConfig(storagePath(explicitConfig), { projectRoot: projectRoot ?? files.root })
    : projectRoot
      ? await loadDefaultConfig({ projectRoot })
      : defineConfig(
          frameworkConfig(
            manifest === undefined
              ? newStorageConfig(files.root)
              : parseStorageConfig(manifest, files.root, trustLegacyRuntime),
            files.root,
          ) as FrameworkConfigInput,
          files.root,
        );
  return { config, ...(projectRoot ? { projectRoot } : {}) };
}

/** Publication of registered Markdown takes the same native coordination lease as its writer. */
function nativeRecoveryLock(config: FrameworkConfig, ownsPresentation: (path: string) => boolean) {
  return async (paths: readonly string[], recover: () => Promise<void>): Promise<void> => {
    if (paths.every(ownsPresentation)) return recover();
    const admission = await probeDiagramVault(config);
    if (admission.kind === "owner-bound") {
      await admission.close();
      throw new DomainError(
        "VAULT_PUBLICATION_REFUSED",
        "Legacy recovery cannot use an owner-bound vault.",
        [],
        409,
      );
    }
    const store = new FileStore(new ObjectRegistry(coreDefinitions), config, {
      [VAULT_ADMISSION]: admission,
    });
    try {
      await store.initialize();
      await store.withProcessLock(recover);
    } finally {
      await store.close();
    }
  };
}

/** Admit only configured registry directories, independent from the fixed graph route. */
function jointOwner(
  files: SourceFiles,
  config: FrameworkConfig,
  admission?: OwnerBoundVaultAdmission,
): SourceFiles {
  const ownership = nativeMergeOwnership(ownsProjectModelSource);
  ownership.admit(files.root, config.root, coreDefinitions);
  return admission
    ? files.reopenForStagedRecovery({
        ownsSource: ownership.owns,
        ownerVault: config,
        ownerAdmission: admission,
      })
    : new SourceFiles(files.root, {
        existing: true,
        ownsSource: ownership.owns,
        withRecoveryLock: nativeRecoveryLock(config, ownsProjectModelSource),
      });
}

async function recoverStaged(
  selected: SourceFiles,
  originalOwner: SourceFiles,
  boundPrimary: SourceFiles | undefined,
  config: FrameworkConfig,
  admission: OwnerBoundVaultAdmission,
  publicDispatch: boolean,
) {
  const owner = jointOwner(originalOwner, config, admission);
  const state = basename(owner.root) === ".local" ? owner.root : undefined;
  if (!state && managedState(selected.root))
    throw stagedModelScopeMismatch(
      "A project model must retain its staged source binding. Pending journals were retained.",
    );
  let primary = boundPrimary;
  if (state) {
    const modelRoot = join(state, "models");
    if (await optionalStat(modelRoot)) {
      const models = await openModelDirectory(modelRoot);
      try {
        const id = await projectPrimaryId(models);
        if (id) {
          const fixedPrimary = join(modelRoot, id);
          if (primary && primary.root !== fixedPrimary)
            throw new DomainError(
              "SOURCE_SCOPE_MISMATCH",
              "The selected model does not identify the fixed project primary.",
              [],
              409,
            );
          primary ??= new SourceFiles(fixedPrimary, { existing: true });
          if (primary.root !== fixedPrimary)
            throw new DomainError(
              "SOURCE_SCOPE_MISMATCH",
              "The project primary path changed.",
              [],
              409,
            );
        }
      } finally {
        await models.close();
      }
    }
  }
  if (publicDispatch && !primary)
    throw stagedModelScopeMismatch("Public recovery requires an existing managed primary model.");
  if (state && selected.root !== owner.root && selected.root !== primary?.root) {
    const manifest = await selected.read(STORAGE_CONFIG_FILE);
    if (
      !boundPrimary ||
      !primary ||
      manifest === undefined ||
      stagedModelAdmission(manifest, selected.root).primaryModelId !== basename(primary.root)
    )
      throw stagedModelScopeMismatch(
        "Select the admitted primary model or a managed secondary bound to it before replay. Pending journals were retained.",
      );
  }
  const project = state
    ? new SourceFiles(dirname(state), {
        existing: true,
        ownerVault: config,
        ownerAdmission: admission,
      })
    : undefined;
  const outerPending = await project?.hasPendingTransaction();
  const needsJoint =
    project &&
    (outerPending ||
      (insideMergeRoot(project.root, config.root) &&
        (!insideMergeRoot(owner.root, config.root) ||
          (await optionalStat(join(project.root, ".transactions"))))));
  const model = (files: SourceFiles, ownsSource: (path: string) => boolean) =>
    files.reopenForStagedRecovery({ ownsSource, ownerVault: config, ownerAdmission: admission });
  const roots = [owner];
  if (primary && primary.root !== owner.root && primary.root !== selected.root)
    roots.push(model(primary, ownsDiagramSource));
  if (selected.root !== owner.root) roots.push(model(selected, ownsProjectModelSource));
  if (needsJoint && project && state) {
    const ownership = projectMergeOwnership(project.root, owner.root, config.root, coreDefinitions);
    roots.unshift(
      project.reopenForStagedRecovery({
        ownsSource: ownership.owns,
        ownerVault: config,
        ownerAdmission: admission,
        managedGraphState: state,
      }),
    );
  }
  if (
    !outerPending &&
    !(await Promise.all(roots.map((files) => files.hasPendingTransaction()))).some(Boolean)
  ) {
    if (!needsJoint) await project?.confirmRecoveryClean();
    for (const root of roots) await root.confirmRecoveryClean();
    return;
  }

  const held = new Map<string, PendingDiagramRecovery>();
  const modelRoot = state ? join(state, "models") : undefined;
  const acquire = async (index: number): Promise<void> => {
    const files = roots[index];
    if (files)
      return files.withRecoveryLease(async (scope) => {
        held.set(files.root, scope);
        await acquire(index + 1);
      });
    const pending = [];
    for (const [root, scope] of held) if (await scope.hasPending()) pending.push({ root, scope });
    if (pending.length > 1 || (!needsJoint && (await project?.hasPendingTransaction())))
      throw new DomainError(
        "SOURCE_RECOVERY_CONFLICT",
        "Multiple journal routes cannot be ordered safely. Pending transactions were retained.",
        [],
        409,
      );
    const modelId =
      selected.root !== owner.root ? basename(selected.root) : primary && basename(primary.root);
    const selectedJournal = pending[0];
    if (!selectedJournal) return;
    await selectedJournal.scope.replay(modelId, async (changes) => {
      if (!modelRoot) return async () => {};
      const owningModels = new Map<string, PendingDiagramRecovery>();
      const manifests = new Map<string, DiagramRecoveryChange>();
      for (const change of changes) {
        const target = join(selectedJournal.root, change.path);
        const root = stagedModelTarget(modelRoot, target);
        if (!root) continue;
        const model = held.get(root);
        if (!model)
          throw stagedModelScopeMismatch(
            `Recover this journal with --storage selecting its admitted owning model (models/${basename(root)}). The pending journal was retained.`,
          );
        owningModels.set(root, model);
        if (target === join(root, STORAGE_CONFIG_FILE)) manifests.set(root, change);
      }
      // A held child's authority also depends on its primary, even without a primary target.
      if (owningModels.size && primary) {
        const lease = held.get(primary.root);
        if (!lease) throw stagedModelScopeMismatch("The project's primary model lease is missing.");
        owningModels.set(primary.root, lease);
      }
      const checks: (() => Promise<void>)[] = [];
      for (const [root, lease] of owningModels) {
        await lease.verifyHeld();
        const files = root === primary?.root ? primary : selected;
        const change = manifests.get(root);
        const before = change ? change.before?.contents : await files.read(STORAGE_CONFIG_FILE);
        if (before === undefined || (change && !change.after))
          throw stagedModelScopeMismatch(
            "Staged replay cannot create or remove a model's admission.",
          );
        const expected = stagedModelAdmission(before, root);
        const primaryModelId =
          root === primary?.root ? undefined : primary && basename(primary.root);
        if (expected.primaryModelId !== primaryModelId)
          throw stagedModelScopeMismatch(
            "The manifest does not describe the held project admission.",
          );
        if (change?.after)
          requireSameModelAdmission(stagedModelAdmission(change.after.contents, root), expected);
        checks.push(async () => {
          await lease.verifyHeld();
          const current = await files.read(STORAGE_CONFIG_FILE);
          if (current === undefined)
            throw stagedModelScopeMismatch("The held model manifest is missing.");
          requireSameModelAdmission(stagedModelAdmission(current, root), expected);
        });
      }
      return async () => {
        for (const check of checks) await check();
      };
    });
  };
  await acquire(0);
}

const recoveredMessage =
  "No prepared diagram transaction remains. Reopen or rebuild the model index.\n";

/** Explicit recovery never mounts a model, reruns queries, or activates embeddings/watchers. */
export async function runDiagramRecovery(
  args: readonly string[],
  mode?: "owner-bound",
): Promise<void> {
  const { values } = parseArgs({
    args: [...args],
    options: {
      storage: { type: "string" },
      config: { type: "string" },
      "trust-legacy-runtime": { type: "boolean" },
    },
  });
  if (!values.storage)
    throw new Error(
      "Usage: diagram-recover --storage <existing model directory> [--config <matching framework JSON configuration>]",
    );
  const selected = new SourceFiles(storagePath(values.storage), {
    existing: true,
    ownsSource: ownsProjectModelSource,
  });
  const { owner: originalOwner, primary } = await objectOwner(selected);
  const { config, projectRoot } = await recoveryConfiguration(
    originalOwner,
    values["trust-legacy-runtime"] === true,
    values.config,
  );
  const admission = await probeDiagramVault(config, mode === "owner-bound" ? true : undefined);
  try {
    if (admission.kind === "owner-bound") {
      if (
        values["trust-legacy-runtime"] ||
        (!projectRoot && (mode !== "owner-bound" || !values.config)) ||
        (mode === undefined &&
          projectRoot !== undefined &&
          (!insideMergeRoot(projectRoot, config.root) ||
            (await optionalStat(join(projectRoot, ".local", ".local.yaml"))))) ||
        admission.physicalRoot !== config.root
      )
        throw new DomainError(
          "VAULT_PUBLICATION_REFUSED",
          "Owner-bound recovery requires its canonical admitted project and cannot use legacy runtime settings.",
          [],
          409,
        );
      await recoverStaged(selected, originalOwner, primary, config, admission, mode === undefined);
      process.stdout.write(recoveredMessage);
      return;
    }
  } finally {
    await admission.close();
  }
  await assertUnmarkedDiagramRoute(selected.root);
  if (originalOwner.root !== selected.root) await assertUnmarkedDiagramRoute(originalOwner.root);
  const owner = jointOwner(originalOwner, config);
  const files = selected;
  const recover = async () => {
    if (await files.hasPendingTransaction()) await files.withLock(async () => {});
  };
  const recoverOwner = async () => {
    if (owner.root === files.root) {
      if (await owner.hasPendingTransaction()) await owner.withLock(async () => {});
    } else if ((await owner.hasPendingTransaction()) || (await files.hasPendingTransaction()))
      await owner.withLock(recover);
  };
  const project = projectRoot ? new SourceFiles(projectRoot, { existing: true }) : undefined;
  const projectPending = project ? await project.hasPendingTransaction() : false;
  if (
    project &&
    (projectPending ||
      (insideMergeRoot(project.root, config.root) && !insideMergeRoot(owner.root, config.root)))
  ) {
    const ownership = projectMergeOwnership(project.root, owner.root, config.root, coreDefinitions);
    const ownsPresentation = (path: string) =>
      path.startsWith(".local/") && ownsProjectModelSource(path.slice(".local/".length));
    const joint = new SourceFiles(project.root, {
      existing: true,
      ownsSource: ownership.owns,
      withRecoveryLock: nativeRecoveryLock(config, ownsPresentation),
    });
    if (
      projectPending ||
      (await owner.hasPendingTransaction()) ||
      (await files.hasPendingTransaction())
    ) {
      try {
        await joint.withLock(recoverOwner);
      } catch (error) {
        if (error instanceof DomainError && error.code === "SOURCE_RECOVERY_CORRUPT")
          throw new DomainError(
            error.code,
            "The project journal could not be admitted under this configuration and was retained. If the original writer used a custom native root or lock path, retry with its matching --config JSON file.",
            error.details,
            error.status,
          );
        throw error;
      }
    }
  } else await recoverOwner();
  process.stdout.write(recoveredMessage);
}
