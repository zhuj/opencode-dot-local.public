import type { CallToolResult, McpServer } from "@modelcontextprotocol/server";
import { Schema } from "effect";
import { FrameworkError } from "../lib/errors.ts";
import { boundMcpResult, type McpResultBudget } from "../lib/mcp-budget.ts";
import { effectMcpSchema } from "../lib/mcp-input.ts";
import { createMcpToolContext, type McpToolOptions } from "../lib/mcp-tool-context.ts";
import type { ObjectFacade } from "../lib/types.ts";
import { getToolCatalog } from "../subsystems/workflows/tool-catalog.ts";
import { DomainError } from "./contracts.js";
import { SettledDiagramLeaseOwnershipError } from "./dot-local/source-files.js";
import { logServerError } from "./server/errors.js";
import type { ModelService } from "./service.js";

const MAX_TEXT_BYTES = 128 * 1024;
const domainMessages = new Map([
  [
    "SVG_WORKING_CLIENT_ONLY",
    "Working SVG snapshots are exported in the browser with sync metadata. This tool reads confirmed snapshots.",
  ],
  [
    "SVG_VIEW_MISMATCH",
    "The export projection belongs to a different view. Select the current view and retry.",
  ],
  ["CONFLICT", "The model changed. Read it again and review the proposed changes before retrying."],
  [
    "VIEW_REFRESH_BUSY",
    "The model is still changing. Source membership was not published; refresh again after current edits finish.",
  ],
  ["invalid_change_set", "The change set does not match the diagram operation schema."],
  ["INVALID_LAYOUT_OPTIONS", "Layout options do not match the published layout options schema."],
  ["INVALID_SCHEMA_OPTIONS", "Schema view options do not match the published options schema."],
  ["TARGET_REQUIRED", "Specify targetId to check targetPortId."],
  ["ENDPOINT_NOT_VISIBLE", "Both endpoints must be visible in the selected view."],
  ["INVALID_TYPE", "The requested type is not available in the composed model profile."],
  [
    "PLANNING_INVALID_OPERATION",
    "The planning change is invalid. Review canonical task IDs, grouping, date windows, dependency types and readiness evidence before retrying.",
  ],
  [
    "PLANNING_SCOPE_NOT_FOUND",
    "The requested planning scope does not exist. Read the model and select a planning scope ID.",
  ],
  [
    "PLANNING_EXPORT_TOO_LARGE",
    "The complete planning export exceeds the response budget. Select a smaller scope or increase maxBytes; no content was truncated.",
  ],
  [
    "ESTIMATION_INVALID_OPERATION",
    "The estimation change is invalid. Check node kinds, parent-of placement, sibling IDs, and all three ordered nonnegative SP values before retrying.",
  ],
  [
    "ESTIMATION_NODE_NOT_FOUND",
    "The requested estimation root or subtree does not exist. Read the model and select an estimation node ID.",
  ],
  [
    "ESTIMATION_EXPORT_TOO_LARGE",
    "The complete estimation export exceeds the response budget. Request a smaller subtree or increase maxBytes within the tool limit; no content was truncated.",
  ],
  ["DIAGRAM_STORAGE_UNAVAILABLE", "The active diagram service has no dot-local storage backend."],
  [
    "SOURCE_BUSY",
    "Source storage is busy. Allow the active operation to finish; inspect the storage lock if this persists.",
  ],
  [
    "SOURCE_LOCK_REENTRY",
    "A nested transaction tried to acquire storage already held by the same task. Inspect the server log.",
  ],
  [
    "invalid_structured_index_query",
    "The query does not match the selected table's fields or filters.",
  ],
  [
    "COMMIT_OUTCOME_UNKNOWN",
    "The write outcome is unknown. Read the current model before retrying.",
  ],
  [
    "SOURCE_EDIT_REQUIRED",
    "Edit native objects and relationships through their dot-local source schema.",
  ],
  [
    "SOURCE_RECOVERY_REQUIRED",
    "An interrupted diagram transaction requires explicit journal recovery before reading or editing this model.",
  ],
  [
    "PROJECTION_CAPACITY",
    "The model exceeds its diagram capacity. Native records remain available through source tools.",
  ],
  [
    "MODEL_CREATED_PROJECTION_UNAVAILABLE",
    "The destination model was created. Do not retry creation. Resolve the projection issue and reopen by model ID.",
  ],
  [
    "VIEW_UPDATE_BLOCKED",
    "A selected view could not be checked completely. Read its preview issues and select only ready views.",
  ],
  [
    "VIEW_UPDATE_PLAN_MISSING",
    "The reviewed view plan is unavailable. Preview the view updates again.",
  ],
  ["VIEW_UPDATE_PLAN_EXPIRED", "The reviewed view plan expired. Preview the view updates again."],
  [
    "VIEW_UPDATE_PLAN_INVALID",
    "The stored view plan is invalid. Prepare a new review before applying.",
  ],
  [
    "VIEW_UPDATE_REQUEST_REUSED",
    "This request ID belongs to a different update. Read its receipt; use a new ID for a different reviewed action.",
  ],
  [
    "VIEW_UPDATE_OUTCOME_UNKNOWN",
    "The view update outcome needs recovery. Read its receipt and current model before retrying the same request.",
  ],
  [
    "VIEW_UPDATE_RECEIPT_MISSING",
    "The requested update receipt is not available. Inspect update history before attempting recovery or Undo.",
  ],
  [
    "VIEW_UPDATE_PENDING_LIMIT",
    "Unresolved view update records reached the recovery limit. Recover their outcomes before applying more updates.",
  ],
  [
    "VIEW_UPDATE_HISTORY_LIMIT",
    "View update history is full within its protected recovery window. No change was applied. Review fewer views or allow older records to expire.",
  ],
  [
    "VIEW_UPDATE_JOURNAL_LIMIT",
    "The complete review or recovery record exceeds its budget. Review fewer views together; inspect an existing request's receipt before retrying its write.",
  ],
  [
    "VIEW_UPDATE_INVALID",
    "The view update is invalid. Read its preview issues and the published view-update schema.",
  ],
  [
    "MODEL_CHANGE_INVALID",
    "The model change does not match the selected recipe or operation schema. Read the catalog and preview diagnostics.",
  ],
  [
    "MODEL_CHANGE_RECIPE_UNAVAILABLE",
    "This recipe ID or version is unavailable. Reload the model-change catalog before preparing a new change.",
  ],
  [
    "VIEW_UPDATE_JOURNAL_CHANGED",
    "The recovery record changed during reading. Read it again before continuing.",
  ],
  [
    "VIEW_UPDATE_STORAGE_INVALID",
    "View update recovery storage is invalid. Inspect the configured artifact directory before applying updates.",
  ],
  [
    "VIEW_ENDPOINT_CHOICE_REQUIRED",
    "A relationship needs an explicit occurrence mapping. Select its source and target placements in each affected view.",
  ],
  [
    "VIEW_MANUAL_ENDPOINT",
    "An endpoint is still required by a manually kept relationship. Review its incident relationships before excluding it.",
  ],
  [
    "VIEW_PLACEMENT_LIMIT",
    "Protected placement has no free space within its bounds. Review a smaller scope or explicitly rebuild the layout.",
  ],
  [
    "EVOLUTION_PREVIEW_EXPIRED",
    "The model-change preview expired or was evicted. Preview the exact change again before applying.",
  ],
  [
    "EVOLUTION_PREVIEW_MISMATCH",
    "The preview does not match this target or its guards. Read the current target and prepare a new preview.",
  ],
  [
    "EVOLUTION_PREVIEW_INVALID",
    "The model-change preview is invalid. Resolve its diagnostics and prepare it again.",
  ],
  [
    "EVOLUTION_VIEW_REVIEW_REQUIRED",
    "Preview saved-source changes with diagram_preview_view_updates, then apply that exact view plan. Model-change previews do not rerun time-sensitive source queries during application.",
  ],
  [
    "EVOLUTION_PREVIEW_LIMIT",
    "The complete model-change preview exceeds its memory budget. Review a smaller change.",
  ],
  [
    "EVOLUTION_CAPTURE_LIMIT",
    "The snapshot exceeds its model capacity. Capture a narrower saved-view scope.",
  ],
  [
    "EVOLUTION_ARTIFACT_LIMIT",
    "Snapshot or scenario storage reached its byte or count limit. Choose a narrower scope or explicitly archive older artifacts.",
  ],
  [
    "EVOLUTION_ARTIFACT_INVALID",
    "The stored snapshot or scenario failed identity, schema, or checksum validation. Inspect the artifact before continuing.",
  ],
  [
    "EVOLUTION_STORAGE_INVALID",
    "Evolution artifacts require regular files in a real directory. Inspect the configured artifact storage.",
  ],
  [
    "EVOLUTION_STORAGE_UNAVAILABLE",
    "This repository does not provide durable evolution artifact storage.",
  ],
  [
    "EVOLUTION_DIFF_LIMIT",
    "The complete comparison exceeds its change budget. Compare a narrower captured scope.",
  ],
  [
    "EVOLUTION_RESOLUTION_STALE",
    "Conflict choices no longer match the compared states. Prepare the three-way comparison again.",
  ],
  [
    "EVOLUTION_RESOLUTION_INVALID",
    "A conflict resolution is invalid or incomplete. Review the comparison and choose each required resolution.",
  ],
  [
    "EVOLUTION_MERGE_APPLY_REQUIRED",
    "Apply this preview with the scenario merge tool and both live-model and scenario guards.",
  ],
  [
    "EVOLUTION_TYPE_CHANGE_UNSUPPORTED",
    "This scenario contains a type change that cannot be applied by the supported operations. Make the replacement and mappings explicitly.",
  ],
  [
    "EVOLUTION_NOT_FOUND",
    "The snapshot or scenario does not exist. List model states and select an available ID.",
  ],
  [
    "EVOLUTION_BUSY",
    "Another evolution writer holds the artifact lock. Allow it to finish before retrying.",
  ],
  [
    "NATIVE_GUARDED_WRITE_UNAVAILABLE",
    "The native source adapter cannot perform a guarded reviewed write. Use an adapter with whole-model revision and source-checksum guards.",
  ],
  [
    "NATIVE_SOURCE_EDIT_REQUIRED",
    "Change this native record through its source schema or a supported native model-change recipe.",
  ],
  [
    "NATIVE_SOURCE_UNAVAILABLE",
    "The authoritative native record is unavailable. Restore or inspect its source before changing it.",
  ],
]);

