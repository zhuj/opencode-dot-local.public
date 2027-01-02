import path from "node:path";
import type { McpServer } from "@modelcontextprotocol/server";
import { configuredSearchReranker } from "./app/search-ranking.ts";
import { authoredCoordinatorPath, LOCAL_STATE_RELATIVE_DIRECTORY } from "./lib/config.ts";
import { registerDoctorTools } from "./lib/doctor-mcp.ts";
import { registerMaterializationTools } from "./lib/materialization-mcp.ts";
import { attestOwnerBoundFacade } from "./lib/resilient-runtime.ts";
import { createSourceRepairSession } from "./lib/source-repair/index.ts";
import {
  createOwnerBoundSourceRepairSession,
  createRoutedSourceRepairSession,
} from "./lib/source-repair/session.ts";
import { registerSourceRepairToolsWithSessionFactory } from "./lib/source-repair-mcp.ts";
import { ownerCoordinatorOptions } from "./lib/storage-initialization.ts";
import type { FrameworkConfig, ObjectFacade } from "./lib/types.ts";
import type { OwnerBoundVaultAdmission } from "./lib/vault/owner-admission.ts";
import { createMcpServer, type ObjectToolsOptions } from "./mcp.ts";
import { isProjectPath, storageSymlinkRoots } from "./storage-paths.ts";
import { registerWorkflowHostFeatures } from "./subsystems/workflows/workflow-capabilities.ts";
import {
  getWorkflowProfile,
  workflowToolServer,
} from "./subsystems/workflows/workflow-profiles.ts";

const admittedRepairFactories = new WeakSet<typeof createSourceRepairSession>();

/** Keep the library's existing server opt-in; only CLI serve installs these tools by default. */
export function createMaterializationServer(
  facade: ObjectFacade,
  config: FrameworkConfig,
  createRepairSession: typeof createSourceRepairSession = createSourceRepairSession,
  diagram?: ObjectToolsOptions["diagram"],
  hostOptions: Pick<ObjectToolsOptions, "projectRoot" | "toolCatalog"> = {},
) {
  const projectRoot = hostOptions.projectRoot ?? process.cwd();
  const allowedSymlinkRoots =
    config.sync.allowedSymlinkRoots ??
    (isProjectPath(projectRoot, config.root) ? storageSymlinkRoots(projectRoot) : undefined);
  const strict = getWorkflowProfile(facade) === "strict-read-only";
  const searchReranker = strict ? undefined : configuredSearchReranker(config);
  const server = workflowToolServer(
    createMcpServer(facade, config.server, {
      ...hostOptions,
      projectRoot,
      strictReadOnly: strict,
      ...(diagram === undefined ? {} : { diagram }),
      ...(searchReranker === undefined ? {} : { searchReranker }),
      runtime: {
        embeddings: config.embeddings,
        chunking: config.chunking,
        ...(config.sync.maxEmbeddingDocumentsPerRefresh === undefined
          ? {}
          : { maxEmbeddingDocumentsPerRefresh: config.sync.maxEmbeddingDocumentsPerRefresh }),
        search: {
          fulltextWeight: config.search.fulltextWeight,
          semanticWeight: config.search.semanticWeight,
          rrfK: config.search.rrfK,
        },
      },
      inputRepair: config.mcp.inputRepair,
    }),
    facade,
  );
  registerWorkflowHostFeatures(facade, {
    validation: true,
    materialization: !strict,
    doctor: true,
    sourceRepair: !strict,
  });
  registerMaterializationTools(server, {
    definitions: facade.definitions,
    projectRoot,
    vaultRoot: config.root,
    ...(allowedSymlinkRoots ? { allowedSymlinkRoots } : {}),
    outputDirectory: path.resolve(projectRoot, LOCAL_STATE_RELATIVE_DIRECTORY, ".materialized"),
  });
  registerDoctorTools(server, {
    ...(allowedSymlinkRoots ? { allowedSymlinkRoots } : {}),
    definitions: facade.definitions,
    root: config.root,
    projectRoot,
    cacheFile: config.sqlite.path,
    materializedDirectory: path.resolve(
      projectRoot,
      LOCAL_STATE_RELATIVE_DIRECTORY,
      ".materialized",
    ),
  });
  // Repair owns an independent session factory, so read-only hosts never install that path.
  if (!strict) {
    const legacyLockPath = config.sqlite.lockPath;
    const boundRepair =
      createRepairSession === createOwnerBoundSourceRepairSession ||
      admittedRepairFactories.has(createRepairSession);
    const routedRepair = createRepairSession === createSourceRepairSession;
    const lockPath = boundRepair || routedRepair ? authoredCoordinatorPath(config) : legacyLockPath;
    registerSourceRepairToolsWithSessionFactory(
      server,
      repairHost(config, allowedSymlinkRoots, lockPath),
      routedRepair
        ? (options) => createRoutedSourceRepairSession(options, legacyLockPath)
        : createRepairSession,
      boundRepair || routedRepair,
    );
  }
  return server;
}

function repairHost(
  config: FrameworkConfig,
  roots: readonly string[] | undefined,
  lockPath: string | undefined,
) {
  return {
    root: config.root,
    ...(roots ? { allowedSymlinkRoots: roots } : {}),
    driver: config.sqlite.driver,
    confinement: config.sync.confinement,
    maxBytes: Math.min(config.sync.maxFileBytes, 5_000_000),
    lockTimeoutMs: config.sync.lockTimeoutMs,
    ...(lockPath === undefined ? {} : { lockPath }),
    ...(config.sqlite.lockPath === undefined
      ? {}
      : { recoveryRoot: path.dirname(config.sqlite.lockPath) }),
  };
}

/** Trusted factory for a host that has independently fenced every other reachable tool. */
export function createAdmittedMaterializationRepairFactory(
  facade: ObjectFacade,
  config: FrameworkConfig,
  admission: OwnerBoundVaultAdmission,
): typeof createSourceRepairSession {
  const route = ownerCoordinatorOptions(config);
  const factory: typeof createSourceRepairSession = (options) =>
    createOwnerBoundSourceRepairSession(options, admission, async () => {
      const verify = await attestOwnerBoundFacade(facade, route);
      verify();
    });
  admittedRepairFactories.add(factory);
  return factory;
}

/** Register only the admitted repair surface; never registers independent file or diagram tools. */
export function registerAdmittedMaterializationRepair(
  server: McpServer,
  facade: ObjectFacade,
  config: FrameworkConfig,
  admission: OwnerBoundVaultAdmission,
): void {
  if (getWorkflowProfile(facade) === "strict-read-only") return;
  const route = ownerCoordinatorOptions(config);
  registerSourceRepairToolsWithSessionFactory(
    server,
    repairHost(config, route.allowedSymlinkRoots, route.assertedCoordinatorPath),
    createAdmittedMaterializationRepairFactory(facade, config, admission),
    true,
  );
}
