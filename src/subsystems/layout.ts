import { statfs } from "node:fs/promises";
import path from "node:path";
import { hasV2Sources } from "../app/legacy-storage-layout.ts";
import { defaultConfig } from "../lib/config.ts";
import { FrameworkError } from "../lib/errors.ts";
import type { FrameworkConfig } from "../lib/types.ts";
import { AllowedPathPolicy } from "../lib/vault/allowed-path.ts";
import { ConfinedDirectory } from "../lib/vault/confined-directory.ts";
import { coreDefinitions } from "../registry.ts";
import { storageSymlinkRoots } from "../storage-paths.ts";
import { domainSourceDirectories, relationAnnotationDirectory } from "./domain-objects/storage.ts";
import { authorizeStorageRoot, confinedMkdir } from "./file-storage.ts";
import { readMemoryFilesConfig } from "./memory/files/config.ts";
import { readProgressFilesConfig } from "./progress/files/config.ts";

const legacyDirectories = [".structree", ".diagram"] as const;

/** Project collections are real directories. Never populate a second vault beside v2 data. */
async function initialize(state: ConfinedDirectory, projectRoot: string): Promise<void> {
  if (await hasV2Sources(projectRoot))
    throw new FrameworkError(
      "CONFIG",
      "Existing storage requires an offline migration. Stop all project writers and run dot-local doctor migrate.",
    );
  const objects = await state.open("objects", true);
  try {
    for (const { directory } of coreDefinitions)
      await (await objects.open(directory, true)).close();
    const graph = await objects.open("graph", true);
    try {
      const directories = domainSourceDirectories.map(([directory]) => directory);
      for (const directory of [...directories, relationAnnotationDirectory]) {
        const [, , owner, collection] = directory.split("/");
        if (!owner || !collection) throw new Error("Invalid graph source directory");
        const domain = await graph.open(owner, true);
        try {
          await (await domain.open(collection, true)).close();
        } finally {
          await domain.close();
        }
      }
    } finally {
      await graph.close();
    }
  } finally {
    await objects.close();
  }
}

export async function ensureSubsystemLayout(
  projectRoot: string,
  config: FrameworkConfig,
): Promise<void> {
  const root = path.resolve(projectRoot, config.root);
  const stateRoot = path.resolve(projectRoot, ".local");
  if (legacyDirectories.some((name) => root === path.join(stateRoot, name)))
    throw new FrameworkError(
      "CONFIG",
      "The configured root points to a retired subsystem. An offline migration requires doctor migrate; update any explicit legacy root after upgrading.",
    );
  if (root !== path.resolve(projectRoot, defaultConfig.root)) return;
  const policy = await AllowedPathPolicy.create(storageSymlinkRoots(projectRoot));
  const descriptors =
    process.platform === "linux" &&
    (await statfs("/proc/self/fd").catch(() => undefined))?.type === 0x9fa0;
  const project = await ConfinedDirectory.openAbsolute(
    await policy.resolve(projectRoot),
    descriptors,
    policy,
    projectRoot,
  );
  try {
    const local = await project.open(".local", true);
    try {
      const state = await ConfinedDirectory.openAbsolute(
        local.absolute,
        descriptors,
        policy,
        local.logicalPath,
        () => local.verify(),
        false,
      );
      try {
        await initialize(state, projectRoot);
        // Prepare enabled source roots only. Indexes and records have separate owners.
        for (const adapter of [
          readMemoryFilesConfig(config, projectRoot),
          readProgressFilesConfig(config, projectRoot),
        ]) {
          if (!adapter.enabled || (await authorizeStorageRoot(adapter.root, projectRoot)).present)
            continue;
          const parts = path.relative(projectRoot, adapter.root).split(path.sep);
          await confinedMkdir(projectRoot, parts, projectRoot);
        }
        await state.verify();
      } finally {
        await state.close();
      }
    } finally {
      await local.close();
    }
  } finally {
    await project.close();
  }
}
