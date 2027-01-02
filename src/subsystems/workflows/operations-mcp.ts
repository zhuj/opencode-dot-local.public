import { randomUUID } from "node:crypto";
import type { McpServer } from "@modelcontextprotocol/server";
import { Schema } from "effect";
import { FrameworkError } from "../../lib/errors.ts";
import { boundMcpResult } from "../../lib/mcp-budget.ts";
import { effectMcpSchema } from "../../lib/mcp-input.ts";
import { createMcpToolContext, type McpToolOptions } from "../../lib/mcp-tool-context.ts";
import type { ObjectMutationResult } from "../../lib/mutation-types.ts";
import type { ObjectFacade } from "../../lib/types.ts";
import { isProgressDefinition } from "../progress/registry.ts";
import { WorkDisplaySchema } from "../progress/schemas.ts";
import { completeWorkItem } from "../progress/source.ts";
import { ProjectSchema } from "../structree/schemas/project.ts";
import {
  ClaimRequestSchema,
  claimWork,
  ReleaseClaimRequestSchema,
  RenewClaimRequestSchema,
  releaseClaim,
  renewClaim,
} from "./claims.ts";
import {
  AcceptanceItemsUpdateRequestSchema,
  ContentChecksumSchema,
  IntentRefsUpdateRequestSchema,
  VerificationRecordRequestSchema,
  WorkflowEntryIDSchema,
  WorkflowIDSchema,
  workflowText,
} from "./contracts.ts";
import { HistoryMutationRequestSchema, mutateHistory } from "./history.ts";
import { intentBatch } from "./intent-batch.ts";
import { IntentBatchSchema } from "./intent-comparison.ts";
import { mutateWorkflow } from "./mutations.ts";
import { inspectReadyWork, queryReadyWork } from "./readiness.ts";
import { guardIntentReferences, withIntentRefs } from "./traceability.ts";
import {
  appendVerificationObservation,
  guardVerificationCriteria,
  withAcceptanceItems,
} from "./verification.ts";
import { getWorkflowProfile } from "./workflow-profiles.ts";
import { workflowWorkspaceId } from "./workspace-identity.ts";

const WriteAnnotations = {
  readOnlyHint: false,
  destructiveHint: true,
  idempotentHint: true,
  openWorldHint: false,
};
const ReadAnnotations = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
};
export const ObjectWriteRequestSchema = Schema.Struct({
  requestId: WorkflowEntryIDSchema,
  operation: Schema.Literals(["create", "replace", "delete"]),
  type: workflowText(100),
  id: WorkflowIDSchema,
  expectedChecksum: Schema.optionalKey(ContentChecksumSchema),
  object: Schema.optionalKey(Schema.JsonObject),
  body: Schema.optionalKey(Schema.String),
  claimToken: Schema.optionalKey(workflowText(200)),
});
export type ObjectWriteRequest = typeof ObjectWriteRequestSchema.Type;

export async function writeObject(
  facade: ObjectFacade,
  request: ObjectWriteRequest,
  signal?: AbortSignal,
) {
  const input = Schema.decodeUnknownSync(ObjectWriteRequestSchema, { onExcessProperty: "error" })(
    request,
  );
  if (input.operation !== "create" && input.expectedChecksum === undefined)
    throw new FrameworkError(
      "VALIDATION_ERROR",
      "Replace and delete require the latest expectedChecksum.",
    );
  if (input.operation !== "delete" && (input.object === undefined || input.body === undefined))
    throw new FrameworkError(
      "VALIDATION_ERROR",
      "Create and replace require the complete object and explicit body.",
    );
  return mutateWorkflow(
    facade,
    {
      ...input,
      payload: input,
      expectedChecksum: input.operation === "create" ? null : (input.expectedChecksum as string),
      change: (current) => {
        if (input.operation !== "create" && !current)
          throw new FrameworkError("NOT_FOUND", "The source does not exist.");
        return input.operation === "delete"
          ? { delete: true }
          : { object: input.object, body: input.body ?? "" };
      },
    },
    signal,
  );
}

const ObjectWriteReceiptRequestSchema = Schema.Struct({
  workspaceId: Schema.String.check(Schema.isPattern(/^sha256:[a-f0-9]{64}$/)),
  requestId: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(200)),
  type: workflowText(100),
  id: WorkflowIDSchema,
});

