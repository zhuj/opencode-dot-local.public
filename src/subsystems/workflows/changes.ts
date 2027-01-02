import { Schema } from "effect";
import { FrameworkError } from "../../lib/errors.ts";
import type { ObjectFacade, StoredObject } from "../../lib/types.ts";
import { scanMemorySources } from "../memory/workflow-scan.ts";
import { memoryReview } from "../memory/workflows-review.ts";
import type { WorkItem } from "../progress/schemas.ts";
import { completeWorkItem } from "../progress/source.ts";
import { assertWorkflowClaim } from "./mutations.ts";
import {
  applyTargetChange,
  assertReceiptMatches,
  bindCompositeRequest,
  errorFinding,
  mutateOwner,
  operationRequestId,
  type PublicationExecutionOptions,
  readOptional,
  reconcileReceipt,
  requireComplete,
  scanWorkItems,
  sourceRevision,
  validateTargetChange,
  workflowDigest,
} from "./publication.ts";
import type {
  ChangeImpact,
  ChangeProposal,
  ImpactCandidate,
  WorkflowFinding,
  WorkflowReceipt,
  WorkflowSourceRevision,
} from "./workflow-record-schemas.ts";
import {
  type ChangeApplyRequest,
  ChangeApplyRequestSchema,
  type ChangePreviewRequest,
  ChangePreviewRequestSchema,
  type ChangeProposeRequest,
  ChangeProposeRequestSchema,
  ChangeRejectRequestSchema,
  ChangeReviewQueueRequestSchema,
  ChangeReviewRecordRequestSchema,
} from "./workflow-requests.ts";

function identity(type: string, id: string): string {
  return `${type}:${id.toLowerCase()}`;
}

function changeContract(proposal: ChangeProposal): string {
  const {
    status: _status,
    receipts: _receipts,
    reviews: _reviews,
    rejection: _rejection,
    ...contract
  } = proposal;
  return workflowDigest(contract);
}

function selectChange(work: WorkItem, id: string): ChangeProposal {
  const proposal = work.changeProposals?.find((entry) => entry.id === id);
  if (!proposal)
    throw new FrameworkError(
      "NOT_FOUND",
      "The change proposal is missing from its owning work item.",
    );
  const targets = new Set(proposal.changes.map((target) => identity(target.type, target.id)));
  if (targets.size !== proposal.changes.length || targets.has(identity("work_item", work.id)))
    throw new FrameworkError(
      "SOURCE_CONFLICT",
      "A stored change must have unique targets and must not replace its own recovery owner.",
    );
  for (const target of proposal.changes)
    if (
      (target.mode === "revise" && !target.expectedChecksum) ||
      (target.mode === "create" && target.expectedChecksum !== undefined)
    )
      throw new FrameworkError(
        "SOURCE_CONFLICT",
        "A stored change must retain explicit base checksums for revisions and no base for creation.",
      );
  if (
    new Set(proposal.receipts.map((receipt) => identity(receipt.type, receipt.id))).size !==
    proposal.receipts.length
  )
    throw new FrameworkError("SOURCE_CONFLICT", "Change target receipts must be unique.");
  if (proposal.status === "applied" && proposal.receipts.length !== proposal.changes.length)
    throw new FrameworkError(
      "SOURCE_CONFLICT",
      "An applied change must account for every target with its own receipt.",
    );
  for (const receipt of proposal.receipts) {
    const target = proposal.changes.find(
      (candidate) => candidate.type === receipt.type && candidate.id.toLowerCase() === receipt.id,
    );
    if (!target)
      throw new FrameworkError(
        "SOURCE_CONFLICT",
        "A receipt names a target outside its change proposal.",
      );
    const operation = {
      ownerId: work.id,
      id: proposal.id,
      contract: changeContract(proposal),
      target,
    };
    assertReceiptMatches(receipt, {
      requestId: operationRequestId("change-target", operation),
      type: target.type,
      id: target.id.toLowerCase(),
      payload: { operation: "change-apply", ...operation },
      ...(target.expectedChecksum === undefined
        ? {}
        : { expectedChecksum: target.expectedChecksum }),
    });
  }
  return proposal;
}

