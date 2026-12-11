import { basename, dirname, join } from "node:path";
import { parseArgs } from "node:util";
import { loadConfig, loadDefaultConfig } from "../../config.ts";
import { defineConfig, type FrameworkConfigInput } from "../../lib/config.ts";
import { FileStore } from "../../lib/filesystem.ts";
import { ObjectRegistry } from "../../lib/registry.ts";
import type { FrameworkConfig } from "../../lib/types.ts";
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
import { SourceFiles } from "./source-files.js";
import { ownsDiagramSource, ownsProjectModelSource } from "./source-ownership.js";

/** Discover only the fixed project layout; authored runtime paths never choose a recovery owner. */
async function objectOwner(files: SourceFiles): Promise<SourceFiles> {
  if (basename(files.root) === ".diagram")
    return new SourceFiles(dirname(files.root), {
      existing: true,
      ownsSource: ownsProjectModelSource,
    });
  const contents = await files.read(STORAGE_CONFIG_FILE);
  if (contents === undefined) return files;
  const binding = parseStorageConfig(contents, files.root, false).modeler.sourceScope;
  if (binding?.kind !== "project") return files;
  const modelParent = dirname(dirname(files.root));
  const primaryPath = dirname(modelParent);
  if (
    basename(files.root) !== ".local" ||
    basename(modelParent) !== ".models" ||
    basename(primaryPath) !== ".diagram"
  )
    throw new DomainError(
      "SOURCE_SCOPE_MISMATCH",
      "Recover this shared model from its owning project storage.",
      [],
      409,
    );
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
  return new SourceFiles(dirname(primaryPath), {
    existing: true,
    ownsSource: ownsProjectModelSource,
  });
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
  const primary =
    basename(files.root) === ".local" ? await files.read(".diagram/.local.yaml") : undefined;
  if (primary !== undefined) parseStorageConfig(primary, join(files.root, ".diagram"), false);
  const projectRoot = primary === undefined ? undefined : dirname(files.root);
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
    const store = new FileStore(new ObjectRegistry(coreDefinitions), config);
    try {
      await store.initialize();
      await store.withProcessLock(recover);
    } finally {
      await store.close();
    }
  };
}

/** Admit only configured registry directories; pure diagram journals never initialize native storage. */
function jointOwner(files: SourceFiles, config: FrameworkConfig): SourceFiles {
  const ownership = nativeMergeOwnership(ownsProjectModelSource);
  ownership.admit(files.root, config.root, coreDefinitions);
  return new SourceFiles(files.root, {
    existing: true,
    ownsSource: ownership.owns,
    withRecoveryLock: nativeRecoveryLock(config, ownsProjectModelSource),
  });
}

/** Explicit recovery never mounts a model, reruns queries, or activates embeddings/watchers. */
export async function runDiagramRecovery(args: readonly string[]): Promise<void> {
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
  const files = new SourceFiles(storagePath(values.storage), {
    existing: true,
    ownsSource: ownsProjectModelSource,
  });
  const originalOwner = await objectOwner(files);
  const { config, projectRoot } = await recoveryConfiguration(
    originalOwner,
    values["trust-legacy-runtime"] === true,
    values.config,
  );
  const owner = jointOwner(originalOwner, config);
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
  process.stdout.write(
    "No prepared diagram transaction remains. Reopen or rebuild the model index.\n",
  );
}
