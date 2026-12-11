import path from "node:path";
import { Schema } from "effect";
import { FrameworkError } from "../../lib/errors.ts";
import { ObjectRegistry } from "../../lib/registry.ts";
import type { ObjectFacade, StoredObject } from "../../lib/types.ts";
import type { WorkItem } from "../progress/schemas.ts";
import { completeWorkItem } from "../progress/source.ts";
import { ProjectRequirementsSchema } from "../structree/schemas/prr.ts";
import { assertWorkflowClaim } from "./mutations.ts";
import {
  applyTargetChange,
  assertReceiptMatches,
  bindCompositeRequest,
  errorFinding,
  mutateOwner,
  operationRequestId,
  type PublicationExecutionOptions,
  reconcileReceipt,
  sourceRevision,
  validateTargetChange,
  workflowDigest,
} from "./publication.ts";
import type {
  DiscoveryEntry,
  DiscoveryEntryInput,
  Promotion,
  WorkflowTargetChange,
} from "./workflow-record-schemas.ts";
import {
  DISCOVERY_CAPTURE_MAX_BYTES,
  type DiscoveryCaptureRequest,
  DiscoveryCaptureRequestSchema,
  DiscoveryReadRequestSchema,
  type PromotionApplyRequest,
  PromotionApplyRequestSchema,
  type PromotionPreviewRequest,
  PromotionPreviewRequestSchema,
  type PromotionProposeRequest,
  PromotionProposeRequestSchema,
  PromotionRejectRequestSchema,
} from "./workflow-requests.ts";

function validateDiscoveryEntry(work: WorkItem, entry: DiscoveryEntryInput): void {
  const history = work.discoveryEntries ?? [];
  if (new Set(history.map((item) => item.revisionId)).size !== history.length)
    throw new FrameworkError(
      "SOURCE_CONFLICT",
      "Existing discovery revisions are ambiguous; repair the owning source first.",
    );
  if (history.some((item) => item.revisionId === entry.revisionId))
    throw new FrameworkError(
      "ALREADY_EXISTS",
      "Discovery revision ids are immutable; retry with the original request id or supply a new revision.",
    );
  const prior = history.filter((item) => item.id === entry.id).at(-1);
  if (prior && entry.supersedes !== prior.revisionId)
    throw new FrameworkError(
      "CHECKSUM_CONFLICT",
      "A discovery revision must explicitly supersede the current revision of its stable entry id.",
    );
  if (!prior && entry.supersedes)
    throw new FrameworkError(
      "VALIDATION_ERROR",
      "A new discovery entry cannot supersede a different entry's history.",
    );
  if (
    entry.questionId &&
    !history.some((item) => item.id === entry.questionId && item.kind === "question")
  )
    throw new FrameworkError(
      "NOT_FOUND",
      "The referenced interview question is absent from this work item.",
    );
  if (entry.kind === "answer" && !entry.questionId)
    throw new FrameworkError(
      "VALIDATION_ERROR",
      "An interview answer must name its existing question context.",
    );
  for (const revision of entry.contradicts)
    if (!history.some((item) => item.revisionId === revision))
      throw new FrameworkError(
        "NOT_FOUND",
        "A contradiction must identify a preserved discovery revision.",
      );
  if (entry.contradicts.length > 0 && entry.resolution !== "unresolved")
    throw new FrameworkError(
      "VALIDATION_ERROR",
      "Contradictory findings remain unresolved until a separate sourced resolution is recorded.",
    );
  if (
    entry.epistemic === "accepted-decision" &&
    !entry.sources.some((source) => source.kind === "user" || source.kind === "document")
  )
    throw new FrameworkError(
      "VALIDATION_ERROR",
      "An accepted-decision assertion must cite the user or a decision record; agent inference cannot confer acceptance.",
    );
}