/** A bounded impact projection names its limits even when every observed source was readable. */
export async function inspectChangeImpact(
  facade: ObjectFacade,
  roots: readonly StoredObject[],
  options: { readonly depth?: number; readonly maxScan?: number } = {},
  signal?: AbortSignal,
): Promise<ChangeImpact> {
  const depth = options.depth ?? 2;
  const maxScan = options.maxScan ?? 200;
  const findings: WorkflowFinding[] = [];
  const affected = new Map<string, ImpactCandidate>();
  let complete = true;
  let truncated = false;
  const addRevision = (source: WorkflowSourceRevision, reason: string) => {
    const key = identity(source.type, source.id);
    const existing = affected.get(key);
    if (existing) {
      if (!existing.reasons.includes(reason) && existing.reasons.length < 100)
        affected.set(key, { ...existing, reasons: [...existing.reasons, reason] });
      return;
    }
    if (affected.size >= Math.min(500, maxScan)) {
      truncated = true;
      complete = false;
      return;
    }
    affected.set(key, { ...source, reasons: [reason] });
  };
  const add = (source: StoredObject, reason: string) => addRevision(sourceRevision(source), reason);
  for (const root of roots) {
    try {
      const graph = await facade.relations(
        { type: root.type, id: root.object.id, mode: "impact", depth },
        signal,
      );
      if (
        graph.complete === false ||
        graph.truncated ||
        graph.findingsTruncated ||
        graph.findings.length > 0
      )
        complete = false;
      truncated ||= graph.truncated || graph.findingsTruncated;
      for (const finding of graph.findings)
        if (findings.length < 500)
          findings.push({
            code: finding.code,
            message: finding.message.slice(0, 4000),
            repairOwner: { type: root.type, id: root.object.id },
            category: "structural",
            severity: "warning",
          });
      for (const issue of graph.issues ?? []) {
        if (findings.length >= 500) {
          truncated = true;
          break;
        }
        findings.push({
          code: issue.code,
          message: `${issue.path}: ${issue.message}`.slice(0, 4000),
          repairOwner: { type: root.type, id: root.object.id },
          category: "structural",
          severity: "warning",
        });
      }
      for (const node of graph.affected) {
        const known = affected.get(identity(node.type, node.id));
        if (known) {
          addRevision(
            known,
            `Declared ${node.kind} impact from ${identity(root.type, root.object.id)} within depth ${depth}.`,
          );
          continue;
        }
        if (affected.size >= Math.min(500, maxScan)) {
          truncated = true;
          complete = false;
          break;
        }
        try {
          const source = requireComplete(await facade.get(node.type, node.id, signal));
          add(
            source,
            `Declared ${node.kind} impact from ${identity(root.type, root.object.id)} within depth ${depth}.`,
          );
        } catch (error) {
          signal?.throwIfAborted();
          complete = false;
          if (findings.length < 500) findings.push(errorFinding(error, node.type, node.id));
        }
      }
    } catch (error) {
      signal?.throwIfAborted();
      complete = false;
      if (findings.length < 500)
        findings.push(errorFinding(error, root.type, root.object.id, "relations"));
    }
  }
  const rootKeys = new Set(roots.map((source) => identity(source.type, source.object.id)));
  const affectedIntentKeys = new Set([...rootKeys, ...affected.keys()]);
  const work = await scanWorkItems(facade, maxScan, signal);
  complete &&= work.complete;
  truncated ||= work.truncated;
  const findingCapacity = Math.max(0, 500 - findings.length);
  findings.push(...work.findings.slice(0, findingCapacity));
  if (work.findings.length > findingCapacity) {
    truncated = true;
    complete = false;
  }
  for (const source of work.work) {
    const linked =
      source.object.intentRefs?.filter((reference) =>
        affectedIntentKeys.has(identity(reference.target.type, reference.target.id)),
      ) ?? [];
    for (const reference of linked)
      add(
        source,
        `Typed ${reference.role} reference ${reference.id} points to affected ${identity(reference.target.type, reference.target.id)}.`,
      );
    for (const observation of source.object.verificationObservations ?? [])
      if (
        observation.criteria.some(
          (criterion) =>
            criterion.type === "scenario_acceptance_criteria" &&
            affectedIntentKeys.has(identity(criterion.type, criterion.id)),
        )
      )
        add(
          source,
          `Verification observation ${observation.id} needs criterion-level reassessment.`,
        );
    if (linked.length > 0 || rootKeys.has(identity("work_item", source.object.id))) {
      for (const promotion of source.object.promotions ?? []) {
        if (promotion.status !== "applied" || promotion.target.type !== "memory") continue;
        const reason = `Promoted from discovery in ${source.object.id}, whose declared intent is affected. Review the conclusion; no truth change is inferred.`;
        const known = affected.get(identity("memory", promotion.target.id));
        if (known) {
          addRevision(known, reason);
          continue;
        }
        if (affected.size >= Math.min(500, maxScan)) {
          truncated = true;
          complete = false;
          break;
        }
        try {
          const memory = requireComplete(await facade.get("memory", promotion.target.id, signal));
          add(memory, reason);
        } catch (error) {
          signal?.throwIfAborted();
          complete = false;
          if (findings.length < 500)
            findings.push(errorFinding(error, "memory", promotion.target.id));
        }
      }
    }
  }
  return {
    observedAt: new Date().toISOString(),
    roots: roots.map(sourceRevision),
    affected: [...affected.values()].sort((a, b) =>
      identity(a.type, a.id).localeCompare(identity(b.type, b.id), "en"),
    ),
    findings,
    depth,
    maxScan,
    complete,
    truncated,
    exhaustive: false,
    snapshot: false,
  };
}