export function registerWorkflowOperationTools(
  server: McpServer,
  facade: ObjectFacade,
  options: McpToolOptions & { projectRoot?: string; strictReadOnly?: boolean } = {},
): void {
  const { input, toolResult, encodeStored } = createMcpToolContext(facade, options);
  const output = (mutation: ObjectMutationResult): Record<string, unknown> => ({
    receipt: mutation.receipt,
    result: "deleted" in mutation.result ? mutation.result : encodeStored(mutation.result),
  });
  if (
    options.strictReadOnly !== true &&
    getWorkflowProfile(facade) !== "strict-read-only" &&
    workflowWorkspaceId(facade) !== null &&
    typeof facade.getWriteReceipt === "function"
  ) {
    server.registerTool(
      "objects_get_write_receipt",
      {
        description:
          "Recover a retained, committed native write receipt using the exact original requestId, expected canonical type/id, and workspaceId from dot_local_capabilities. Returns committed with a historical checksum (null for a physical unlink) or unresolved; unresolved does not prove the write failed. The receipt does not identify the semantic operation or establish current source or projection readiness. Does not retry or change anything.",
        // Receipt identity and workspace scope must not be inferred by input repair.
        inputSchema: effectMcpSchema(ObjectWriteReceiptRequestSchema),
        annotations: ReadAnnotations,
      },
      (args, ctx) =>
        toolResult(args, async () => {
          const workspaceId = workflowWorkspaceId(facade);
          const reader = facade.getWriteReceipt;
          if (
            options.strictReadOnly === true ||
            getWorkflowProfile(facade) === "strict-read-only" ||
            workspaceId === null ||
            typeof reader !== "function"
          )
            throw new FrameworkError(
              "CAPABILITY_UNAVAILABLE",
              "Write receipt recovery is unavailable.",
            );
          if (args.workspaceId !== workspaceId)
            throw new FrameworkError(
              "WORKSPACE_MISMATCH",
              "Reopen context in the intended workspace.",
            );
          const { requestId, type, id } = args;
          const receipt = await reader.call(facade, { requestId, type, id }, ctx.mcpReq.signal);
          if (
            receipt === null ||
            receipt.requestId !== requestId ||
            receipt.type !== type ||
            receipt.id !== id
          )
            return { status: "unresolved" };
          return {
            status: "committed",
            receipt: {
              requestId,
              type,
              id,
              workspaceId,
              checksum: receipt.checksum,
              recordedAt: receipt.recordedAt,
            },
          };
        }),
    );
  }
  if (
    facade.definitions.some((d) => d.name === "project" && d.schema === ProjectSchema) &&
    workflowWorkspaceId(facade) !== null
  ) {
    for (const name of ["intent_preview", "intent_apply"]) {
      const publish = name === "intent_apply";
      if (publish && !facade.mutate) continue;
      server.registerTool(
        name,
        {
          description:
            (publish
              ? "Apply authorized routine intent items through per-item requestId receipts. Replay identical requests to reconcile. No approval or batch transaction. "
              : "Compare attributed intent items read-only. No proposal, approval, semantic inference or publication. ") +
            "Supply context_bundle workspaceId and project checksum. Up to 8 items, 65536 UTF-8 bytes; project_goal, feature, scenario and proposed prr only. create expects absence; revise requires expectedChecksum. Pin direct dependency checksums. Caller conflicts block apply.",
          inputSchema: input.schema(IntentBatchSchema),
          annotations: publish ? WriteAnnotations : ReadAnnotations,
        },
        async (args, ctx) => {
          const result = await toolResult(args, () =>
            intentBatch(facade, args, { publish, signal: ctx.mcpReq.signal }),
          );
          return boundMcpResult(result, { maxBytes: 262144, arrays: [] });
        },
      );
    }
  }
  server.registerTool(
    "objects_write",
    {
      description:
        "Durable idempotent source create, full replacement or deletion. Deletion of lifecycle-enabled objects hides the source until collection or restoration. Required requestId identifies caller intent; replays return the original receipt, conflicting payloads fail. Replace/delete always enforce expectedChecksum. Full replacements preserve id and createdAt; claimed work also requires the current claimToken, and must be released before deletion. No multi-file transaction or arbitrary-editor protection is implied.",
      inputSchema: input.schema(ObjectWriteRequestSchema),
      annotations: WriteAnnotations,
    },
    (args, ctx) =>
      toolResult(args, async () => output(await writeObject(facade, args, ctx.mcpReq.signal))),
  );
  server.registerTool(
    "objects_history",
    {
      description:
        "Atomically append a stable checkpoint/evidence/review entry or update one entry by identity and expectedEntryChecksum. Preserve unrelated entries; distinct concurrent appends rebase under the writer lock. Entry checksum is SHA-256 of recursively key-sorted JSON. History is authored provenance, not proof. Idempotent request receipts survive index rebuilds.",
      inputSchema: input.schema(HistoryMutationRequestSchema),
      annotations: WriteAnnotations,
    },
    (args, ctx) =>
      toolResult(args, async () => output(await mutateHistory(facade, args, ctx.mcpReq.signal))),
  );
  if (!facade.definitions.some(isProgressDefinition)) return;
  server.registerTool(
    "progress_intent_refs",
    {
      description:
        "Guardedly replace optional typed work-to-intent references after validating allowed roles, stable reference identities and current source targets. Explicit links do not establish coverage or passing verification.",
      inputSchema: input.schema(IntentRefsUpdateRequestSchema),
      annotations: WriteAnnotations,
    },
    (args, ctx) =>
      toolResult(args, async () =>
        output(
          await mutateWorkflow(
            facade,
            {
              ...args,
              type: "work_item",
              payload: args,
              change: async (current) => {
                if (!current) throw new FrameworkError("NOT_FOUND", "Work source does not exist.");
                const item = withIntentRefs(completeWorkItem(current).object, args.refs);
                await guardIntentReferences(facade, item.intentRefs ?? [], ctx.mcpReq.signal);
                return { object: { ...item, updatedAt: new Date() }, body: current.body };
              },
            },
            ctx.mcpReq.signal,
          ),
        ),
      ),
  );
  server.registerTool(
    "progress_acceptance_set",
    {
      description:
        "Explicitly convert legacy acceptance text to stable item IDs, or revise identified criteria. Conversion preserves existing wording and order; revision preserves supplied identities and computes exact-text contract revisions. Append a revision checkpoint; retain all verification history without inferring fresh support.",
      inputSchema: input.schema(AcceptanceItemsUpdateRequestSchema),
      annotations: WriteAnnotations,
    },
    (args, ctx) =>
      toolResult(args, async () =>
        output(
          await mutateWorkflow(
            facade,
            {
              ...args,
              type: "work_item",
              payload: args,
              change: (current) => {
                if (!current) throw new FrameworkError("NOT_FOUND", "Work source does not exist.");
                const item = withAcceptanceItems(
                  completeWorkItem(current).object,
                  args.items,
                  args.mode,
                );
                const now = new Date();
                return {
                  object: {
                    ...item,
                    updatedAt: now,
                    checkpoints: [
                      ...item.checkpoints,
                      {
                        id: randomUUID(),
                        note: args.note,
                        recordedAt: now.toISOString(),
                        verificationState: item.verification.state,
                      },
                    ],
                  },
                  body: current.body,
                };
              },
            },
            ctx.mcpReq.signal,
          ),
        ),
      ),
  );
  server.registerTool(
    "progress_record_verification",
    {
      description:
        "Append an idempotent criterion-scoped verification observation with asserted/observed provenance and declared source input hashes. Validate criterion identities and contract revisions. This records supplied evidence; it never executes tests, independently witnesses execution, completes work or approves acceptance.",
      inputSchema: input.schema(VerificationRecordRequestSchema),
      annotations: WriteAnnotations,
    },
    (args, ctx) =>
      toolResult(args, async () =>
        output(
          await mutateWorkflow(
            facade,
            {
              ...args,
              type: "work_item",
              payload: args,
              change: async (current) => {
                if (!current) throw new FrameworkError("NOT_FOUND", "Work source does not exist.");
                const item = completeWorkItem(current).object;
                await guardVerificationCriteria(facade, item, args.observation, ctx.mcpReq.signal);
                return {
                  object: {
                    ...appendVerificationObservation(item, args.observation),
                    updatedAt: new Date(),
                  },
                  body: current.body,
                };
              },
            },
            ctx.mcpReq.signal,
          ),
        ),
      ),
  );
  server.registerTool(
    "progress_display_set",
    {
      description:
        "Record structured waiting, delegated, deferred or other display context for read-only projections. Require waiting dependency/ETA, delegated owner and deferred target as applicable. This does not change lifecycle, verification or authorization.",
      inputSchema: input.schema(
        Schema.Struct({
          requestId: WorkflowEntryIDSchema,
          id: WorkflowIDSchema,
          expectedChecksum: ContentChecksumSchema,
          claimToken: Schema.optionalKey(workflowText(200)),
          display: Schema.NullOr(WorkDisplaySchema),
        }),
      ),
      annotations: WriteAnnotations,
    },
    (args, ctx) =>
      toolResult(args, async () =>
        output(
          await mutateWorkflow(
            facade,
            {
              ...args,
              type: "work_item",
              payload: args,
              change: (current) => {
                if (!current) throw new FrameworkError("NOT_FOUND", "Work source does not exist.");
                const { display: _display, ...item } = completeWorkItem(current).object;
                return {
                  object: {
                    ...item,
                    ...(args.display === null ? {} : { display: args.display }),
                    updatedAt: new Date(),
                  },
                  body: current.body,
                };
              },
            },
            ctx.mcpReq.signal,
          ),
        ),
      ),
  );
  server.registerTool(
    "progress_ready",
    {
      description:
        "Read one work item's readiness or a bounded source page. Blocking FS dependency edges require completed prerequisites with current passing criterion support. Missing, changed, partial or stale evidence never means ready; parent links are organizational. Claims, explicit holds and blockers prevent dispatch. No authorization or execution is inferred.",
      inputSchema: input.schema(
        Schema.Struct({
          id: Schema.optionalKey(WorkflowIDSchema),
          limit: Schema.optionalKey(
            Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 100 })),
          ),
          offset: Schema.optionalKey(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))),
          state: Schema.optionalKey(Schema.Literals(["ready", "blocked", "indeterminate"])),
        }),
      ),
      annotations: ReadAnnotations,
    },
    (args, ctx) =>
      toolResult(args, () =>
        args.id === undefined
          ? queryReadyWork(
              facade,
              args,
              { projectRoot: options.projectRoot ?? process.cwd() },
              ctx.mcpReq.signal,
            )
          : inspectReadyWork(
              facade,
              args.id,
              { projectRoot: options.projectRoot ?? process.cwd() },
              ctx.mcpReq.signal,
            ),
      ),
  );
  server.registerTool(
    "progress_claim",
    {
      description:
        "Atomically claim ready work for one owner for 1..3600 seconds (default 300). Server UTC wall time determines expiry; clock jumps may affect lease duration. Return a unique token and monotonic fence in the work source. Existing supported write routes reject missing, expired or superseded tokens. Does not activate work or grant execution permission.",
      inputSchema: input.schema(ClaimRequestSchema),
      annotations: WriteAnnotations,
    },
    (args, ctx) =>
      toolResult(args, async () =>
        output(
          await claimWork(
            facade,
            args,
            { projectRoot: options.projectRoot ?? process.cwd() },
            ctx.mcpReq.signal,
          ),
        ),
      ),
  );
  server.registerTool(
    "progress_claim_renew",
    {
      description:
        "Renew only the current unexpired claim. Preserve status, checkpoints, evidence and acceptance; lease renewal is not progress or verification.",
      inputSchema: input.schema(RenewClaimRequestSchema),
      annotations: WriteAnnotations,
    },
    (args, ctx) =>
      toolResult(args, async () => output(await renewClaim(facade, args, {}, ctx.mcpReq.signal))),
  );
  server.registerTool(
    "progress_claim_release",
    {
      description:
        "Release the exact current claim token without completing work; retain the monotonically increasing claim fence. A superseded token cannot release a replacement owner.",
      inputSchema: input.schema(ReleaseClaimRequestSchema),
      annotations: WriteAnnotations,
    },
    (args, ctx) =>
      toolResult(args, async () => output(await releaseClaim(facade, args, ctx.mcpReq.signal))),
  );
}