/** Preserve revisions rather than replacing the question or silently reconciling contradictory answers. */
export async function captureDiscovery(
  facade: ObjectFacade,
  request: DiscoveryCaptureRequest,
  signal?: AbortSignal,
) {
  const input = Schema.decodeUnknownSync(DiscoveryCaptureRequestSchema, {
    onExcessProperty: "error",
  })(request);
  if (Buffer.byteLength(JSON.stringify(input), "utf8") > DISCOVERY_CAPTURE_MAX_BYTES)
    throw new FrameworkError(
      "VALIDATION_ERROR",
      `Discovery capture requests are limited to ${DISCOVERY_CAPTURE_MAX_BYTES} UTF-8 bytes.`,
    );
  const entries = "entry" in input ? [input.entry] : input.entries;
  const mutation = await mutateOwner(
    facade,
    {
      ...input,
      payload: { operation: "discovery-capture", ...input },
      change: (work) => {
        let draft = work;
        const recordedAt = new Date().toISOString();
        for (const entry of entries) {
          validateDiscoveryEntry(draft, entry);
          draft = {
            ...draft,
            discoveryEntries: [...(draft.discoveryEntries ?? []), { ...entry, recordedAt }],
          };
        }
        return { object: draft };
      },
    },
    signal,
  );
  return {
    receipt: mutation.receipt,
    ownerId: input.ownerId,
    ...("entry" in input
      ? { entryId: input.entry.id, revisionId: input.entry.revisionId }
      : {
          entries: input.entries.map(({ id, revisionId }) => ({ entryId: id, revisionId })),
          count: input.entries.length,
        }),
  };
}

/** Current assertions retain their authored provenance; answers determine question state. */
export function currentDiscovery(history: readonly DiscoveryEntry[]) {
  if (new Set(history.map((entry) => entry.revisionId)).size !== history.length)
    throw new FrameworkError(
      "SOURCE_CONFLICT",
      "Existing discovery revision identities are ambiguous.",
    );
  const latest = new Map<string, DiscoveryEntry>();
  for (const entry of history) latest.set(entry.id, entry);
  const entries = [...latest.values()];
  const answersByQuestion = new Map<string, DiscoveryEntry[]>();
  for (const entry of entries) {
    if (entry.kind !== "answer" || !entry.questionId) continue;
    const answers = answersByQuestion.get(entry.questionId) ?? [];
    answers.push(entry);
    answersByQuestion.set(entry.questionId, answers);
  }
  const questions = entries
    .filter((entry) => entry.kind === "question")
    .map((question) => {
      const answers = answersByQuestion.get(question.id) ?? [];
      return {
        question,
        answers,
        state:
          answers.length === 0 ||
          answers.some(
            (answer) => answer.contradicts.length > 0 || answer.resolution === "unresolved",
          )
            ? ("unresolved" as const)
            : ("answered" as const),
      };
    });
  const openQuestions = questions.filter((question) => question.state === "unresolved");
  const openIds = new Set(openQuestions.map(({ question }) => question.id));
  return {
    entries,
    questions,
    openQuestions,
    unresolved: entries.filter((entry) =>
      entry.kind === "question"
        ? openIds.has(entry.id)
        : entry.resolution === "unresolved" || entry.contradicts.length > 0,
    ),
  };
}

export async function readDiscovery(
  facade: ObjectFacade,
  request: typeof DiscoveryReadRequestSchema.Type,
  signal?: AbortSignal,
) {
  const input = Schema.decodeUnknownSync(DiscoveryReadRequestSchema, { onExcessProperty: "error" })(
    request,
  );
  const source = completeWorkItem(await facade.get("work_item", input.ownerId, signal));
  const history = source.object.discoveryEntries ?? [];
  return {
    source: sourceRevision(source),
    ...currentDiscovery(history),
    historyCount: history.length,
    ...(input.includeHistory ? { history } : {}),
    semantics:
      "Authored discovery with explicit provenance. Epistemic labels are preserved assertions, not inferred approval or independently verified truth.",
  };
}

function promotionEntries(work: WorkItem, revisions: readonly string[]) {
  const history = work.discoveryEntries ?? [];
  const entries = revisions.map((revision) => {
    const matches = history.filter((entry) => entry.revisionId === revision);
    const matched = matches[0];
    if (matches.length !== 1 || matched === undefined)
      throw new FrameworkError(
        "SOURCE_CONFLICT",
        "Each promoted discovery revision must resolve unambiguously in the owning work item.",
      );
    return matched;
  });
  if (new Set(revisions).size !== revisions.length)
    throw new FrameworkError(
      "VALIDATION_ERROR",
      "Promotion sources must not duplicate discovery revisions.",
    );
  return entries;
}