for (const [code, message] of [
  [
    "OBJECT_CONVERSION_INVALID",
    "The node conversion input is invalid. Read diagram_get_object_conversion_schema and preview the corrected request.",
  ],
  [
    "OBJECT_MERGE_INVALID",
    "The equivalence or merge input is invalid. Read diagram_get_object_merge_schema and preview the exact request again.",
  ],
  [
    "OBJECT_MERGE_PLAN_MISSING",
    "The complete plan is unavailable or was evicted. Prepare a new preview.",
  ],
  ["OBJECT_MERGE_PLAN_EXPIRED", "The reviewed plan expired. Preview again before applying."],
  [
    "OBJECT_MERGE_BLOCKED",
    "The plan has unresolved conflicts or validation blockers. Read its complete review and submit explicit choices in a new preview.",
  ],
  [
    "OBJECT_MERGE_PLAN_KIND",
    "Use the equivalence, conversion or object-merge apply tool matching the reviewed plan.",
  ],
  [
    "OBJECT_MERGE_PLAN_INVALID",
    "The exact stored plan failed validation. Inspect the recovery record and prepare again.",
  ],
  [
    "OBJECT_MERGE_RECORD_INVALID",
    "The stored receipt or recovery record failed identity or checksum validation. Inspect storage before retrying.",
  ],
  [
    "OBJECT_MERGE_REQUEST_REUSED",
    "This request ID belongs to a different plan. Reuse it only for its original uncertain command.",
  ],
  [
    "OBJECT_MERGE_OUTCOME_UNKNOWN",
    "The merge outcome or its receipt needs recovery. Read its receipt and retry only with the original requestId; do not submit the merge under a new ID.",
  ],
  [
    "OBJECT_MERGE_STORAGE_LIMIT",
    "Merge recovery storage reached its bounded capacity. Resolve pending outcomes or wait for older protected receipts to expire before admitting more work.",
  ],
  [
    "OBJECT_MERGE_PREVIEW_LIMIT",
    "The complete review or receipt exceeds its byte limit. Merge fewer objects together.",
  ],
  [
    "OBJECT_MERGE_STORAGE_INVALID",
    "Merge recovery storage must use bounded regular files and real directories. Inspect the configured artifact location.",
  ],
  [
    "OBJECT_MERGE_STORAGE_UNAVAILABLE",
    "This model service has no durable storage for reviewed plans and receipts.",
  ],
  [
    "OBJECT_MERGE_BUSY",
    "Another reviewed merge holds the recovery lock. Retry the same request after it finishes.",
  ],
  [
    "OBJECT_MERGE_NATIVE_UNAVAILABLE",
    "The canonical native merge writer is unavailable. Restore that adapter and retry the same request ID.",
  ],
  [
    "OBJECT_MERGE_MEMBER_MISSING",
    "The requested object or its surviving alias is unavailable in the loaded model.",
  ],
])
  domainMessages.set(code, message);

