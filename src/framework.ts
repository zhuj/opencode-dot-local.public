import path from "node:path";
import { APPLICATION_CONFIG_SECTIONS } from "./config.ts";
import { defaultConfig, defineConfig } from "./lib/config.ts";
import { FrameworkError } from "./lib/errors.ts";
import {
  createFramework as createLibraryFramework,
  type CreateFrameworkOptions as LibraryFrameworkOptions,
  type ObjectFramework,
} from "./lib/framework.ts";
import type { ObjectRegistry } from "./lib/registry.ts";
import type { ObjectDefinition } from "./lib/types.ts";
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
  if (!registry && !definitions)
    await ensureSubsystemLayout(
      projectRoot,
      defineConfig(config, projectRoot, { passthroughSections }),
    );
  const framework = await (registry
    ? createLibraryFramework({ ...shared, config, passthroughSections, registry })
    : createLibraryFramework({
        ...shared,
        config,
        passthroughSections,
        definitions: definitions ?? coreDefinitions,
      }));
  registerWorkflowHostContext(framework, {
    config: framework.config,
    projectRoot,
    reconciliation: options.reconciliation ?? "maintenance",
  });
  return withWorkflowGuards(framework);
}
