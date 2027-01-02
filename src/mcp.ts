import { McpServer } from "@modelcontextprotocol/server";
import { registerDiagramTools } from "#diagram/mcp.js";
import type { ModelService } from "#diagram/service.js";
import { registerObjectReferenceTool } from "./app/object-reference-mcp.ts";
import { configuredSearchReranker } from "./app/search-ranking.ts";
import { registerSemanticTools } from "./app/semantic-mcp.ts";
import { registerStructreeObjectTools } from "./app/structree-object-mcp.ts";
import { StructreeObjectService } from "./app/structree-object-service.ts";
import {
  type McpToolOptions,
  registerObjectTools as registerLibraryObjectTools,
} from "./lib/mcp.ts";
import type { ChunkingConfig, EmbeddingConfig, ObjectFacade } from "./lib/types.ts";
import { bundledSkills } from "./mcp-skills.ts";
import { registerCoreObjectReads } from "./object-core-tools.ts";
import { registerSessionContextTool } from "./session-context.ts";
import { registerSubsystemTools } from "./subsystems/index.ts";
import { registerMemoryFilesTools } from "./subsystems/memory/files/mcp.ts";
import { registerProgressFilesTools } from "./subsystems/progress/files/mcp.ts";
import { withWorkflowGuards } from "./subsystems/workflows/mutations.ts";
import { registerObjectLifecycleTools } from "./subsystems/workflows/object-lifecycle-mcp.ts";
import { registerToolCatalog, type ToolCatalog } from "./subsystems/workflows/tool-catalog.ts";
import { registerFileBackend } from "./subsystems/workflows/workflow-capabilities.ts";
import {
  getWorkflowHostContext,
  getWorkflowProfile,
  inheritWorkflowProfile,
  registerWorkflowServerInfo,
  workflowToolServer,
} from "./subsystems/workflows/workflow-profiles.ts";

export { effectMcpSchema, type McpToolOptions } from "./lib/mcp.ts";

/** App-local option superset: project root and profile overrides for the progress-files tools. */
export interface ObjectToolsOptions extends McpToolOptions {
  readonly toolCatalog?: ToolCatalog;
  readonly projectRoot?: string;
  readonly strictReadOnly?: boolean;
  /** The application host retains ownership of the lazily opened model service. */
  readonly diagram?: () => Promise<ModelService>;
  /**
   * Full composition wiring for application subsystems that need values the
   * library's narrowed facade projection drops (e.g. embeddings for the
   * progress-files cache). Narrow hosts (strict-read-only, the library
   * source-access projection) leave this undefined and the subsystem degrades
   * to source reads plus lexical search.
   */
  readonly runtime?: {
    readonly embeddings: EmbeddingConfig;
    readonly chunking: ChunkingConfig;
    readonly maxEmbeddingDocumentsPerRefresh?: number;
    readonly search: {
      readonly fulltextWeight: number;
      readonly semanticWeight: number;
      readonly rrfK: number;
    };
  };
}

/** Application composition adds domain tools without changing the reusable library adapter. */
export function registerObjectTools(
  server: McpServer,
  facade: ObjectFacade,
  options: ObjectToolsOptions = {},
): void {
  const source = facade;
  registerToolCatalog(server, options.toolCatalog ?? "full");
  facade = withWorkflowGuards(facade);
  inheritWorkflowProfile(source, facade);
  server = workflowToolServer(server, facade);
  const strictReadOnly =
    options.strictReadOnly === true || getWorkflowProfile(facade) === "strict-read-only";
  const { searchReranker: suppliedScorer, ...otherOptions } = options;
  const searchReranker = strictReadOnly
    ? undefined
    : (suppliedScorer ??
      configuredSearchReranker(getWorkflowHostContext(facade)?.config ?? facade.config));
  const rankerOptions = searchReranker === undefined ? {} : { searchReranker };
  const searchOptions = { ...otherOptions, strictReadOnly, ...rankerOptions };
  registerSubsystemTools(server, facade, searchOptions);
  const progressBackend = registerProgressFilesTools(server, facade, {
    projectRoot: options.projectRoot ?? process.cwd(),
    strictReadOnly,
    ...(options.runtime === undefined ? {} : { runtime: options.runtime }),
    ...rankerOptions,
  });
  const memoryBackend = registerMemoryFilesTools(server, facade, {
    projectRoot: options.projectRoot ?? process.cwd(),
    strictReadOnly,
    ...(options.runtime === undefined ? {} : { runtime: options.runtime }),
    ...rankerOptions,
  });
  if (progressBackend) registerFileBackend(server, "progress", progressBackend);
  if (memoryBackend) registerFileBackend(server, "memory", memoryBackend);
  registerSessionContextTool(server, facade, options);
  registerObjectLifecycleTools(server, facade, { ...options, strictReadOnly });
  registerLibraryObjectTools(server, facade, searchOptions);
  const objects =
    !strictReadOnly && options.diagram ? new StructreeObjectService(options.diagram) : undefined;
  const { diagram: semanticDiagram, ...semanticOptions } = options;
  registerSemanticTools(server, facade, {
    ...semanticOptions,
    ...(objects ? { objects } : {}),
    ...(memoryBackend ? { memory: memoryBackend } : {}),
    ...(progressBackend ? { progress: progressBackend } : {}),
    ...(!strictReadOnly && semanticDiagram ? { diagram: semanticDiagram } : {}),
  });
  registerCoreObjectReads(server, facade, options, objects);
  if (objects) registerStructreeObjectTools(server, facade, objects, options);
  registerObjectReferenceTool(
    server,
    facade,
    {
      ...(objects ? { objects } : {}),
      ...(memoryBackend ? { memory: memoryBackend } : {}),
      ...(progressBackend ? { progress: progressBackend } : {}),
    },
    options,
  );
  if (!strictReadOnly && options.diagram)
    registerDiagramTools(server, facade, { ...options, diagram: options.diagram });
}

/** The host owns the facade lifetime, as with the library server. */
export function createMcpServer(
  facade: ObjectFacade,
  info: { name: string; version: string } = { name: "object-mcp", version: "0.1.0" },
  options: ObjectToolsOptions = {},
): McpServer {
  const server = new McpServer(info, { extensions: [bundledSkills] });
  registerWorkflowServerInfo(server, info);
  registerObjectTools(server, facade, options);
  return server;
}
