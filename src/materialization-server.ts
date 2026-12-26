import path from "node:path";
import { LOCAL_STATE_RELATIVE_DIRECTORY } from "./lib/config.ts";
import { registerDoctorTools } from "./lib/doctor-mcp.ts";
import { registerMaterializationTools } from "./lib/materialization-mcp.ts";
import { createSourceRepairSession } from "./lib/source-repair/index.ts";
import { registerSourceRepairToolsWithSessionFactory } from "./lib/source-repair-mcp.ts";
import type { FrameworkConfig, ObjectFacade } from "./lib/types.ts";
import { createMcpServer, type ObjectToolsOptions } from "./mcp.ts";
import { isProjectPath, storageSymlinkRoots } from "./storage-paths.ts";
import { registerWorkflowHostFeatures } from "./subsystems/workflows/workflow-capabilities.ts";
import {
  getWorkflowProfile,
  workflowToolServer,
} from "./subsystems/workflows/workflow-profiles.ts";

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
  const server = workflowToolServer(
    createMcpServer(facade, config.server, {
      ...hostOptions,
      projectRoot,
      strictReadOnly: strict,
      ...(diagram === undefined ? {} : { diagram }),
      runtime: {
        embeddings: config.embeddings,
        chunking: config.chunking,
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
  if (!strict)
    registerSourceRepairToolsWithSessionFactory(
      server,
      {
        root: config.root,
        ...(allowedSymlinkRoots ? { allowedSymlinkRoots } : {}),
        driver: config.sqlite.driver,
        confinement: config.sync.confinement,
        maxBytes: Math.min(config.sync.maxFileBytes, 5_000_000),
        lockTimeoutMs: config.sync.lockTimeoutMs,
        ...(config.sqlite.lockPath === undefined
          ? {}
          : {
              lockPath: config.sqlite.lockPath,
              recoveryRoot: path.dirname(config.sqlite.lockPath),
            }),
      },
      createRepairSession,
    );
  return server;
}
