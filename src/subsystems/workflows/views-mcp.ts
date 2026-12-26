import { type McpServer, SERVER_INFO_META_KEY } from "@modelcontextprotocol/server";
import { effectMcpSchema } from "../../lib/mcp-input.ts";
import { createMcpToolContext, type McpToolOptions } from "../../lib/mcp-tool-context.ts";
import type { ObjectFacade } from "../../lib/types.ts";
import { isProgressDefinition } from "../progress/registry.ts";
import { ProjectSchema } from "../structree/schemas/project.ts";
import {
  boundedContextBundle,
  ContextBundleOutputSchema,
  ContextBundleRequestSchema,
} from "./context-bundle.ts";
import { ProjectContextRequestSchema } from "./project-context.ts";
import { ProgressProjectionRequestSchema, projectProgress } from "./projections.ts";
import { describeWorkflowCapabilitySummary } from "./workflow-capabilities.ts";
import { getWorkflowOperations, getWorkflowServerInfo } from "./workflow-profiles.ts";

/** Strict input avoids adding unbudgeted repair metadata to the bounded context result. */
export function registerWorkflowViewTools(
  server: McpServer,
  facade: ObjectFacade,
  options: McpToolOptions = {},
  host: { readonly projectRoot?: string } = {},
): void {
  const progress = facade.definitions.some(isProgressDefinition);
  const projects = facade.definitions.some(
    ({ name, schema }) => name === "project" && schema === ProjectSchema,
  );
  if (!progress && !projects) return;
  const { input, toolResult } = createMcpToolContext(facade, options);
  const annotations = {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  };
  server.registerTool(
    "context_bundle",
    {
      description:
        "Resume by exactly one known work id or projectId. Work mode preserves its intent/evidence handoff. Project mode includes descendants by default, task-queue ownership, explicitly related project-intent work, current discovery questions/accepted assertions and typed view references; it never infers decisions from Markdown or treats links as ownership. Optional includeIntent:true adds source commitments, agreement provenance and explicit coverage without an index. Optional includeDescendants:false narrows project scope. Exact UTF-8 budget covers the complete CallToolResult including metadata (1024..1048576, default 16384); whole sections and honest omissions/coverage, no duplicate text, snapshot:false. Project inventories and direct source revisions are rechecked once; observation IDs are lookup hints, never write authority. Query requests optional workspace memory recall. No writes, diagram initialization, claims, activation or tests.",
      inputSchema: effectMcpSchema(
        progress ? ContextBundleRequestSchema : ProjectContextRequestSchema,
      ),
      outputSchema: effectMcpSchema(ContextBundleOutputSchema),
      annotations,
    },
    (args, ctx) => {
      const identity = getWorkflowServerInfo(server);
      if (identity === undefined)
        return {
          content: [],
          structuredContent: {
            error: {
              code: "HOST_IDENTITY_UNADVERTISED",
              message:
                "The host must register its server identity before promising a complete MCP result byte budget.",
            },
          },
          isError: true,
        };
      return boundedContextBundle(
        facade,
        args,
        {
          ...host,
          meta: { [SERVER_INFO_META_KEY]: identity },
          ...("projectId" in args
            ? {
                capabilities: describeWorkflowCapabilitySummary(facade, server),
                diagramToolsAvailable: getWorkflowOperations(facade, server).some(
                  (operation) => operation.name === "diagram_get_view" && operation.available,
                ),
              }
            : {}),
        },
        ctx.mcpReq.signal,
      );
    },
  );
  if (!progress) return;
  server.registerTool(
    "progress_projection",
    {
      description:
        "Render a read-only checklist and direct-child report index with source revisions and supplied observation time. Completed work needs current criterion-scoped observed support and any explicitly required review IDs before [x]; otherwise [r]. Parent acceptance is independent. Extended symbols include blocker/wait/delegation/defer details and a legend. Bounded source pagination is explicit. Does not persist or round-trip checkbox edits.",
      inputSchema: input.schema(ProgressProjectionRequestSchema),
      annotations,
    },
    (args, ctx) => toolResult(args, () => projectProgress(facade, args, host, ctx.mcpReq.signal)),
  );
}