async function buildChange(
  facade: ObjectFacade,
  input: ChangePreviewRequest,
  signal?: AbortSignal,
): Promise<ChangeProposal> {
  const targets = new Set(input.changes.map((target) => identity(target.type, target.id)));
  if (targets.size !== input.changes.length)
    throw new FrameworkError(
      "VALIDATION_ERROR",
      "A proposal may change each canonical object only once.",
    );
  if (targets.has(identity("work_item", input.ownerId)))
    throw new FrameworkError(
      "VALIDATION_ERROR",
      "Use a separate owning work item; a proposal cannot replace its own recovery manifest.",
    );
  const roots: StoredObject[] = [];
  const changes = [];
  for (const target of input.changes) {
    const checked = await validateTargetChange(facade, target, signal);
    if (checked.current) roots.push(checked.current);
    changes.push({
      ...target,
      id: target.id.toLowerCase(),
      object: Schema.decodeUnknownSync(Schema.JsonObject)(checked.encoded),
    });
  }
  const impact = await inspectChangeImpact(
    facade,
    roots,
    {
      ...(input.depth === undefined ? {} : { depth: input.depth }),
      ...(input.maxScan === undefined ? {} : { maxScan: input.maxScan }),
    },
    signal,
  );
  return {
    id: input.id,
    rationale: input.rationale,
    createdAt: new Date().toISOString(),
    changes,
    impact,
    status: "proposed",
    receipts: [],
    reviews: [],
  };
}

export async function previewChange(
  facade: ObjectFacade,
  request: ChangePreviewRequest,
  signal?: AbortSignal,
) {
  const input = Schema.decodeUnknownSync(ChangePreviewRequestSchema, { onExcessProperty: "error" })(
    request,
  );
  const owner = completeWorkItem(await facade.get("work_item", input.ownerId, signal));
  return {
    owner: sourceRevision(owner),
    proposal: await buildChange(facade, input, signal),
    readOnly: true,
    acceptedGuidanceUnchanged: true,
  };
}