function nextAction(code: string): string {
  if (code.startsWith("QUERY_")) return "revise-query";
  if (code === "VIEW_REFRESH_BUSY") return "refresh-later";
  if (code === "SOURCE_BUSY") return "inspect-storage-lock";
  if (code === "SOURCE_LOCK_REENTRY") return "inspect-server-log";
  if (code === "CONFLICT") return "refresh-base";
  if (code === "ESTIMATION_EXPORT_TOO_LARGE") return "narrow-scope-or-increase-budget";
  if (code === "PLANNING_EXPORT_TOO_LARGE") return "narrow-scope-or-increase-budget";
  if (code.startsWith("PLANNING_")) return "review-planning-input";
  if (code.startsWith("ESTIMATION_")) return "review-estimation-input";
  if (code.includes("RECOVERY")) return "explicit-recovery";
  if (code.includes("OUTCOME") || code.includes("IDEMPOTENCY")) return "resolve-outcome";
  if (code.includes("EXPIRED") || code.includes("PROFILE_CHANGED")) return "prepare-again";
  if (
    code.startsWith("VIEW_UPDATE_") ||
    code.startsWith("VIEW_ENDPOINT_") ||
    code === "VIEW_MANUAL_ENDPOINT"
  )
    return "review-view-updates";
  if (code === "EVOLUTION_VIEW_REVIEW_REQUIRED") return "review-view-updates";
  if (code.startsWith("EVOLUTION_")) return "review-model-evolution";
  if (code.startsWith("MODEL_CHANGE_")) return "review-model-change";
  if (code.startsWith("OBJECT_MERGE_")) return "review-object-merge";
  if (code.startsWith("OBJECT_CONVERSION_")) return "review-object-conversion";
  if (code.startsWith("NATIVE_")) return "use-source-schema";
  if (code === "SOURCE_EDIT_REQUIRED") return "use-source-schema";
  return "lookup-schema";
}

