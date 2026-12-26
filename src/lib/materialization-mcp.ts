import type {
  CallToolResult,
  McpServer,
  StandardSchemaWithJSON,
} from "@modelcontextprotocol/server";
import { Schema } from "effect";
import { FrameworkError } from "./errors.ts";
import {
  type MaterializationResult,
  materializeObjects,
  type ValidationOptions,
  type ValidationResult,
  validateObjects,
} from "./materialization/index.ts";
import {
  assertReportRequest,
  REPORT_BYTES_MAX,
  REPORT_BYTES_MIN,
  type ValidationReportRequest,
  validationReport,
} from "./materialization/report.ts";
import { effectMcpSchema } from "./mcp-input.ts";

export interface MaterializationToolOptions extends Omit<ValidationOptions, "signal"> {
  readonly outputDirectory: string;
}

async function toolResult(
  request: ValidationReportRequest,
  registeredTypes: number,
  operation: () => Promise<ValidationResult | MaterializationResult>,
  publishing = false,
): Promise<CallToolResult> {
  // no-excuse-ok: catch -- MCP boundary exposes no unexpected exception details.
  try {
    assertReportRequest(request, publishing);
    const observedAt = new Date().toISOString();
    const result = await operation();
    return validationReport(result, request, {
      observedAt,
      registeredTypes,
      ...("clean" in result ? { materializationMode: publishing ? "publish" : "check" } : {}),
    });
  } catch (cause) {
    const known =
      cause instanceof FrameworkError &&
      ["INVALID_INPUT", "SOURCE_CHANGED", "OUTPUT_BUDGET"].includes(cause.code);
    const result = {
      valid: false,
      diagnostics: [
        {
          code: known ? cause.code : "INTERNAL",
          severity: "error",
          message: known ? cause.message : "Tool execution failed.",
        },
      ],
      ...(known && cause.code === "SOURCE_CHANGED"
        ? { currentRevision: cause.details.currentRevision }
        : {}),
    };
    return {
      content: [{ type: "text", text: JSON.stringify(result) }],
      structuredContent: result,
      isError: true,
    };
  }
}

/** Schema rejections precede the tool callback; never let caller-controlled paths amplify them. */
function reportInputSchema<S extends Schema.ConstraintDecoder<unknown>>(
  schema: S,
): StandardSchemaWithJSON<Schema.Json, S["Type"]> {
  const strict = effectMcpSchema(schema);
  return {
    "~standard": {
      ...strict["~standard"],
      async validate(input, options) {
        const result = await strict["~standard"].validate(input, options);
        return result.issues
          ? {
              issues: [
                {
                  message:
                    "Invalid report arguments. Inspect the tool's input schema for allowed fields, types, and bounds.",
                },
              ],
            }
          : result;
      },
    },
  };
}

const offset = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER }));
const reportFields = {
  inventory: Schema.optionalKey(Schema.Boolean),
  includeBody: Schema.optionalKey(Schema.Boolean),
  offset: Schema.optionalKey(offset),
  limit: Schema.optionalKey(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 100 }))),
  diagnosticOffset: Schema.optionalKey(offset),
  diagnosticLimit: Schema.optionalKey(
    Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 100 })),
  ),
  maxBytes: Schema.optionalKey(
    Schema.Int.check(Schema.isBetween({ minimum: REPORT_BYTES_MIN, maximum: REPORT_BYTES_MAX })),
  ),
  expectedRevision: Schema.optionalKey(Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/))),
};
const reportDescription =
  " Compact summary by default; inventory:true includes a bounded complete/partial object page, without Markdown bodies unless includeBody:true. Diagnostics and inventory default to 20 items each (maximum 100). maxBytes bounds the entire serialized CallToolResult, including text and structured copies, excluding the outer JSON-RPC envelope (default 32768, range 4096..262144). Oversized details are explicitly omitted. Nonzero offsets require the prior observation.revision as expectedRevision; each call freshly validates the complete collection, and changed observations reject continuation. Output pagination does not narrow global validation or bound source scan work. observation.sourceComplete describes source discovery/read coverage, separately from decoded-object counts and validity; observations are non-transactional.";

/** Optional tools: only the host selects sources, definitions and the fixed write destination. */
export function registerMaterializationTools(
  server: McpServer,
  options: MaterializationToolOptions,
): void {
  const { definitions, projectRoot, vaultRoot, outputDirectory, allowedSymlinkRoots } = options;
  const validation = {
    definitions,
    projectRoot,
    vaultRoot,
    ...(allowedSymlinkRoots ? { allowedSymlinkRoots } : {}),
  };
  server.registerTool(
    "objects_validate",
    {
      description:
        "Validate source objects without modifying sources, caches or generated outputs. With invalidAsData:true inspect valid in the report instead of treating invalid content as a tool failure." +
        reportDescription,
      inputSchema: reportInputSchema(
        Schema.Struct({ ...reportFields, invalidAsData: Schema.optionalKey(Schema.Boolean) }),
      ),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    (args, ctx) =>
      toolResult(args, definitions.length, () =>
        validateObjects({ ...validation, signal: ctx.mcpReq.signal }),
      ),
  );
  server.registerTool(
    "objects_materialize",
    {
      description:
        "Generate data-only artifacts in the host-configured directory. check reports drift without writes; clean:false is an error result. Never executes generated code or modifies sources. Returns a manifest summary and bounded drift (20 default, maximum 100). Report pagination and expectedRevision require check:true so continuing never republishes outputs. Publishing receipts cannot continue: start a new check:true observation at offset 0, then use its revision to continue." +
        reportDescription,
      inputSchema: reportInputSchema(
        Schema.Struct({
          ...reportFields,
          check: Schema.optionalKey(Schema.Boolean),
          driftOffset: Schema.optionalKey(offset),
          driftLimit: Schema.optionalKey(
            Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 100 })),
          ),
        }),
      ),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    (args, ctx) =>
      toolResult(
        args,
        definitions.length,
        () =>
          materializeObjects({
            ...validation,
            outputDirectory,
            ...(args.check === undefined ? {} : { check: args.check }),
            signal: ctx.mcpReq.signal,
          }),
        args.check !== true,
      ),
  );
}