export async function proposeChange(
  facade: ObjectFacade,
  request: ChangeProposeRequest,
  signal?: AbortSignal,
) {
  const input = Schema.decodeUnknownSync(ChangeProposeRequestSchema, { onExcessProperty: "error" })(
    request,
  );
  const mutation = await mutateOwner(
    facade,
    {
      ...input,
      payload: { operation: "change-propose", ...input },
      change: async (work) => {
        if (work.changeProposals?.some((entry) => entry.id === input.id))
          throw new FrameworkError(
            "ALREADY_EXISTS",
            "The proposal id already exists; retry the original request or create a distinct scoped proposal.",
          );
        const proposal = await buildChange(facade, input, signal);
        return {
          object: { ...work, changeProposals: [...(work.changeProposals ?? []), proposal] },
        };
      },
    },
    signal,
  );
  return {
    ownerId: input.ownerId,
    id: input.id,
    receipt: mutation.receipt,
    acceptedGuidanceUnchanged: true,
  };
}

async function recordChangeReceipt(
  facade: ObjectFacade,
  request: ChangeApplyRequest,
  proposal: ChangeProposal,
  receipt: WorkflowReceipt,
  signal?: AbortSignal,
) {
  const operation = {
    ownerId: request.ownerId.toLowerCase(),
    id: request.id,
    contract: changeContract(proposal),
    receipt,
  };
  return mutateOwner(
    facade,
    {
      ownerId: request.ownerId.toLowerCase(),
      requestId: operationRequestId("change-receipt", operation),
      payload: { operation: "change-receipt", ...operation },
      ...(request.claimToken === undefined ? {} : { claimToken: request.claimToken }),
      change: (work) => {
        const current = selectChange(work, request.id);
        if (changeContract(current) !== changeContract(proposal))
          throw new FrameworkError(
            "SOURCE_CONFLICT",
            "The change contract was altered while its sources were being published.",
          );
        const prior = current.receipts.find(
          (entry) => entry.type === receipt.type && entry.id === receipt.id,
        );
        if (prior && workflowDigest(prior) !== workflowDigest(receipt))
          throw new FrameworkError(
            "SOURCE_CONFLICT",
            "A change target has conflicting publication receipts.",
          );
        return {
          object: {
            ...work,
            changeProposals: (work.changeProposals ?? []).map((entry) =>
              entry.id === request.id
                ? { ...entry, receipts: prior ? entry.receipts : [...entry.receipts, receipt] }
                : entry,
            ),
          },
        };
      },
    },
    signal,
  );
}

async function setChangeState(
  facade: ObjectFacade,
  request: ChangeApplyRequest,
  state: "applying" | "partial" | "applied",
  signal?: AbortSignal,
  expectedContract?: string,
) {
  const source = completeWorkItem(await facade.get("work_item", request.ownerId, signal));
  const proposal = selectChange(source.object, request.id);
  if (expectedContract !== undefined && changeContract(proposal) !== expectedContract)
    throw new FrameworkError(
      "SOURCE_CONFLICT",
      "The captured change contract was edited during publication.",
    );
  const operation = {
    ownerId: request.ownerId.toLowerCase(),
    id: request.id,
    state,
    contract: changeContract(proposal),
    receipts: proposal.receipts,
  };
  return mutateOwner(
    facade,
    {
      ownerId: request.ownerId.toLowerCase(),
      requestId: operationRequestId("change-state", operation),
      payload: { operation: "change-state", ...operation },
      ...(request.claimToken === undefined ? {} : { claimToken: request.claimToken }),
      change: (work) => {
        const current = selectChange(work, request.id);
        if (changeContract(current) !== operation.contract)
          throw new FrameworkError(
            "SOURCE_CONFLICT",
            "The change contract changed before its publication state could be recorded.",
          );
        if (current.status === "rejected")
          throw new FrameworkError(
            "SOURCE_CONFLICT",
            "This change was rejected before publication began.",
          );
        return {
          object: {
            ...work,
            changeProposals: (work.changeProposals ?? []).map((entry) =>
              entry.id === request.id
                ? { ...entry, status: current.status === "applied" ? "applied" : state }
                : entry,
            ),
          },
        };
      },
    },
    signal,
  );
}