function publicDiagramError(cause: DomainError): FrameworkError {
  if (cause instanceof SettledDiagramLeaseOwnershipError)
    return new FrameworkError(
      cause.code,
      cause.message,
      {
        nextAction: "inspect-storage-lock",
        retryAutomatically: false,
        durableOutcome: cause.durableOutcome,
      },
      { cause },
    );
  return new FrameworkError(
    cause.code,
    cause.code.startsWith("QUERY_")
      ? cause.message.slice(0, 2048)
      : (domainMessages.get(cause.code) ?? "The diagram operation could not be completed."),
    {
      nextAction: nextAction(cause.code),
      retryAutomatically: false,
      // Domain messages can contain source labels, paths, or validation values.
      diagnostics: cause.details.slice(0, 100).map(({ code, severity, elementIds, message }) => {
        const parsedPath = /^(operations(?:\.[A-Za-z0-9_-]+)+):/.exec(message)?.[1];
        const index = parsedPath ? /^operations\.(\d+)(?:\.|$)/.exec(parsedPath)?.[1] : undefined;
        const fieldPath = parsedPath;
        return {
          code,
          severity,
          ruleId: code,
          elementIds: elementIds.slice(0, 20).map((id) => id.slice(0, 96)),
          ...(fieldPath === undefined ? {} : { fieldPath }),
          ...(index === undefined ? {} : { operationIndex: Number(index) }),
          ...(cause.code.startsWith("QUERY_") ? { message: message.slice(0, 2048) } : {}),
        };
      }),
    },
    { cause },
  );
}

