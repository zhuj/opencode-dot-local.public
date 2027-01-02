import { type McpServer, SERVER_INFO_META_KEY } from "@modelcontextprotocol/server";
import { Schema } from "effect";
import { FrameworkError } from "./lib/errors.ts";
import { effectMcpSchema } from "./lib/mcp-input.ts";
import { createMcpToolContext, type McpToolOptions } from "./lib/mcp-tool-context.ts";
import type { ObjectFacade } from "./lib/types.ts";
import { ObjectFieldTimestampSchema } from "./object-fields/schemas.ts";
import { isMemoryDefinition } from "./subsystems/memory/registry.ts";
import { memoryRecall } from "./subsystems/memory/workflows-read.ts";
import { resumeProgress } from "./subsystems/progress/reads.ts";
import { isProgressDefinition } from "./subsystems/progress/registry.ts";
import { progressText, WorkItemIDSchema } from "./subsystems/progress/schemas.ts";
import { ProgressResumeOutputSchema } from "./subsystems/progress/tool-schemas.ts";
import {
  BoundedContextOutputSchema,
  boundedSessionContext,
} from "./subsystems/workflows/context.ts";
import { getWorkflowServerInfo } from "./subsystems/workflows/workflow-profiles.ts";

export const SessionContextRequestSchema = Schema.Struct({
  id: WorkItemIDSchema,
  query: Schema.optionalKey(progressText(2000)),
});
export type SessionContextRequest = typeof SessionContextRequestSchema.Type;
export const SessionContextToolRequestSchema = Schema.Struct({
  ...SessionContextRequestSchema.fields,
  maxBytes: Schema.optionalKey(Schema.Int),
  observedAt: Schema.optionalKey(ObjectFieldTimestampSchema),
});
export const SessionContextOutputSchema = Schema.Struct({
  work: ProgressResumeOutputSchema,
  knowledge: Schema.NullOr(Schema.JsonObject),
  knowledgeRequested: Schema.Boolean,
  knowledgeStatus: Schema.Literals(["not-requested", "recalled"]),
  limitations: Schema.Array(Schema.String),
});

function hasSessionDomains(facade: ObjectFacade): boolean {
  return (
    facade.definitions.some(isProgressDefinition) && facade.definitions.some(isMemoryDefinition)
  );
}

/** Knowledge retrieval is explicit: long outcomes are not transformed into restrictive token-AND queries. */
export async function sessionContext(
  facade: ObjectFacade,
  request: SessionContextRequest,
  signal?: AbortSignal,
) {
  signal?.throwIfAborted();
  if (!hasSessionDomains(facade))
    throw new FrameworkError(
      "CONFIG",
      "Session context requires the actual work-item and memory domain definitions.",
    );
  const input = Schema.decodeUnknownSync(SessionContextRequestSchema, {
    onExcessProperty: "error",
  })(request);
  const work = await resumeProgress(facade, { id: input.id }, signal);
  signal?.throwIfAborted();
  const knowledge =
    input.query === undefined ? null : await memoryRecall(facade, { query: input.query }, signal);
  return {
    work,
    knowledge,
    knowledgeRequested: input.query !== undefined,
    knowledgeStatus: input.query === undefined ? "not-requested" : "recalled",
    limitations: [
      "Read-only handoff: no status transition, test execution, verification or acceptance is inferred.",
      "Work and knowledge are independent source reads, not a cross-source snapshot.",
      input.query === undefined
        ? "Knowledge was not requested; no memory scan was performed. Null does not establish absence of relevant knowledge."
        : "Knowledge recall is bounded lexical matching over active, nonretired memories. Guidance is authored, not proof; empty results do not establish absence.",
    ],
  };
}

/** Unified application handoff is available only when both canonical domain contracts are installed. */
export function registerSessionContextTool(
  server: McpServer,
  facade: ObjectFacade,
  options: McpToolOptions = {},
): void {
  if (!hasSessionDomains(facade)) return;
  const { input, toolResult } = createMcpToolContext(facade, options);
  server.registerTool(
    "session_context",
    {
      description:
        "Read a known work-item handoff by required id, without activating it. Without maxBytes, preserve the existing work/knowledge response. Optional maxBytes selects the bounded context format (1024..1048576 UTF-8 bytes for the complete CallToolResult including repair metadata, excluding the SDK JSON-RPC envelope); optional observedAt makes that observation time explicit. Supply query only when narrow source memory recall is wanted. An omitted query is not-requested, never evidence of absence. No writes, models, tests or automatic acceptance.",
      inputSchema: input.schema(SessionContextToolRequestSchema),
      outputSchema: effectMcpSchema(
        Schema.Union([SessionContextOutputSchema, BoundedContextOutputSchema]),
      ),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    (args, ctx) => {
      if (args.maxBytes !== undefined) {
        const repairs = input.takeRepairs(args);
        const identity = getWorkflowServerInfo(server);
        if (identity === undefined)
          return {
            content: [],
            structuredContent: {
              error: {
                code: "HOST_IDENTITY_UNADVERTISED",
                message:
                  "Register the host server identity before using a bounded MCP result; any input-repair details are omitted with this failed request.",
              },
            },
            isError: true,
          };
        return boundedSessionContext(
          facade,
          args,
          {
            projectRoot: process.cwd(),
            meta: {
              [SERVER_INFO_META_KEY]: identity,
              ...(repairs?.length ? { "object-mcp/input-repair": { repairs } } : {}),
            },
          },
          ctx.mcpReq.signal,
        );
      }
      return toolResult(args, () =>
        sessionContext(
          facade,
          {
            id: args.id,
            ...(args.query === undefined ? {} : { query: args.query }),
          },
          ctx.mcpReq.signal,
        ),
      );
    },
  );
}