export async function inspectChangeApplication(
  facade: ObjectFacade,
  request: { readonly ownerId: string; readonly id: string },
  signal?: AbortSignal,
) {
  const source = completeWorkItem(await facade.get("work_item", request.ownerId, signal));
  const proposal = selectChange(source.object, request.id);
  const sources = [];
  for (const receipt of proposal.receipts)
    sources.push(await reconcileReceipt(facade, receipt, signal));
  const pending = proposal.changes.filter(
    (change) =>
      !proposal.receipts.some(
        (receipt) => receipt.type === change.type && receipt.id === change.id,
      ),
  );
  const unreceiptedChanges = [];
  for (const target of pending) {
    try {
      const actual = await readOptional(facade, target.type, target.id, signal);
      if (actual && actual.checksum !== target.expectedChecksum)
        unreceiptedChanges.push({
          ...sourceRevision(actual),
          baseChecksum: target.expectedChecksum ?? null,
          state: "receipt-unreconciled",
        });
    } catch (error) {
      signal?.throwIfAborted();
      unreceiptedChanges.push({
        type: target.type,
        id: target.id,
        state: "unresolved",
        diagnostic: errorFinding(error, target.type, target.id),
      });
    }
  }
  const unresolved = sources.some((entry) => entry.state === "unresolved");
  return {
    owner: sourceRevision(source),
    id: proposal.id,
    status: ["proposed", "rejected"].includes(proposal.status)
      ? proposal.status
      : pending.length === 0 && !unresolved
        ? "applied"
        : "partial",
    manifestStatus: proposal.status,
    savedIds: sources
      .filter((entry) => entry.state !== "unresolved")
      .map((entry) => ({ type: entry.type, id: entry.id })),
    receipts: proposal.receipts,
    sources,
    pending: pending.map((target) => ({
      type: target.type,
      id: target.id,
      mode: target.mode,
      expectedChecksum: target.expectedChecksum ?? null,
    })),
    unreceiptedChanges,
    recovery:
      "Resume this proposal id to reconcile per-target receipts. Successful writes remain in place; inspect unresolved or changed sources before any new proposal. There is no multi-file rollback.",
  };
}

export async function applyChange(
  facade: ObjectFacade,
  request: ChangeApplyRequest,
  signal?: AbortSignal,
  options: PublicationExecutionOptions = {},
) {
  const input = Schema.decodeUnknownSync(ChangeApplyRequestSchema, { onExcessProperty: "error" })(
    request,
  );
  const source = completeWorkItem(await facade.get("work_item", input.ownerId, signal));
  const proposal = selectChange(source.object, input.id);
  const contract = changeContract(proposal);
  await bindCompositeRequest(facade, "change-apply", input, signal, contract);
  if (proposal.status === "rejected")
    throw new FrameworkError(
      "VALIDATION_ERROR",
      "A rejected change leaves accepted guidance unchanged and cannot be applied.",
    );
  if (proposal.status === "applied") return inspectChangeApplication(facade, input, signal);
  try {
    await setChangeState(facade, input, "applying", signal, contract);
    await options.afterWrite?.({
      kind: "manifest",
      operationId: input.id,
      targetId: input.ownerId,
    });
    for (const target of proposal.changes) {
      signal?.throwIfAborted();
      if (
        proposal.receipts.some(
          (receipt) => receipt.type === target.type && receipt.id === target.id,
        )
      )
        continue;
      const operation = {
        ownerId: source.object.id,
        id: input.id,
        contract: changeContract(proposal),
        target,
      };
      const claim = input.targetClaims?.find(
        (entry) => entry.type === target.type && entry.id.toLowerCase() === target.id.toLowerCase(),
      )?.claimToken;
      const mutation = await applyTargetChange(
        facade,
        target,
        operationRequestId("change-target", operation),
        { operation: "change-apply", ...operation },
        signal,
        claim,
        async () => {
          const latest = completeWorkItem(await facade.get("work_item", input.ownerId, signal));
          assertWorkflowClaim(facade, latest, input.claimToken);
          const current = selectChange(latest.object, input.id);
          if (
            !["applying", "partial"].includes(current.status) ||
            changeContract(current) !== contract
          )
            throw new FrameworkError(
              "SOURCE_CONFLICT",
              "The change owner was edited before this target write; inspect its current contract.",
            );
        },
      );
      await options.afterWrite?.({ kind: "target", operationId: input.id, targetId: target.id });
      await recordChangeReceipt(facade, input, proposal, mutation.receipt, signal);
      await options.afterWrite?.({ kind: "receipt", operationId: input.id, targetId: target.id });
    }
    await setChangeState(facade, input, "applied", signal, contract);
    await options.afterWrite?.({
      kind: "complete",
      operationId: input.id,
      targetId: input.ownerId,
    });
  } catch (error) {
    try {
      await setChangeState(facade, input, "partial", signal, contract);
    } catch {
      // Target receipts survive independently of the manifest and drive a later reconciliation.
    }
    return {
      ...(await inspectChangeApplication(facade, input, signal)),
      diagnostic: errorFinding(error, "work_item", input.ownerId, "changeProposals"),
    };
  }
  return inspectChangeApplication(facade, input, signal);
}