export function diagramToolContext(
  server: McpServer,
  facade: ObjectFacade,
  options: McpToolOptions & { readonly diagram: () => Promise<ModelService> },
) {
  const { input, toolResult } = createMcpToolContext(facade, options);

  function register<
    Request extends Schema.ConstraintDecoder<object>,
    Output extends Schema.Struct<Schema.Struct.Fields> &
      Schema.ConstraintDecoder<Record<string, unknown>>,
  >(config: {
    name: `diagram_${string}`;
    description: string;
    mode?: "read" | "write" | "destructive";
    request: Request;
    output: Output;
    budget?: (args: Request["Type"]) => McpResultBudget | undefined;
    present?: (result: CallToolResult) => CallToolResult;
    run: (
      args: Request["Type"],
      context: { signal?: AbortSignal },
    ) => Promise<Record<string, unknown>> | Record<string, unknown>;
  }): void {
    const readOnly = config.mode === undefined || config.mode === "read";
    server.registerTool(
      config.name,
      {
        description: config.description,
        inputSchema: input.schema(config.request),
        outputSchema: effectMcpSchema(
          config.budget
            ? Schema.Struct({
                ...config.output.fields,
                budget: Schema.optionalKey(Schema.JsonObject),
              })
            : config.output,
        ),
        annotations: {
          readOnlyHint: readOnly,
          destructiveHint: config.mode === "destructive",
          idempotentHint: readOnly,
          openWorldHint: false,
        },
      },
      async (args, { mcpReq }) => {
        let result = await toolResult(args, async () => {
          try {
            // The imported service cannot cancel in-flight commits. Refuse an already cancelled call.
            mcpReq.signal?.throwIfAborted();
            return await config.run(args, mcpReq.signal ? { signal: mcpReq.signal } : {});
          } catch (cause) {
            if (!(cause instanceof Error && cause.name === "AbortError"))
              logServerError(cause, `MCP ${config.name}`);
            if (cause instanceof DomainError) throw publicDiagramError(cause);
            if (cause instanceof FrameworkError) {
              throw new FrameworkError(
                cause.code,
                "The diagram operation could not be completed.",
                { nextAction: nextAction(cause.code), retryAutomatically: false },
                { cause },
              );
            }
            throw cause;
          }
        });
        if (config.present && !result.isError) result = config.present(result);
        const budget = config.budget?.(args);
        if (budget) return boundMcpResult(result, budget);
        const first = result.content?.[0];
        if (first?.type !== "text" || Buffer.byteLength(first.text) <= MAX_TEXT_BYTES)
          return result;
        return {
          ...result,
          content: [{ type: "text", text: "Large result returned in structuredContent." }],
        };
      },
    );
  }

  async function readModel(modelId: string, mode: "observe" | "preview" = "observe") {
    const service = await options.diagram();
    const snapshot =
      mode === "preview"
        ? await service.getModelForPreview(modelId)
        : await service.getModel(modelId);
    const document = snapshot.document;
    return { snapshot, document, profile: service.getModelProfile(document) };
  }

  return {
    register,
    diagram: options.diagram,
    readModel,
    compact: getToolCatalog(server) === "core",
  };
}

export type DiagramToolContext = ReturnType<typeof diagramToolContext>;
