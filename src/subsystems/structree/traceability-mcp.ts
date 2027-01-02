import type { McpServer } from "@modelcontextprotocol/server";
import { Schema } from "effect";
import { IDSchema } from "../../lib/base-schema.ts";
import { createMcpToolContext, type McpToolOptions } from "../../lib/mcp-tool-context.ts";
import type { ObjectFacade } from "../../lib/types.ts";
import { traceAvailableTypes, traceObjects } from "./traceability.ts";

/** Application semantics are additive; custom registries do not acquire this tool by name. */
export function registerObjectTraceabilityTools(
  server: McpServer,
  facade: ObjectFacade,
  options: McpToolOptions = {},
): void {
  const types = traceAvailableTypes(facade.definitions);
  if (types.length === 0 || !facade.sourceGraph) return;
  const { input, toolResult } = createMcpToolContext(facade, options);
  server.registerTool(
    "objects_trace",
    {
      description:
        "Explain what an object is for (purpose) and which test definitions, declared test files and test-result citations link downstream (tests). Traverse fresh source headers with exact canonical relation semantics and shortest paths. Both performs two separate directional traversals; shared projects never imply sibling test coverage. Supporting test associations are explicitly labeled. Default both, depth 8, 120 nodes, 400 edges; maxima 20/250/1000 with 20000 incident-edge inspections. Completeness, missing/ambiguous/partial/retired boundaries and source provenance are explicit. This is linkage only. Does not run tests or assess citation freshness, test outcomes or acceptance. Use progress_verification for work-item evidence freshness.",
      inputSchema: input.schema(
        Schema.Struct({
          type: Schema.Literals(types),
          id: IDSchema,
          mode: Schema.optionalKey(Schema.Literals(["purpose", "tests", "both"])),
          depth: Schema.optionalKey(
            Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 20 })),
          ),
          maxNodes: Schema.optionalKey(
            Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 250 })),
          ),
          maxEdges: Schema.optionalKey(
            Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 1_000 })),
          ),
          includeRetired: Schema.optionalKey(Schema.Boolean),
        }),
      ),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    (args, context) =>
      toolResult(args, async () => ({
        ...(await traceObjects(facade, args, context.mcpReq.signal)),
      })),
  );
}