export async function rejectChange(
  facade: ObjectFacade,
  request: typeof ChangeRejectRequestSchema.Type,
  signal?: AbortSignal,
) {
  const input = Schema.decodeUnknownSync(ChangeRejectRequestSchema, { onExcessProperty: "error" })(
    request,
  );
  const mutation = await mutateOwner(
    facade,
    {
      ...input,
      payload: { operation: "change-reject", ...input },
      change: (work) => {
        const proposal = selectChange(work, input.id);
        if (proposal.status !== "proposed" && proposal.status !== "rejected")
          throw new FrameworkError(
            "VALIDATION_ERROR",
            "A started change cannot be rejected as though it never wrote sources. Reconcile it, then propose an explicit follow-up.",
          );
        return {
          object: {
            ...work,
            changeProposals: (work.changeProposals ?? []).map((entry) =>
              entry.id === input.id
                ? { ...entry, status: "rejected", rejection: input.reason }
                : entry,
            ),
          },
        };
      },
    },
    signal,
  );
  return { status: "rejected", receipt: mutation.receipt, acceptedGuidanceUnchanged: true };
}

interface ReviewCandidate {
  readonly id: string;
  readonly source: WorkflowSourceRevision;
  readonly code: string;
  readonly reason: string;
}

export async function changeReviewQueue(
  facade: ObjectFacade,
  request: typeof ChangeReviewQueueRequestSchema.Type,
  signal?: AbortSignal,
) {
  const input = Schema.decodeUnknownSync(ChangeReviewQueueRequestSchema, {
    onExcessProperty: "error",
  })(request);
  const owner = completeWorkItem(await facade.get("work_item", input.ownerId, signal));
  const proposal = selectChange(owner.object, input.id);
  const candidates = new Map<string, ReviewCandidate>();
  const findings: WorkflowFinding[] = [];
  const maxScan = input.maxScan ?? 200;
  let complete = proposal.impact.complete;
  let truncated = proposal.impact.truncated;
  if (!complete || truncated)
    findings.push({
      code: "CAPTURED_IMPACT_INCOMPLETE",
      message:
        "The captured impact was incomplete or truncated. This queue does not rerun that graph traversal; inspect the captured findings and create a new scoped proposal if broader impact analysis is needed.",
      repairOwner: { type: "work_item", id: owner.object.id },
      field: "changeProposals",
      category: "structural",
      severity: "warning",
    });
  const add = (source: WorkflowSourceRevision, code: string, reason: string) => {
    const id = operationRequestId("review", { source, code, proposal: input.id });
    if (candidates.has(id)) return;
    if (candidates.size >= 500) {
      complete = false;
      truncated = true;
      return;
    }
    candidates.set(id, { id, source, code, reason });
  };
  for (const original of [...proposal.impact.roots, ...proposal.impact.affected]) {
    try {
      const current = requireComplete(await facade.get(original.type, original.id, signal));
      const reason =
        "reasons" in original && Array.isArray(original.reasons)
          ? original.reasons.join(" ")
          : "This is a proposed change target; review the requested delta against its accepted baseline.";
      add(sourceRevision(current), "PROPOSED_IMPACT", reason);
      if (current.checksum !== original.checksum)
        add(
          sourceRevision(current),
          "SOURCE_CHANGED",
          `Source differs from captured base ${original.checksum}; review applicability of dependent findings and evidence.`,
        );
      const decision = (current.object as unknown as { decision?: { status?: string } }).decision;
      const requirements = (current.object as unknown as { requirements?: { status?: string } })
        .requirements;
      if (
        current.object.retiredAt !== null ||
        decision?.status === "superseded" ||
        (current.type === "prr" && requirements?.status === "superseded")
      )
        add(
          sourceRevision(current),
          "SUPERSEDED_INTENT",
          "The referenced intent is retired or superseded; review dependent guidance without automatically retiring it.",
        );
    } catch (error) {
      signal?.throwIfAborted();
      complete = false;
      findings.push(errorFinding(error, original.type, original.id));
    }
  }
  const work = await scanWorkItems(facade, maxScan, signal);
  complete &&= work.complete;
  truncated ||= work.truncated;
  findings.push(...work.findings);
  const changed = new Set(
    [...proposal.changes, ...proposal.impact.affected].map((target) =>
      identity(target.type, target.id),
    ),
  );
  for (const source of work.work) {
    for (const reference of source.object.intentRefs ?? [])
      if (changed.has(identity(reference.target.type, reference.target.id)))
        add(
          sourceRevision(source),
          "REFERENCED_INTENT_CHANGE",
          `Reference ${reference.id} declares ${reference.role} against a proposed or applied change target or its bounded declared impact.`,
        );
    for (const observation of source.object.verificationObservations ?? [])
      if (
        observation.criteria.some(
          (criterion) =>
            criterion.type === "scenario_acceptance_criteria" &&
            changed.has(identity(criterion.type, criterion.id)),
        )
      )
        add(
          sourceRevision(source),
          "VERIFICATION_REASSESSMENT",
          `Criterion-scoped observation ${observation.id} needs reassessment; its historical result is retained.`,
        );
  }
  let memoryScan: Record<string, unknown> = {
    state: "unavailable",
    reason: "The host has no memory registration.",
  };
  if (facade.definitions.some((definition) => definition.name === "memory")) {
    const memory = await memoryReview(
      facade,
      {
        ...(input.asOf === undefined ? {} : { asOf: input.asOf }),
        maxScan,
        limit: 100,
        maxEdges: 1000,
      },
      signal,
    );
    memoryScan = {
      ...memory.source,
      findingsTruncated: memory.findingsTruncated,
      edgesTruncated: memory.edgesTruncated,
    };
    complete &&= memory.exhaustive;
    truncated ||= memory.findingsTruncated || memory.edgesTruncated || !memory.source.exhausted;
    for (const finding of memory.findings)
      add(
        { type: "memory", ...finding.source },
        finding.kind.toUpperCase().replaceAll("-", "_"),
        finding.reason,
      );
    for (const diagnostic of memory.diagnostics) {
      const id = typeof diagnostic.id === "string" ? diagnostic.id : "source-inventory";
      findings.push({
        code: "MEMORY_SOURCE_UNCERTAIN",
        message: "A memory source could not be classified safely; inspect its source diagnostic.",
        repairOwner: { type: "memory", id },
        category: "structural",
        severity: "warning",
      });
    }
    // Memory relations are explicit memory-to-memory claims, so changed memories can nominate their dependents without interpreting prose links.
    const scanned = await scanMemorySources(facade, { maxScan }, signal);
    memoryScan = {
      ...memoryScan,
      relationScan: { ...scanned.source, diagnostics: scanned.diagnostics },
    };
    complete &&=
      scanned.source.complete &&
      scanned.source.exhausted &&
      scanned.source.diagnosticCount === 0 &&
      scanned.source.issueCount === 0;
    truncated ||= !scanned.source.exhausted || scanned.source.diagnosticsTruncated;
    if (
      !scanned.source.complete ||
      scanned.source.issueCount > 0 ||
      scanned.source.diagnosticCount > 0
    )
      findings.push({
        code: "MEMORY_RELATION_SCAN_UNCERTAIN",
        message:
          "The separate memory-relation inventory is incomplete or has source diagnostics; inspect memoryScan.relationScan.",
        repairOwner: { type: "memory", id: "source-inventory" },
        category: "structural",
        severity: "warning",
      });
    for (const source of scanned.memories)
      for (const [role, ids] of Object.entries(source.object.relations))
        if (ids.some((id) => changed.has(identity("memory", id))))
          add(
            sourceRevision(source),
            "REFERENCED_MEMORY_CHANGE",
            `Declared ${role} relation references a changed memory; review, do not infer truth.`,
          );
  }
  const items = [...candidates.values()].map((candidate) => ({
    ...candidate,
    reviews: proposal.reviews.filter(
      (review) =>
        review.candidateId === candidate.id && review.sourceChecksum === candidate.source.checksum,
    ),
  }));
  return {
    owner: sourceRevision(owner),
    proposalId: proposal.id,
    asOf: input.asOf ?? new Date().toISOString().slice(0, 10),
    candidates: items,
    findings: findings.slice(0, 500),
    findingCount: findings.length,
    complete: complete && findings.length <= 500,
    truncated: truncated || findings.length > 500,
    exhaustive: false,
    capturedImpact: {
      observedAt: proposal.impact.observedAt,
      depth: proposal.impact.depth,
      maxScan: proposal.impact.maxScan,
      complete: proposal.impact.complete,
      truncated: proposal.impact.truncated,
      findingCount: proposal.impact.findings.length,
    },
    memoryScan,
    snapshot: false,
    semantics:
      "Review nominations only. A due date, changed source, supersession or contradiction does not establish falsehood, retire memory, cancel work or change acceptance.",
  };
}

