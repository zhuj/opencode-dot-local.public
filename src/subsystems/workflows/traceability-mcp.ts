import type { McpServer } from "@modelcontextprotocol/server";
import { Schema } from "effect";
import { createMcpToolContext, type McpToolOptions } from "../../lib/mcp-tool-context.ts";
import type { ObjectFacade } from "../../lib/types.ts";
import { isProgressDefinition } from "../progress/registry.ts";
import { IntentTargetSchema, WorkflowIDSchema, WorkIntentRoleSchema } from "./contracts.ts";
import { inspectWorkTraceability, reverseIntentReferences } from "./traceability.ts";
import { assessVerification } from "./verification.ts";

const ReadAnnotations = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
};
export interface TraceabilityToolOptions extends McpToolOptions {
  readonly projectRoot?: string;
}

/** A host supplies its trusted project root; requests never choose an arbitrary filesystem root. */
export function registerTraceabilityTools(
  server: McpServer,
  facade: ObjectFacade,
  options: TraceabilityToolOptions = {},
): void {
  if (!facade.definitions.some(isProgressDefinition)) return;
  const { input, toolResult } = createMcpToolContext(facade, options);
  server.registerTool(
    "progress_traceability",
    {
      description:
        "Inspect a work item's explicit typed intent references against source records. Report missing, partial, ambiguous, retired and changed targets. Links never establish implementation or verification; prose and wikilinks are not inferred relations.",
      inputSchema: input.schema(Schema.Struct({ id: WorkflowIDSchema })),
      annotations: ReadAnnotations,
    },
    (args, context) =>
      toolResult(args, () => inspectWorkTraceability(facade, args.id, context.mcpReq.signal)),
  );
  server.registerTool(
    "intent_work_items",
    {
      description:
        "Reverse lookup from a canonical intent object to explicitly linked work items. Scan one bounded source page (100 default, 200 maximum), with source continuation and uncertainty diagnostics. A partial or empty filtered page does not establish total coverage or absence of other owners.",
      inputSchema: input.schema(
        Schema.Struct({
          target: IntentTargetSchema,
          role: Schema.optionalKey(WorkIntentRoleSchema),
          limit: Schema.optionalKey(
            Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 200 })),
          ),
          offset: Schema.optionalKey(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))),
        }),
      ),
      annotations: ReadAnnotations,
    },
    (args, context) =>
      toolResult(args, () => reverseIntentReferences(facade, args, context.mcpReq.signal)),
  );
  server.registerTool(
    "progress_verification",
    {
      description:
        "Assess criterion-scoped evidence as current, stale or unknown using exact declared input SHA-256 and contract revisions. Reads at most 200 project files (5 MB each), rechecks their bytes, and inspects the latest 100 observations by default (200 maximum). Commit identity alone never proves dirty-tree freshness. Reports authored versus observed provenance, gaps and source revisions; does not run tests, grant approval, change history, or establish owner acceptance.",
      inputSchema: input.schema(
        Schema.Struct({
          id: WorkflowIDSchema,
          observationLimit: Schema.optionalKey(
            Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 200 })),
          ),
        }),
      ),
      annotations: ReadAnnotations,
    },
    (args, context) =>
      toolResult(args, () =>
        assessVerification(
          facade,
          args.id,
          {
            projectRoot: options.projectRoot ?? process.cwd(),
            ...(args.observationLimit === undefined
              ? {}
              : { observationLimit: args.observationLimit }),
          },
          context.mcpReq.signal,
        ),
      ),
  );
}