async function validatePromotionTarget(
  facade: ObjectFacade,
  target: WorkflowTargetChange,
  signal?: AbortSignal,
) {
  if (!["memory", "scenario_acceptance_criteria", "adr", "prr"].includes(target.type))
    throw new FrameworkError(
      "VALIDATION_ERROR",
      "Discovery promotion targets memory, scenario_acceptance_criteria, adr, or prr.",
    );
  const checked = await validateTargetChange(facade, target, signal);
  const object = checked.object as unknown as Record<string, unknown>;
  const previous = checked.current?.object as unknown as Record<string, unknown> | undefined;
  if (target.type === "memory") {
    if ((!previous && object.status !== "draft") || (previous && object.status !== previous.status))
      throw new FrameworkError(
        "VALIDATION_ERROR",
        "Promotion creates draft memories and preserves an existing memory's lifecycle. Change lifecycle separately and explicitly.",
      );
  }
  if (target.type === "adr") {
    const decision = object.decision as { status?: string } | undefined;
    if (
      (!previous && decision && decision.status !== "proposed") ||
      (previous &&
        workflowDigest(object.decision ?? null) !== workflowDigest(previous.decision ?? null))
    )
      throw new FrameworkError(
        "VALIDATION_ERROR",
        "Promotion may propose an ADR but cannot confer or change its decision approval.",
      );
  }
  if (target.type === "prr") {
    if (!Schema.is(ProjectRequirementsSchema)(object.requirements))
      throw new FrameworkError(
        "VALIDATION_ERROR",
        "Promotion requires a valid PRR requirements block.",
      );
    const requirements = object.requirements;
    const prior = previous?.requirements as typeof requirements | undefined;
    if (
      requirements.status !== "proposed" ||
      (prior && prior.status !== "proposed") ||
      workflowDigest(requirements.acceptedAt ?? null) !==
        workflowDigest(prior?.acceptedAt ?? null) ||
      workflowDigest(requirements.source ?? null) !== workflowDigest(prior?.source ?? null)
    )
      throw new FrameworkError(
        "VALIDATION_ERROR",
        "Discovery promotion may create or refine a proposed PRR, but cannot confer acceptance or rewrite an accepted or closed requirements record. Use an explicit change proposal for baseline or lifecycle changes.",
      );
  }
  if (previous && workflowDigest(object.retiredAt) !== workflowDigest(previous.retiredAt))
    throw new FrameworkError("VALIDATION_ERROR", "Promotion preserves target retirement history.");
  if (!previous && object.retiredAt !== null)
    throw new FrameworkError("VALIDATION_ERROR", "A new promotion target must not start retired.");
  return checked;
}

function promotionContract(proposal: Promotion) {
  const { status: _status, receipt: _receipt, rejection: _rejection, ...contract } = proposal;
  return contract;
}

async function buildPromotion(
  facade: ObjectFacade,
  owner: StoredObject<WorkItem>,
  input: PromotionPreviewRequest,
  signal?: AbortSignal,
): Promise<Promotion> {
  const entries = promotionEntries(owner.object, input.discoveryRevisionIds);
  const checked = await validatePromotionTarget(facade, input.target, signal);
  const targetPath =
    checked.current?.path ??
    `${new ObjectRegistry(facade.definitions).get(input.target.type).directory}/${input.target.id.toLowerCase()}.md`;
  const ownerLink = path.posix
    .relative(path.posix.dirname(targetPath), owner.path)
    .split("/")
    .map(encodeURIComponent)
    .join("/");
  const provenance = [
    "## Discovery provenance",
    "",
    `- Owning work: [${owner.object.id}](${ownerLink}) at ${owner.checksum}`,
    ...entries.map(
      (entry) =>
        `- Discovery ${entry.id}, revision ${entry.revisionId}: ${entry.epistemic}; ${entry.resolution}.`,
    ),
    "",
    "These source labels preserve uncertainty and do not establish acceptance or independent verification.",
  ].join("\n");
  return {
    id: input.id,
    rationale: input.rationale,
    discoveryRevisionIds: [...input.discoveryRevisionIds],
    discoveryRevisions: entries.map((entry) => ({
      revisionId: entry.revisionId,
      checksum: workflowDigest(entry),
    })),
    source: sourceRevision(owner),
    target: {
      ...input.target,
      id: checked.object.id,
      object: Schema.decodeUnknownSync(Schema.JsonObject)(checked.encoded),
      body: `${input.target.body.trimEnd()}\n\n${provenance}\n`,
    },
    createdAt: new Date().toISOString(),
    status: "proposed",
  };
}

