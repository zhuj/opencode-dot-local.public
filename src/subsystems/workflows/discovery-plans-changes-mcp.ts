import type { McpServer } from "@modelcontextprotocol/server";
import { Schema } from "effect";
import { createMcpToolContext, type McpToolOptions } from "../../lib/mcp-tool-context.ts";
import type { ObjectFacade } from "../../lib/types.ts";
import { isProgressDefinition } from "../progress/registry.ts";
import {
  applyChange,
  changeReviewQueue,
  inspectChangeApplication,
  previewChange,
  proposeChange,
  recordChangeReview,
  rejectChange,
} from "./changes.ts";
import { WorkflowEntryIDSchema, WorkflowIDSchema } from "./contracts.ts";
import {
  applyPromotion,
  captureDiscovery,
  previewPromotion,
  proposePromotion,
  readDiscovery,
  rejectPromotion,
} from "./discovery.ts";
import { auditPlan, inspectPublication, previewPlan, publishPlan, resumePlan } from "./plans.ts";
import {
  ChangeApplyRequestSchema,
  ChangePreviewRequestSchema,
  ChangeProposeRequestSchema,
  ChangeRejectRequestSchema,
  ChangeReviewQueueRequestSchema,
  ChangeReviewRecordRequestSchema,
  DiscoveryCaptureRequestSchema,
  DiscoveryReadRequestSchema,
  PlanAuditRequestSchema,
  PlanPreviewRequestSchema,
  PlanPublishRequestSchema,
  PlanResumeRequestSchema,
  PromotionApplyRequestSchema,
  PromotionPreviewRequestSchema,
  PromotionProposeRequestSchema,
  PromotionRejectRequestSchema,
} from "./workflow-requests.ts";

