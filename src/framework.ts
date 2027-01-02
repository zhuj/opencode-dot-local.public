import path from "node:path";
import { hasV2Sources } from "./app/legacy-storage-layout.ts";
import { APPLICATION_CONFIG_SECTIONS } from "./config.ts";
import { defaultConfig, defineConfig } from "./lib/config.ts";
import { FrameworkError } from "./lib/errors.ts";
import {
  createFrameworkWithAdmission,
  type CreateFrameworkOptions as LibraryFrameworkOptions,
  type ObjectFramework,
} from "./lib/framework.ts";
import type { ObjectRegistry } from "./lib/registry.ts";
import {
  ownerCoordinatorOptions,
  validateLegacyStorageRoutes,
} from "./lib/storage-initialization.ts";
import type { ObjectDefinition } from "./lib/types.ts";
import { bootstrapLegacyVault, probeVaultAdmission } from "./lib/vault/owner-admission.ts";
import { coreDefinitions } from "./registry.ts";
import { isProjectPath, storageSymlinkRoots } from "./storage-paths.ts";
import { ensureSubsystemLayout } from "./subsystems/layout.ts";
import { withWorkflowGuards } from "./subsystems/workflows/mutations.ts";
import { registerWorkflowHostContext } from "./subsystems/workflows/workflow-profiles.ts";

export { type FrameworkEvent, ObjectFramework } from "./lib/framework.ts";

export type CreateFrameworkOptions = Omit<LibraryFrameworkOptions, "registry" | "definitions"> & {
  readonly registry?: ObjectRegistry;
  readonly definitions?: readonly ObjectDefinition[];
};

export async function createFramework(
  options: CreateFrameworkOptions = {},
): Promise<ObjectFramework> {
  const { registry, definitions, ...shared } = options;
  if (registry && definitions)
    throw new FrameworkError("CONFIG", "Pass registry or definitions, not both.");
  const passthroughSections = [
    ...new Set([...APPLICATION_CONFIG_SECTIONS, ...(shared.passthroughSections ?? [])]),
  ];
  const projectRoot = path.resolve(shared.baseDirectory ?? process.cwd());
  const projectStorage = isProjectPath(projectRoot, shared.config?.root ?? defaultConfig.root);
  const config = projectStorage
    ? {
        ...shared.config,
        sync: {
          ...shared.config?.sync,
          allowedSymlinkRoots: storageSymlinkRoots(projectRoot),
          confineSourceDirectories: true,
        },
      }
    : (shared.config ?? {});
  const resolved = defineConfig(config, projectRoot, { passthroughSections });
  const observed = await probeVaultAdmission({
    ...ownerCoordinatorOptions(resolved),
    confinement: resolved.sync.confinement,
  });
  let selected = observed;
  let transferred = false;
  let framework: ObjectFramework;
  try {
    if (selected.kind !== "owner-bound" && !registry && !definitions) {
      await validateLegacyStorageRoutes(resolved, selected);
      if (
        selected.kind === "missing" &&
        resolved.root === path.resolve(projectRoot, defaultConfig.root)
      ) {
        if (await hasV2Sources(projectRoot))
          throw new FrameworkError(
            "CONFIG",
            "Existing storage requires an offline migration. Stop project writers and run dot-local doctor migrate.",
          );
        selected = await bootstrapLegacyVault(selected);
        await observed.close();
      }
      await ensureSubsystemLayout(projectRoot, resolved);
    }
    const libraryOptions: LibraryFrameworkOptions = registry
      ? { ...shared, config: resolved, passthroughSections, registry }
      : {
          ...shared,
          config: resolved,
          passthroughSections,
          definitions: definitions ?? coreDefinitions,
        };
    framework = await createFrameworkWithAdmission(libraryOptions, selected);
    transferred = selected.kind !== "owner-bound";
  } finally {
    if (!transferred) await selected.close();
    if (selected !== observed) await observed.close();
  }
  registerWorkflowHostContext(framework, {
    ...(selected.kind === "owner-bound" ? { bindingRequired: true } : {}),
    config: framework.config,
    projectRoot,
    reconciliation: options.reconciliation ?? "maintenance",
  });
  return withWorkflowGuards(framework);
}
