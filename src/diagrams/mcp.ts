import type { McpServer } from "@modelcontextprotocol/server";
import type { McpToolOptions } from "../lib/mcp-tool-context.ts";
import type { ObjectFacade } from "../lib/types.ts";
import { registerDiagramChanges } from "./mcp-changes.ts";
import { diagramToolContext } from "./mcp-context.ts";
import { registerEstimationTools } from "./mcp-estimation.ts";
import { registerDiagramEvolution } from "./mcp-evolution.ts";
import { registerMermaidTools } from "./mcp-mermaid.ts";
import { registerDiagramModels } from "./mcp-models.ts";
import { registerDiagramObjectMerge } from "./mcp-object-merge.ts";
import { registerPlanningTools } from "./mcp-planning.ts";
import { registerDiagramQueries } from "./mcp-query.ts";
import { registerDiagramRelationships } from "./mcp-relationships.ts";
import { registerDiagramSources } from "./mcp-sources.ts";
import { registerDiagramStorage } from "./mcp-storage.ts";
import { registerSvgTools } from "./mcp-svg.ts";
import { registerDiagramViewResolver } from "./mcp-view-resolver.ts";
import { registerDiagramViews } from "./mcp-views.ts";
import type { ModelService } from "./service.js";

/** The host supplies the workflow-scoped server and owns the lazy service lifetime. */
export function registerDiagramTools(
  server: McpServer,
  facade: ObjectFacade,
  options: McpToolOptions & { readonly diagram: () => Promise<ModelService> },
): void {
  const context = diagramToolContext(server, facade, options);
  registerDiagramModels(context);
  registerDiagramViews(context);
  registerDiagramQueries(context);
  registerDiagramEvolution(context);
  registerDiagramObjectMerge(context);
  registerDiagramViewResolver(context);
  registerDiagramRelationships(context);
  registerDiagramChanges(context);
  registerDiagramStorage(context);
  registerDiagramSources(context);
  registerEstimationTools(context);
  registerPlanningTools(context);
  registerMermaidTools(context);
  registerSvgTools(context);
}
