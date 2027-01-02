import { lstat, realpath } from "node:fs/promises";
import path from "node:path";
import { McpServer } from "@modelcontextprotocol/server";
import type { DotLocalRepositoryOptions } from "#diagram/dot-local/repository.js";
import type { ModelService } from "#diagram/service.js";
import {
  assertUnmarkedDiagramRoute,
  probeDiagramVault,
} from "../diagrams/dot-local/mount-paths.ts";
import { FrameworkError } from "../lib/errors.ts";
import { snapshotConfig } from "../lib/source-access/types.ts";
import { validateLegacyStorageRoutes } from "../lib/storage-initialization.ts";
import type { FrameworkConfig, ObjectFacade } from "../lib/types.ts";
import { ConfinedFilesystem } from "../lib/vault/confined-filesystem.ts";
import { resolveAllowedPath } from "../lib/vault/index.ts";
import { optionalStat } from "../lib/vault/owner-binding.ts";
import { OWNER_BOUND_STORAGE } from "../lib/vault/owner-storage.ts";
import { storageFilesystemOptions, storageSymlinkRoots } from "../storage-paths.ts";
import { ensureSubsystemLayout } from "../subsystems/layout.ts";
import { getWorkflowProfile } from "../subsystems/workflows/workflow-profiles.ts";
import {
  assertOwnerBoundDiagramSource,
  preflightOwnerBoundDiagramSource,
} from "./diagram-source.ts";
import { configuredSearchReranker } from "./search-ranking.ts";

