import { lstat } from "node:fs/promises";
import path from "node:path";
import type { DotLocalRepositoryOptions } from "#diagram/dot-local/repository.js";
import type { ModelService } from "#diagram/service.js";
import { FrameworkError } from "../lib/errors.ts";
import type { FrameworkConfig, ObjectFacade } from "../lib/types.ts";
import { ConfinedDirectory } from "../lib/vault/confined-directory.ts";
import { ConfinedFilesystem } from "../lib/vault/confined-filesystem.ts";
import { resolveAllowedPath } from "../lib/vault/index.ts";
import { storageFilesystemOptions, storageSymlinkRoots } from "../storage-paths.ts";
import { ensureSubsystemLayout } from "../subsystems/layout.ts";

interface DiagramHostOptions {
  readonly projectRoot: string;
  readonly config: FrameworkConfig;
  readonly facade?: ObjectFacade;
}

/** Legacy writers use a different manifest, journal, cache and lock. Never adopt them. */
export async function assertNoLegacyDiagramMount(projectRoot: string): Promise<void> {
  const legacy = await resolveAllowedPath(
    path.join(projectRoot, ".local", ".local.yaml"),
    storageSymlinkRoots(projectRoot),
    { allowMissing: true },
  );
  try {
    await lstat(legacy);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
    throw error;
  }
  throw new FrameworkError(
    "CONFIG",
    "This project already has a legacy GLSP mount. Open it explicitly with --storage after stopping any legacy writer.",
  );
}

/** The project owns the primary diagram; additional models stay under its diagrams directory. */
export async function prepareDiagramHost(options: DiagramHostOptions) {
  const { projectRoot, config } = options;
  await assertNoLegacyDiagramMount(projectRoot);
  await ensureSubsystemLayout(projectRoot, config);
  const local = new ConfinedFilesystem(projectRoot, {
    ...storageFilesystemOptions(projectRoot),
    createRoot: false,
  });
  try {
    const statePath = await local.ensureDirectory(".local");
    const state = await ConfinedDirectory.openAbsolute(
      statePath,
      local.confinement === "descriptor",
    );
    try {
      const diagram = await state.open(".diagram", true);
      try {
        return {
          storagePaths: [diagram.absolute],
          storageParent: path.join(diagram.absolute, ".models"),
          objectRoot: statePath,
          primarySource: { ...options, config },
        } satisfies DotLocalRepositoryOptions & { storagePaths: string[] };
      } finally {
        await diagram.close();
      }
    } finally {
      await state.close();
    }
  } finally {
    await local.close();
  }
}

/** MCP discovers tools without opening a model, watcher, or Studio database. */
export function lazyDiagramService(options: DiagramHostOptions) {
  let service: Promise<ModelService> | undefined;
  let closing: Promise<void> | undefined;
  const dispose = async (runtime: ModelService): Promise<void> => {
    try {
      await runtime.close();
    } finally {
      await runtime.repository.close?.();
    }
  };
  const open = async (): Promise<ModelService> => {
    const host = await prepareDiagramHost(options);
    const [{ DotLocalRepository }, { ModelService }] = await Promise.all([
      import("#diagram/dot-local/repository.js"),
      import("#diagram/service.js"),
    ]);
    const repository = new DotLocalRepository(host.storagePaths, undefined, host);
    const runtime = new ModelService(repository, repository.registry);
    try {
      await runtime.startWatching();
      return runtime;
    } catch (error) {
      try {
        await dispose(runtime);
      } catch (closeError) {
        throw new AggregateError([error, closeError], "Diagram startup and cleanup failed.");
      }
      throw error;
    }
  };
  return {
    get(): Promise<ModelService> {
      if (closing)
        return Promise.reject(new FrameworkError("CLOSED", "The diagram runtime is closed."));
      if (!service) {
        const opening = open();
        service = opening;
        void opening.catch(() => {
          if (service === opening) service = undefined;
        });
      }
      return service;
    },
    close(): Promise<void> {
      closing ??= (async () => {
        const existing = await service?.catch(() => undefined);
        if (existing) await dispose(existing);
      })();
      return closing;
    },
  };
}