/** Workflow records are application contracts and never installed on a generic custom registry. */
export function registerDiscoveryPlanChangeTools(
  server: McpServer,
  facade: ObjectFacade,
  options: McpToolOptions = {},
): void {
  if (!facade.definitions.some(isProgressDefinition)) return;
  const { input, toolResult } = createMcpToolContext(facade, options);
  const register = <S extends Schema.ConstraintDecoder<object>>(
    name: string,
    schema: S,
    description: string,
    readOnly: boolean,
    run: (args: S["Type"], signal?: AbortSignal) => Promise<Record<string, unknown>>,
  ) =>
    server.registerTool(
      name,
      {
        description,
        inputSchema: input.schema(schema),
        annotations: {
          readOnlyHint: readOnly,
          destructiveHint: !readOnly,
          idempotentHint: true,
          openWorldHint: false,
        },
      },
      (args, context) => toolResult(args, () => run(args, context.mcpReq.signal)),
    );
  register(
    "discovery_capture",
    DiscoveryCaptureRequestSchema,
    "Append material discovery to its existing owning work item: supply exactly one entry or an ordered entries batch (1–50, at most 131072 serialized UTF-8 request bytes). The entire batch is validated before one owner write; later entries can reference earlier questions/revisions in that batch. Stable entry/revision ids, explicit supersession, epistemic kind and provenance are preserved. Contradictions stay unresolved. Retry the same request id and unchanged payload/checksum for the original durable receipt. No new task, raw transcript, inferred acceptance or memory activation.",
    false,
    (args, signal) => captureDiscovery(facade, args, signal),
  );
  register(
    "discovery_resume",
    DiscoveryReadRequestSchema,
    "Read current questions, answers, unresolved findings and optional preserved discovery history from one work item. Does not activate work, re-interview already answered questions, or treat authored epistemic labels as independently verified truth.",
    true,
    (args, signal) => readDiscovery(facade, args, signal),
  );
  register(
    "promotion_preview",
    PromotionPreviewRequestSchema,
    "Preview a distilled discovery promotion into a memory, criterion, ADR or project requirements record (PRR). Validate the target's registered schema, base revision and selected discovery sources without writing. Creates only draft memory/proposed ADR/PRR semantics; existing lifecycle and historical evidence are preserved. Only proposed PRRs can be refined; accepted or closed requirements records require an explicit change proposal. A preview grants no new authorization.",
    true,
    (args, signal) => previewPromotion(facade, args, signal),
  );
  register(
    "promotion_propose",
    PromotionProposeRequestSchema,
    "Capture an explicit promotion proposal in its owning work item with source links and the exact target snapshot. Does not publish that target. Preserve uncertainty and use the existing scoped user authorization for a later apply.",
    false,
    (args, signal) => proposePromotion(facade, args, signal),
  );
  register(
    "promotion_apply",
    PromotionApplyRequestSchema,
    "Apply an authorized captured promotion through its stable durable target receipt, then reconcile the owner backlink. Partial outcomes identify saved targets and recovery steps; retry the same proposal instead of creating another object. Does not activate memory, approve an ADR, accept a PRR or copy the whole interview log.",
    false,
    (args, signal) => applyPromotion(facade, args, signal),
  );
  register(
    "promotion_reject",
    PromotionRejectRequestSchema,
    "Record rejection of an unstarted promotion while leaving its target unchanged. A started publication must be reconciled rather than presented as if its successful writes never happened.",
    false,
    (args, signal) => rejectPromotion(facade, args, signal),
  );
  register(
    "plan_preview",
    PlanPreviewRequestSchema,
    "Read-only validation of a canonical accepted decomposition: stable correlations, one owner per task/outcome, task acceptance and verification contracts, source-backed references, dependency ordering and cycles. At most 100 tasks. Does not decompose the design, create records or start implementation.",
    true,
    (args, signal) => previewPlan(facade, args, signal),
  );
  register(
    "plan_publish",
    PlanPublishRequestSchema,
    "Publish a validated plan in dependency order with an authoritative work-owned recovery manifest and durable per-task receipts. New tasks remain planned and unverified; revisions preserve lifecycle and history. Parent body holds report links and an independent gate, not duplicate child status. Partial success is explicit; no multi-file transaction or rollback is claimed.",
    false,
    (args, signal) => publishPlan(facade, args, signal),
  );
  register(
    "plan_resume",
    PlanResumeRequestSchema,
    "Resume a captured publication by reconciling stable per-step receipts and actual source revisions. Do not blindly recreate successful children or overwrite sources changed after publication. The manifest owns publication recovery only; child records own execution status.",
    false,
    (args, signal) => resumePlan(facade, args, signal),
  );
  const InspectSchema = Schema.Struct({ ownerId: WorkflowIDSchema, id: WorkflowEntryIDSchema });
  register(
    "plan_inspect",
    InspectSchema,
    "Inspect a publication's saved ids, pending steps, durable receipts, subsequently changed or unresolved sources and recovery instructions without writes.",
    true,
    (args, signal) => inspectPublication(facade, args, signal),
  );
  register(
    "plan_audit",
    PlanAuditRequestSchema,
    "Audit a bounded source inventory for uncovered required criteria, orphan outcomes, undeclared/missing dependencies, cycles, duplicate explicit live outcome ownership and unresolved intent references. Structural findings and caller-authored candidate semantic contradictions remain separately labeled, with canonical repair owners. No inferred body relations or acceptance.",
    true,
    (args, signal) => auditPlan(facade, args, signal),
  );
  register(
    "change_preview",
    ChangePreviewRequestSchema,
    "Preview exact scoped object changes against source base checksums and compute bounded declared impact, including typed work references and criterion-scoped evidence. Report truncation and unreadable sources; never claim exhaustive impact or a cross-object snapshot. No accepted guidance changes.",
    true,
    (args, signal) => previewChange(facade, args, signal),
  );
  register(
    "change_propose",
    ChangeProposeRequestSchema,
    "Capture reviewable scoped changes, rationale, base checksums and bounded impact within an existing owner. Preserve historical evidence and current accepted guidance until an authorized apply. Each target appears once; the proposal cannot replace its own recovery record.",
    false,
    (args, signal) => proposeChange(facade, args, signal),
  );
  register(
    "change_apply",
    ChangeApplyRequestSchema,
    "Apply or resume an authorized captured change sequentially through guarded per-target receipts. Report partial writes and remaining targets; reconcile actual sources instead of replaying blindly. Historical evidence survives, no global rollback is implied, and lifecycle changes occur only when explicitly present in the captured target snapshot.",
    false,
    (args, signal) => applyChange(facade, args, signal),
  );
  register(
    "change_inspect",
    InspectSchema,
    "Inspect a scoped change's receipts, saved target identities, pending steps, unreconciled source changes and recovery instructions without mutating guidance.",
    true,
    (args, signal) => inspectChangeApplication(facade, args, signal),
  );
  register(
    "change_reject",
    ChangeRejectRequestSchema,
    "Reject an unstarted scoped change, preserving current guidance byte-for-byte. Started or partially applied changes require receipt reconciliation and an explicit follow-up, not a fictitious rollback.",
    false,
    (args, signal) => rejectChange(facade, args, signal),
  );
  register(
    "change_review_queue",
    ChangeReviewQueueRequestSchema,
    "Build review nominations with source revisions for proposed/changed/superseded intent, dependent work evidence, declared memory contradictions/supersession and elapsed review dates. Date and graph signals do not establish falsehood, retire memories, approve decisions or cancel work. Source and result bounds are explicit.",
    true,
    (args, signal) => changeReviewQueue(facade, args, signal),
  );
  register(
    "change_review_record",
    ChangeReviewRecordRequestSchema,
    "Append an outcome for an observed review candidate at its exact source checksum. Preserve older review/evidence records. This records scoped review reasoning without changing target truth, lifecycle or implementation acceptance.",
    false,
    (args, signal) => recordChangeReview(facade, args, signal),
  );
}