export async function recordChangeReview(
  facade: ObjectFacade,
  request: typeof ChangeReviewRecordRequestSchema.Type,
  signal?: AbortSignal,
) {
  const input = Schema.decodeUnknownSync(ChangeReviewRecordRequestSchema, {
    onExcessProperty: "error",
  })(request);
  const mutation = await mutateOwner(
    facade,
    {
      ...input,
      payload: { operation: "change-review-record", ...input },
      change: async (work) => {
        const proposal = selectChange(work, input.id);
        if (proposal.reviews.some((review) => review.id === input.review.id))
          throw new FrameworkError(
            "ALREADY_EXISTS",
            "Review history is immutable; use the original request id to replay or append a new review id.",
          );
        const queue = await changeReviewQueue(
          facade,
          {
            ownerId: input.ownerId,
            id: input.id,
            ...(input.asOf === undefined ? {} : { asOf: input.asOf }),
            ...(input.maxScan === undefined ? {} : { maxScan: input.maxScan }),
          },
          signal,
        );
        const candidate = queue.candidates.find((entry) => entry.id === input.review.candidateId);
        if (
          !candidate ||
          identity(candidate.source.type, candidate.source.id) !==
            identity(input.review.target.type, input.review.target.id)
        )
          throw new FrameworkError(
            "VALIDATION_ERROR",
            "The review must identify an observed candidate and its canonical target.",
          );
        if (input.review.sourceChecksum !== candidate.source.checksum)
          throw new FrameworkError(
            "CHECKSUM_CONFLICT",
            "Review the candidate's current source checksum; an old review cannot silently apply to a new revision.",
          );
        const review = { ...input.review, recordedAt: new Date().toISOString() };
        return {
          object: {
            ...work,
            changeProposals: (work.changeProposals ?? []).map((entry) =>
              entry.id === input.id ? { ...entry, reviews: [...entry.reviews, review] } : entry,
            ),
          },
        };
      },
    },
    signal,
  );
  return {
    ownerId: input.ownerId,
    id: input.id,
    reviewId: input.review.id,
    receipt: mutation.receipt,
    guidanceUnchanged: true,
  };
}