export async function previewPromotion(
  facade: ObjectFacade,
  request: PromotionPreviewRequest,
  signal?: AbortSignal,
) {
  const input = Schema.decodeUnknownSync(PromotionPreviewRequestSchema, {
    onExcessProperty: "error",
  })(request);
  const owner = completeWorkItem(await facade.get("work_item", input.ownerId, signal));
  const proposal = await buildPromotion(facade, owner, input, signal);
  return {
    proposal,
    readOnly: true,
    authorization:
      "Applying a proposal uses the caller's existing authorization; this preview grants none.",
  };
}

export async function proposePromotion(
  facade: ObjectFacade,
  request: PromotionProposeRequest,
  signal?: AbortSignal,
) {
  const input = Schema.decodeUnknownSync(PromotionProposeRequestSchema, {
    onExcessProperty: "error",
  })(request);
  const mutation = await mutateOwner(
    facade,
    {
      ...input,
      payload: { operation: "promotion-propose", ...input },
      change: async (work, stored) => {
        if (work.promotions?.some((proposal) => proposal.id === input.id))
          throw new FrameworkError(
            "ALREADY_EXISTS",
            "Promotion id already exists. Retry the original request or use a new proposal id.",
          );
        const proposal = await buildPromotion(facade, stored, input, signal);
        return { object: { ...work, promotions: [...(work.promotions ?? []), proposal] } };
      },
    },
    signal,
  );
  return { ownerId: input.ownerId, id: input.id, receipt: mutation.receipt };
}

function selectPromotion(work: WorkItem, id: string): Promotion {
  const proposal = work.promotions?.find((entry) => entry.id === id);
  if (!proposal)
    throw new FrameworkError(
      "NOT_FOUND",
      "The promotion proposal is missing from the owning work item.",
    );
  if (proposal.source.type !== "work_item" || proposal.source.id !== work.id)
    throw new FrameworkError(
      "SOURCE_CONFLICT",
      "A promotion must retain the identity of its owning discovery source.",
    );
  const entries = promotionEntries(work, proposal.discoveryRevisionIds);
  if (
    workflowDigest(proposal.discoveryRevisions) !==
    workflowDigest(
      entries.map((entry) => ({ revisionId: entry.revisionId, checksum: workflowDigest(entry) })),
    )
  )
    throw new FrameworkError(
      "SOURCE_CONFLICT",
      "The promoted discovery revisions changed after capture; preserve their provenance and propose a new revision explicitly.",
    );
  if (proposal.status === "applied" && !proposal.receipt)
    throw new FrameworkError(
      "SOURCE_CONFLICT",
      "An applied promotion requires its target publication receipt.",
    );
  if (proposal.receipt) {
    const operation = promotionOperation(work.id, proposal);
    assertReceiptMatches(proposal.receipt, {
      requestId: operationRequestId("promotion-target", operation),
      type: proposal.target.type,
      id: proposal.target.id.toLowerCase(),
      payload: { operation: "promotion-apply", ...operation },
      ...(proposal.target.expectedChecksum === undefined
        ? {}
        : { expectedChecksum: proposal.target.expectedChecksum }),
    });
  }
  return proposal;
}

function promotionOperation(ownerId: string, proposal: Promotion) {
  return {
    ownerId: ownerId.toLowerCase(),
    id: proposal.id,
    contract: workflowDigest(promotionContract(proposal)),
    target: proposal.target,
    source: proposal.source,
  };
}