interface DiagramHostOptions {
  readonly projectRoot: string;
  readonly config: FrameworkConfig;
  readonly facade?: ObjectFacade;
  readonly [OWNER_BOUND_STORAGE]?: true;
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

/** Staged starts reuse an existing primary; repository preflight owns model effects. */
async function existingProjectModel(statePath: string) {
  const [{ projectPrimaryId }, { openModelDirectory }] = await Promise.all([
    import("#diagram/dot-local/model-admission.js"),
    import("#diagram/dot-local/mount-paths.js"),
  ]);
  try {
    const state = await openModelDirectory(statePath);
    try {
      const models = await state.open("models");
      try {
        const id = await projectPrimaryId(models);
        if (!id)
          throw new FrameworkError(
            "CAPABILITY_UNAVAILABLE",
            "Staged diagram reuse requires a prepared primary model.",
          );
        const model = await models.open(id);
        try {
          return {
            storagePaths: [model.absolute],
            storageParent: models.absolute,
            objectRoot: statePath,
          };
        } finally {
          await model.close();
        }
      } finally {
        await models.close();
      }
    } finally {
      await state.close();
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT")
      throw new FrameworkError(
        "CAPABILITY_UNAVAILABLE",
        "Staged diagram reuse requires a prepared primary model.",
      );
    throw error;
  }
}

/** Public startup remains closed until all reachable editor services share this owner. */
export async function assertLegacyDiagramConfiguration(config: FrameworkConfig): Promise<void> {
  const admission = await probeDiagramVault(config);
  try {
    if (admission.kind === "owner-bound")
      throw new FrameworkError(
        "VAULT_PUBLICATION_REFUSED",
        "The editor cannot open an owner-bound vault through legacy startup.",
      );
    await validateLegacyStorageRoutes(config, admission);
  } finally {
    await admission.close();
  }
}

/** All project models are siblings. Only the primary has no source binding. */
export async function prepareDiagramHost(options: DiagramHostOptions) {
  const ownerBound = options[OWNER_BOUND_STORAGE] === true;
  if (ownerBound) {
    options = Object.freeze({ ...options, config: snapshotConfig(options.config) });
    if (!options.facade)
      throw new FrameworkError(
        "VAULT_WRITER_UNVERIFIABLE",
        "Staged diagram host reuse requires a supplied native writer.",
      );
    await preflightOwnerBoundDiagramSource(options);
    const physicalRoot = await realpath(options.config.root).catch(() => undefined);
    if (physicalRoot !== options.config.root)
      throw new FrameworkError(
        "VAULT_PUBLICATION_REFUSED",
        "The diagram journal requires a canonical native vault route.",
      );
  }
  const { projectRoot, config } = options;
  const searchReranker =
    options.facade && getWorkflowProfile(options.facade) === "strict-read-only"
      ? undefined
      : configuredSearchReranker(config);
  await assertNoLegacyDiagramMount(projectRoot);
  if (!ownerBound) {
    await assertLegacyDiagramConfiguration(config);
    await assertUnmarkedDiagramRoute(
      path.join(projectRoot, ".local"),
      storageSymlinkRoots(projectRoot),
    );
    await ensureSubsystemLayout(projectRoot, config);
  }
  const local = new ConfinedFilesystem(projectRoot, {
    ...storageFilesystemOptions(projectRoot),
    createRoot: false,
    ...(ownerBound ? { readOnly: true } : {}),
  });
  try {
    const statePath = await local.ensureDirectory(".local", !ownerBound);
    if (ownerBound) {
      assertOwnerBoundDiagramSource(options);
      const prepared = await existingProjectModel(statePath);
      Object.freeze(prepared.storagePaths);
      assertOwnerBoundDiagramSource(options);
      return Object.freeze({
        ...prepared,
        primarySource: options,
        ...(searchReranker === undefined ? {} : { searchReranker }),
      } satisfies DotLocalRepositoryOptions & { storagePaths: string[] });
    }
    const { prepareProjectModel } = await import("#diagram/dot-local/model-admission.js");
    return {
      ...(await prepareProjectModel(statePath)),
      primarySource: { ...options, config },
      ...(searchReranker === undefined ? {} : { searchReranker }),
    } satisfies DotLocalRepositoryOptions & { storagePaths: string[] };
  } finally {
    await local.close();
  }
}

/** MCP discovers tools without opening a model, watcher, or Studio database. */
export function lazyDiagramService(options: DiagramHostOptions) {
  return lazyDiagramRuntime(() => prepareDiagramHost(options), true);
}

function lazyDiagramRuntime(
  prepare: () => Promise<Awaited<ReturnType<typeof prepareDiagramHost>>>,
  watch: boolean,
) {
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
    const host = await prepare();
    const [{ DotLocalRepository }, { ModelService }] = await Promise.all([
      import("#diagram/dot-local/repository.js"),
      import("#diagram/service.js"),
    ]);
    const repository = new DotLocalRepository(host.storagePaths, undefined, host);
    const runtime = new ModelService(repository, repository.registry);
    try {
      if (watch) await runtime.startWatching();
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

/** Internal editor composition for a pre-enrolled primary. Does not open a server or register app tools. */
export async function prepareOwnerBoundEditorHost(options: {
  readonly projectRoot: string;
  readonly config: FrameworkConfig;
}) {
  const { projectRoot } = options;
  const state = path.join(projectRoot, ".local");
  const stagedConfig = {
    ...options.config,
    // Startup maintenance is not part of this staged host.
    garbageCollection: { enabled: false },
    sync: { ...options.config.sync, watch: false, rescanIntervalMs: 0 },
  };
  const config = snapshotConfig(stagedConfig);
  const admission = await probeDiagramVault(config, true);
  let runtime:
    | Awaited<ReturnType<typeof import("./mcp-runtime.ts").createOwnerBoundMcpRuntime>>
    | undefined;
  try {
    if (
      admission.kind !== "owner-bound" ||
      admission.physicalRoot !== path.join(state, "objects") ||
      admission.logicalRoot !== admission.physicalRoot ||
      (await realpath(projectRoot)) !== projectRoot ||
      (await optionalStat(path.join(state, "model.yaml")))
    )
      throw new FrameworkError(
        "VAULT_PUBLICATION_REFUSED",
        "Staged editor composition requires the canonical project vault and an existing primary model.",
      );
    await assertNoLegacyDiagramMount(projectRoot);
    await existingProjectModel(state);
    const [{ createOwnerBoundMcpRuntime }, { registerAdmittedMaterializationRepair }] =
      await Promise.all([import("./mcp-runtime.ts"), import("../materialization-server.ts")]);
    const host = await createOwnerBoundMcpRuntime({ projectRoot, config }, admission);
    runtime = host;
    await host.facade.whenReady();
    const source = {
      projectRoot,
      config,
      facade: host.facade,
      [OWNER_BOUND_STORAGE]: true as const,
    };
    const prepared = await prepareDiagramHost(source);
    const diagram = lazyDiagramRuntime(async () => prepared, false);
    const tools = new Set<McpServer>();
    let closing: Promise<void> | undefined;
    return {
      prepared,
      diagram: () => diagram.get(),
      facade: host.facade,
      createRepairServer(): McpServer {
        if (closing) throw new FrameworkError("CLOSED", "The staged editor host is closed.");
        assertOwnerBoundDiagramSource(prepared.primarySource);
        const server = new McpServer({ name: "dot-local-owner-repair", version: "1" });
        registerAdmittedMaterializationRepair(
          server,
          host.facade,
          prepared.primarySource.config,
          admission,
        );
        tools.add(server);
        server.server.onclose = () => {
          tools.delete(server);
        };
        return server;
      },
      close(): Promise<void> {
        closing ??= (async () => {
          try {
            const results = await Promise.allSettled([...tools].map((server) => server.close()));
            await diagram.close();
            const failures = results.flatMap((result) =>
              result.status === "rejected" ? [result.reason] : [],
            );
            if (failures.length)
              throw new AggregateError(failures, "Owner repair tools failed to close.");
          } finally {
            try {
              await host.close();
            } finally {
              await admission.close();
            }
          }
        })();
        return closing;
      },
    };
  } catch (error) {
    try {
      await runtime?.close();
    } finally {
      await admission.close();
    }
    throw error;
  }
}
