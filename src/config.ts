import path from "node:path";
import {
  LOCAL_CONFIG_RELATIVE_PATH,
  type LoadConfigOptions,
  loadConfig as loadLibraryConfig,
  loadDefaultConfig as loadLibraryDefaultConfig,
} from "./lib/config.ts";
import { FrameworkError } from "./lib/errors.ts";
import type { FrameworkConfig } from "./lib/types.ts";
import { resolveAllowedPath } from "./lib/vault/index.ts";
import { isProjectPath, storageSymlinkRoots } from "./storage-paths.ts";

/** Application-owned sections stay outside the reusable library's config schema. */
export const APPLICATION_CONFIG_SECTIONS = [
  "progressFiles",
  "memoryFiles",
  "memoryReranker",
  "searchReranker",
  "garbageCollection",
  "migration",
] as const;

function applicationOptions(options: LoadConfigOptions = {}): LoadConfigOptions {
  return {
    ...options,
    passthroughSections: [
      ...new Set([...APPLICATION_CONFIG_SECTIONS, ...(options.passthroughSections ?? [])]),
    ],
  };
}

async function loadApplicationConfig(
  load: (options: LoadConfigOptions) => Promise<FrameworkConfig>,
  options: LoadConfigOptions = {},
): Promise<FrameworkConfig> {
  const projectRoot = path.resolve(options.projectRoot ?? process.cwd());
  const allowedSymlinkRoots = storageSymlinkRoots(projectRoot);
  const logicalConfig =
    options.localConfigFile === null
      ? undefined
      : path.resolve(options.localConfigFile ?? path.join(projectRoot, LOCAL_CONFIG_RELATIVE_PATH));
  const localConfigFile =
    logicalConfig === undefined
      ? null
      : await resolveAllowedPath(logicalConfig, allowedSymlinkRoots, { allowMissing: true });
  const config = await load(applicationOptions({ ...options, projectRoot, localConfigFile }));
  if (
    logicalConfig !== undefined &&
    (await resolveAllowedPath(logicalConfig, allowedSymlinkRoots, { allowMissing: true })) !==
      localConfigFile
  )
    throw new FrameworkError("PATH", "Local configuration routing changed while it was read.");
  // Explicit external vault configurations retain the generic host's existing policy.
  // The application supplies the fixed project/home boundary for project storage.
  return isProjectPath(projectRoot, config.root)
    ? { ...config, sync: { ...config.sync, allowedSymlinkRoots, confineSourceDirectories: true } }
    : config;
}

export function loadConfig(filename: string, options?: LoadConfigOptions) {
  return loadApplicationConfig((selected) => loadLibraryConfig(filename, selected), options);
}

export async function loadDefaultConfig(options?: LoadConfigOptions): Promise<FrameworkConfig> {
  const config = await loadApplicationConfig(loadLibraryDefaultConfig, options);
  const withProgressDefaults = { progressFiles: { enabled: true }, ...config };
  return withProgressDefaults;
}