/** The target receipt is authoritative even if recording the backlink is interrupted. */
export async function applyPromotion(
  facade: ObjectFacade,
  request: PromotionApplyRequest,
  signal?: AbortSignal,
  options: PublicationExecutionOptions = {},
) {
  const input = Schema.decodeUnknownSync(PromotionApplyRequestSchema, {
    onExcessProperty: "error",
  })(request);
  const source = completeWorkItem(await facade.get("work_item", input.ownerId, signal));
  const proposal = selectPromotion(source.object, input.id);
  if (proposal.status === "rejected")
    throw new FrameworkError("VALIDATION_ERROR", "A rejected promotion cannot be applied.");
  const operationIdentity = promotionOperation(source.object.id, proposal);
  await bindCompositeRequest(facade, "promotion-apply", input, signal, operationIdentity.contract);
  if (proposal.status === "applied" && proposal.receipt)
    return {
      status: "applied",
      receipt: proposal.receipt,
      target: await reconcileReceipt(facade, proposal.receipt, signal),
    };
  await mutateOwner(
    facade,
    {
      ownerId: input.ownerId,
      requestId: operationRequestId("promotion-begin", operationIdentity),
      payload: { operation: "promotion-begin", ...operationIdentity },
      ...(input.claimToken === undefined ? {} : { claimToken: input.claimToken }),
      change: (work) => {
        const current = selectPromotion(work, input.id);
        if (workflowDigest(promotionContract(current)) !== operationIdentity.contract)
          throw new FrameworkError(
            "SOURCE_CONFLICT",
            "The promotion contract changed before publication began.",
          );
        if (current.status === "rejected")
          throw new FrameworkError(
            "SOURCE_CONFLICT",
            "The promotion was rejected before publication began.",
          );
        return {
          object: {
            ...work,
            promotions: (work.promotions ?? []).map((item) =>
              item.id === input.id ? { ...item, status: "applying" } : item,
            ),
          },
        };
      },
    },
    signal,
  );
  const mutation = await applyTargetChange(
    facade,
    proposal.target,
    operationRequestId("promotion-target", operationIdentity),
    { operation: "promotion-apply", ...operationIdentity },
    signal,
    undefined,
    async () => {
      const latest = completeWorkItem(await facade.get("work_item", input.ownerId, signal));
      assertWorkflowClaim(facade, latest, input.claimToken);
      const current = selectPromotion(latest.object, input.id);
      if (
        !["applying", "partial"].includes(current.status) ||
        workflowDigest(promotionContract(current)) !== operationIdentity.contract ||
        current.source.path !== latest.path
      )
        throw new FrameworkError(
          "SOURCE_CONFLICT",
          "The promotion owner changed before its target write; inspect the current proposal.",
        );
      await validatePromotionTarget(facade, current.target, signal);
    },
  );
  try {
    await options.afterWrite?.({
      kind: "target",
      operationId: input.id,
      targetId: proposal.target.id,
    });
    await mutateOwner(
      facade,
      {
        ownerId: input.ownerId,
        requestId: operationRequestId("promotion-receipt", operationIdentity),
        payload: {
          operation: "promotion-receipt",
          ...operationIdentity,
          receipt: mutation.receipt,
        },
        ...(input.claimToken === undefined ? {} : { claimToken: input.claimToken }),
        change: (work) => {
          const current = selectPromotion(work, input.id);
          if (
            current.status === "rejected" ||
            workflowDigest(promotionContract(current)) !== operationIdentity.contract
          )
            throw new FrameworkError(
              "SOURCE_CONFLICT",
              "The proposal changed after its target was published; reconcile the recorded receipt explicitly.",
            );
          return {
            object: {
              ...work,
              promotions: (work.promotions ?? []).map((item) =>
                item.id === input.id
                  ? { ...item, status: "applied", receipt: mutation.receipt }
                  : item,
              ),
            },
          };
        },
      },
      signal,
    );
    await options.afterWrite?.({ kind: "receipt", operationId: input.id, targetId: input.ownerId });
  } catch (error) {
    return {
      status: "partial",
      receipt: mutation.receipt,
      target: await reconcileReceipt(facade, mutation.receipt, signal),
      diagnostic: errorFinding(error, "work_item", input.ownerId, "promotions"),
      recovery:
        "The target was published. Retry this promotion to reconcile its durable receipt; do not create another target.",
    };
  }
  return {
    status: "applied",
    receipt: mutation.receipt,
    target: await reconcileReceipt(facade, mutation.receipt, signal),
  };
}

export async function rejectPromotion(
  facade: ObjectFacade,
  request: typeof PromotionRejectRequestSchema.Type,
  signal?: AbortSignal,
) {
  const input = Schema.decodeUnknownSync(PromotionRejectRequestSchema, {
    onExcessProperty: "error",
  })(request);
  const mutation = await mutateOwner(
    facade,
    {
      ...input,
      payload: { operation: "promotion-reject", ...input },
      change: (work) => {
        const proposal = selectPromotion(work, input.id);
        if (proposal.status !== "proposed" && proposal.status !== "rejected")
          throw new FrameworkError(
            "VALIDATION_ERROR",
            "A started promotion cannot be rejected retroactively; reconcile its durable receipt before proposing a new scoped change.",
          );
        return {
          object: {
            ...work,
            promotions: (work.promotions ?? []).map((item) =>
              item.id === input.id
                ? { ...item, status: "rejected", rejection: input.reason }
                : item,
            ),
          },
        };
      },
    },
    signal,
  );
  return {
    status: "rejected",
    ownerId: input.ownerId,
    id: input.id,
    receipt: mutation.receipt,
    targetUnchanged: true,
  };
}
