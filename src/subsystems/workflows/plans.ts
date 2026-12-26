import path from "node:path";
import { Schema } from "effect";
import { FrameworkError } from "../../lib/errors.ts";
import { ObjectRegistry } from "../../lib/registry.ts";
import type { ObjectFacade, StoredObject } from "../../lib/types.ts";
import { dependencyTargetIds, guardProgressRelations } from "../progress/dependencies.ts";
import type { WorkItem } from "../progress/schemas.ts";
import { fsWorkItemDependency } from "../progress/schemas.ts";
import { completeWorkItem } from "../progress/source.ts";
import { assertWorkflowClaim, mutateWorkflow } from "./mutations.ts";
import { inspectPlanRelations } from "./plan-relations.ts";
import { loadPlanWorkItems } from "./plan-work-items.ts";
import {
  assertReceiptMatches,
  bindCompositeRequest,
  errorFinding,
  mutateOwner,
  operationRequestId,
  type PublicationExecutionOptions,
  readOptional,
  reconcileReceipt,
  scanWorkItems,
  sourceRevision,
  workflowDigest,
} from "./publication.ts";
import { guardIntentReferences, inspectIntentReferences, withIntentRefs } from "./traceability.ts";
import { withAcceptanceItems } from "./verification.ts";
import type {
  PlanContract,
  PlanTask,
  Publication,
  WorkflowFinding,
  WorkflowReceipt,
  WorkflowSourceRevision,
} from "./workflow-record-schemas.ts";
import {
  type PlanAuditRequest,
  PlanAuditRequestSchema,
  type PlanPreviewRequest,
  PlanPreviewRequestSchema,
  type PlanPublishRequest,
  PlanPublishRequestSchema,
  type PlanResumeRequest,
  PlanResumeRequestSchema,
} from "./workflow-requests.ts";

function planFinding(
  ownerId: string,
  code: string,
  message: string,
  field = "publications",
  severity: WorkflowFinding["severity"] = "error",
): WorkflowFinding {
  return {
    code,
    message,
    repairOwner: { type: "work_item", id: ownerId },
    field,
    category: "structural",
    severity,
  };
}

export function orderPlanTasks(plan: PlanContract, ownerId: string) {
  return orderIndexedTasks(plan, ownerId, indexPlanTasks(plan));
}

function indexPlanTasks(plan: PlanContract) {
  return new Map(plan.tasks.map((task) => [task.correlationId, task]));
}

function orderIndexedTasks(
  plan: PlanContract,
  ownerId: string,
  byCorrelation: ReadonlyMap<string, PlanTask>,
) {
  const findings: WorkflowFinding[] = [];
  if (byCorrelation.size !== plan.tasks.length)
    findings.push(
      planFinding(
        ownerId,
        "DUPLICATE_CORRELATION",
        "Every task needs a distinct stable correlation id.",
      ),
    );
  if (new Set(plan.tasks.map((task) => task.id.toLowerCase())).size !== plan.tasks.length)
    findings.push(
      planFinding(ownerId, "DUPLICATE_OWNER", "Several tasks target the same work-item identity."),
    );
  const outcomeKeys = plan.tasks.flatMap((task) =>
    task.outcomeKey === undefined ? [] : [task.outcomeKey],
  );
  if (new Set(outcomeKeys).size !== outcomeKeys.length)
    findings.push(
      planFinding(
        ownerId,
        "DUPLICATE_OWNER",
        "Several tasks claim the same explicit canonical outcomeKey.",
      ),
    );
  const ordered: string[] = [];
  const active = new Set<string>();
  const visited = new Set<string>();
  const trail: string[] = [];
  const visit = (correlation: string) => {
    if (active.has(correlation)) {
      findings.push(
        planFinding(
          ownerId,
          "CYCLE",
          `Plan dependency cycle: ${[...trail, correlation].join(" -> ")}.`,
        ),
      );
      return;
    }
    if (visited.has(correlation)) return;
    const task = byCorrelation.get(correlation);
    if (!task) {
      findings.push(
        planFinding(
          ownerId,
          "MISSING_CORRELATION",
          `No plan task owns dependency correlation ${correlation}.`,
        ),
      );
      return;
    }
    active.add(correlation);
    trail.push(correlation);
    for (const dependency of task.dependencies) visit(dependency);
    trail.pop();
    active.delete(correlation);
    visited.add(correlation);
    ordered.push(correlation);
  };
  for (const task of plan.tasks) visit(task.correlationId);
  return { ordered, findings };
}

function taskDependencies(byCorrelation: ReadonlyMap<string, PlanTask>, task: PlanTask): string[] {
  return [
    ...new Set([
      ...task.dependencies.map((correlation) => {
        const dependency = byCorrelation.get(correlation);
        if (!dependency)
          throw new FrameworkError(
            "VALIDATION_ERROR",
            "An internal plan dependency has no task owner.",
          );
        return dependency.id.toLowerCase();
      }),
      ...task.externalDependencies.map((id) => id.toLowerCase()),
    ]),
  ];
}

function taskRelations(
  ownerId: string,
  task: PlanTask,
  byCorrelation: ReadonlyMap<string, PlanTask>,
): WorkItem["relations"] {
  return {
    parent: ownerId,
    dependencies: taskDependencies(byCorrelation, task).map(fsWorkItemDependency),
  };
}

function selectPublication(work: WorkItem, id: string): Publication {
  const publication = work.publications?.find((entry) => entry.id === id);
  if (!publication)
    throw new FrameworkError(
      "NOT_FOUND",
      "The publication manifest is missing from its owning work item.",
    );
  const byCorrelation = indexPlanTasks(publication.plan);
  const order = orderIndexedTasks(publication.plan, work.id, byCorrelation);
  if (
    publication.id !== publication.plan.id ||
    publication.fingerprint !== workflowDigest(publication.plan) ||
    order.findings.length > 0 ||
    workflowDigest(publication.order) !== workflowDigest(order.ordered)
  )
    throw new FrameworkError(
      "SOURCE_CONFLICT",
      "The stored publication must retain its exact plan fingerprint and complete dependency order.",
    );
  if (
    new Set(publication.receipts.map((entry) => entry.stepId)).size !== publication.receipts.length
  )
    throw new FrameworkError("SOURCE_CONFLICT", "Publication step receipts must be unique.");
  if (
    publication.state === "published" &&
    publication.receipts.length !== publication.plan.tasks.length
  )
    throw new FrameworkError(
      "SOURCE_CONFLICT",
      "A published manifest must account for every accepted task with its own receipt.",
    );
  for (const entry of publication.receipts) {
    const task = byCorrelation.get(entry.stepId);
    if (!task)
      throw new FrameworkError(
        "SOURCE_CONFLICT",
        "A receipt names a step outside its publication contract.",
      );
    const operation = {
      ownerId: work.id,
      publicationId: publication.id,
      fingerprint: publication.fingerprint,
      correlationId: task.correlationId,
    };
    assertReceiptMatches(entry.receipt, {
      requestId: operationRequestId("plan-task", operation),
      type: "work_item",
      id: task.id.toLowerCase(),
      payload: { operation: "plan-task", ...operation, task },
      ...(task.expectedChecksum === undefined ? {} : { expectedChecksum: task.expectedChecksum }),
    });
  }
  return publication;
}

/** Only the canonical planner supplies decomposition. This function checks and orders its contract. */
export async function previewPlan(
  facade: ObjectFacade,
  request: PlanPreviewRequest,
  signal?: AbortSignal,
) {
  const input = Schema.decodeUnknownSync(PlanPreviewRequestSchema, { onExcessProperty: "error" })(
    request,
  );
  const owner = completeWorkItem(await facade.get("work_item", input.ownerId, signal));
  return inspectPlan(facade, { owner, plan: input.plan }, signal);
}

async function inspectPlan(
  facade: ObjectFacade,
  { owner, plan }: { readonly owner: StoredObject<WorkItem>; readonly plan: PlanContract },
  signal?: AbortSignal,
) {
  const ownerId = owner.object.id;
  const byCorrelation = indexPlanTasks(plan);
  const order = orderIndexedTasks(plan, ownerId, byCorrelation);
  const findings = [...order.findings];
  if (owner.object.task)
    findings.push(
      planFinding(
        owner.object.id,
        "TASK_QUEUED_PLAN_UNSUPPORTED",
        "This plan protocol publishes unqueued work items. Use tasks_create for subtasks in the owner's queue; queued plan publication is not yet supported.",
      ),
    );
  const sources = new Map<string, WorkflowSourceRevision>();
  const recordSource = (revision: WorkflowSourceRevision) => {
    sources.set(`${revision.type}:${revision.id}`, revision);
  };
  recordSource(sourceRevision(owner));
  const inventory = await loadPlanWorkItems(facade, signal).catch((error: unknown) => {
    signal?.throwIfAborted();
    findings.push(errorFinding(error, "work_item", ownerId, "relations"));
    return undefined;
  });
  if (inventory) {
    try {
      const observedOwner = inventory.get(ownerId)?.revision;
      if (observedOwner?.checksum !== owner.checksum || observedOwner.path !== owner.path)
        findings.push(
          planFinding(ownerId, "CHECKSUM_CONFLICT", "The phase changed during plan preflight."),
        );
    } catch (error) {
      findings.push(errorFinding(error, "work_item", ownerId, "relations"));
    }
  }
  const proposedIds = new Set(plan.tasks.map((task) => task.id.toLowerCase()));
  const implementsCriterion = new Set<string>();
  const createTargets = new Set<string>();
  for (const task of plan.tasks) {
    signal?.throwIfAborted();
    if (task.id.toLowerCase() === owner.object.id)
      findings.push(
        planFinding(
          owner.object.id,
          "OWNER_CYCLE",
          "A phase cannot publish itself as its own child.",
        ),
      );
    if (
      new Set(task.dependencies).size !== task.dependencies.length ||
      new Set(task.externalDependencies.map((id) => id.toLowerCase())).size !==
        task.externalDependencies.length
    )
      findings.push(
        planFinding(
          task.id,
          "DUPLICATE_DEPENDENCY",
          "Dependency identities must be unique.",
          "relations.dependencies",
        ),
      );
    if (task.externalDependencies.some((id) => proposedIds.has(id.toLowerCase())))
      findings.push(
        planFinding(
          task.id,
          "INTERNAL_DEPENDENCY_AS_EXTERNAL",
          "Use a correlation dependency for another task in this publication.",
          "relations.dependencies",
        ),
      );
    if (
      task.acceptanceItems &&
      workflowDigest(task.acceptanceItems.map((item) => item.text)) !==
        workflowDigest(task.acceptance)
    )
      findings.push(
        planFinding(
          task.id,
          "ACCEPTANCE_MISMATCH",
          "Stable acceptance items must describe exactly the task's supplied acceptance text.",
          "acceptanceItems",
        ),
      );
    try {
      const current = inventory?.get(task.id.toLowerCase());
      if (current) {
        if (current.object.task)
          findings.push(
            planFinding(
              task.id,
              "TASK_QUEUED_PLAN_UNSUPPORTED",
              "Revise queued tasks through the task tools; this plan protocol cannot preserve their queue hierarchy.",
            ),
          );
        recordSource(current.revision);
        if (task.expectedChecksum !== current.revision.checksum)
          findings.push(
            planFinding(
              task.id,
              "CHECKSUM_CONFLICT",
              "Revising an existing task requires its current expectedChecksum.",
            ),
          );
        if (!task.revisionNote)
          findings.push(
            planFinding(
              task.id,
              "REVISION_NOTE_REQUIRED",
              "Revising an existing task requires a revisionNote explaining its contract change.",
            ),
          );
        if (
          current.object.acceptanceItems &&
          !task.acceptanceItems &&
          workflowDigest(current.object.acceptance) !== workflowDigest(task.acceptance)
        )
          findings.push(
            planFinding(
              task.id,
              "ACCEPTANCE_IDENTITY_REQUIRED",
              "Revise the existing stable acceptance item identities explicitly.",
              "acceptanceItems",
            ),
          );
      } else if (inventory) {
        if (task.expectedChecksum)
          findings.push(
            planFinding(
              task.id,
              "NOT_FOUND",
              "A revision checksum was supplied for a missing task.",
            ),
          );
        else createTargets.add(task.id.toLowerCase());
      }
    } catch (error) {
      signal?.throwIfAborted();
      findings.push(errorFinding(error, "work_item", task.id));
    }
    const references = await inspectIntentReferences(facade, task.intentRefs ?? [], signal);
    for (const finding of references.findings)
      findings.push(planFinding(task.id, finding.code, finding.message, "intentRefs"));
    for (const reference of task.intentRefs ?? [])
      if (reference.role === "implements")
        implementsCriterion.add(`${reference.target.type}:${reference.target.id.toLowerCase()}`);
  }
  if (inventory && order.findings.length === 0 && !proposedIds.has(ownerId)) {
    const steps = order.ordered.flatMap((correlationId) => {
      const task = byCorrelation.get(correlationId);
      if (!task) return [];
      const id = task.id.toLowerCase();
      return [
        {
          correlationId,
          id,
          relations: taskRelations(ownerId, task, byCorrelation),
          creates: createTargets.has(id),
        },
      ];
    });
    const graph = inspectPlanRelations({ steps, inventory }, signal);
    for (const work of graph.observed) recordSource(work.revision);
    findings.push(...graph.findings);
  }
  for (const criterion of plan.requiredCriteria) {
    try {
      const current = await readOptional(facade, criterion.type, criterion.id, signal);
      if (!current)
        findings.push(
          planFinding(
            owner.object.id,
            "UNRESOLVED_CRITERION",
            `Required criterion ${criterion.type}:${criterion.id} is missing.`,
          ),
        );
      else recordSource(sourceRevision(current));
    } catch (error) {
      signal?.throwIfAborted();
      findings.push(errorFinding(error, criterion.type, criterion.id));
    }
    if (!implementsCriterion.has(`${criterion.type}:${criterion.id.toLowerCase()}`))
      findings.push(
        planFinding(
          owner.object.id,
          "UNCOVERED_CRITERION",
          `No implementing task references required criterion ${criterion.type}:${criterion.id}.`,
          "publications",
          "warning",
        ),
      );
  }
  return {
    valid: !findings.some((finding) => finding.severity === "error"),
    readOnly: true,
    owner: sourceRevision(owner),
    fingerprint: workflowDigest(plan),
    order: order.ordered,
    tasks: order.ordered.flatMap((correlation) => {
      const task = byCorrelation.get(correlation);
      return task
        ? [
            {
              correlationId: correlation,
              id: task.id.toLowerCase(),
              operation: task.expectedChecksum ? "revise" : "create",
            },
          ]
        : [];
    }),
    findings,
    sources: [...sources.values()],
    consistency:
      "Independent source reads; apply revalidates each guarded target. Preview does not start implementation.",
  };
}

function renderParentIndex(
  body: string,
  parent: StoredObject<WorkItem>,
  plan: PlanContract,
  directory: string,
): string {
  const marker = workflowDigest(plan.id).slice(0, 24);
  const start = `<!-- structree-publication:${marker}:start -->`;
  const end = `<!-- structree-publication:${marker}:end -->`;
  const section = [
    start,
    `## ${plan.title}: task reports`,
    "",
    `Accepted baseline: ${plan.baseline}`,
    "",
    "Live state and evidence remain in each linked work item. This phase retains its own independent acceptance gate.",
    "",
    ...plan.tasks.map(
      (task) =>
        `- [${task.id.toLowerCase()}](${path.posix.relative(path.posix.dirname(parent.path), `${directory}/${task.id.toLowerCase()}.md`)}) — ${task.title}`,
    ),
    end,
  ].join("\n");
  const from = body.indexOf(start);
  if (from < 0) return `${body.trimEnd()}\n\n${section}\n`.trimStart();
  const until = body.indexOf(end, from);
  if (until < 0)
    throw new FrameworkError(
      "SOURCE_CONFLICT",
      "The existing generated publication index is incomplete; repair its boundary before replacing it.",
    );
  return `${body.slice(0, from)}${section}${body.slice(until + end.length)}`;
}

async function publishTask(
  facade: ObjectFacade,
  owner: StoredObject<WorkItem>,
  publication: Publication,
  { task, relations }: { readonly task: PlanTask; readonly relations: WorkItem["relations"] },
  signal?: AbortSignal,
  claimToken?: string,
  ownerClaimToken?: string,
) {
  const identity = {
    ownerId: owner.object.id,
    publicationId: publication.id,
    fingerprint: publication.fingerprint,
    correlationId: task.correlationId,
  };
  return mutateWorkflow(
    facade,
    {
      requestId: operationRequestId("plan-task", identity),
      type: "work_item",
      id: task.id.toLowerCase(),
      payload: { operation: "plan-task", ...identity, task },
      ...(task.expectedChecksum === undefined ? {} : { expectedChecksum: task.expectedChecksum }),
      ...(claimToken === undefined ? {} : { claimToken }),
      change: async (current) => {
        const latestOwner = completeWorkItem(
          await facade.get("work_item", owner.object.id, signal),
        );
        assertWorkflowClaim(facade, latestOwner, ownerClaimToken);
        const latestManifest = selectPublication(latestOwner.object, publication.id);
        if (
          latestManifest.fingerprint !== publication.fingerprint ||
          workflowDigest(latestManifest.plan) !== publication.fingerprint
        )
          throw new FrameworkError(
            "SOURCE_CONFLICT",
            "The accepted plan contract changed before its next task write.",
          );
        if (current && task.expectedChecksum === undefined)
          throw new FrameworkError(
            "ALREADY_EXISTS",
            "A work item already owns this task id without the publication receipt. Do not recreate or overwrite it.",
          );
        if (!current && task.expectedChecksum)
          throw new FrameworkError(
            "NOT_FOUND",
            "The existing task selected for revision is missing.",
          );
        const now = new Date();
        const base: WorkItem = current
          ? completeWorkItem(current).object
          : {
              id: task.id.toLowerCase(),
              name: task.id.toLowerCase(),
              title: task.title,
              description: task.outcome,
              createdAt: now,
              updatedAt: now,
              retiredAt: null,
              tags: {},
              metadata: {},
              outcome: task.outcome,
              acceptance: task.acceptance,
              status: "planned",
              nextAction: `Begin: ${task.title}`,
              blockers: [],
              verification: { state: "pending" },
              checkpoints: [],
              relations: { parent: owner.object.id, dependencies: [] },
            };
        if (current && !task.revisionNote)
          throw new FrameworkError(
            "VALIDATION_ERROR",
            "A task revision requires its explicit revision note.",
          );
        if (
          base.acceptanceItems &&
          !task.acceptanceItems &&
          workflowDigest(base.acceptance) !== workflowDigest(task.acceptance)
        )
          throw new FrameworkError(
            "ACCEPTANCE_IDENTITY_REQUIRED",
            "Preserve stable acceptance identities when revising their text.",
          );
        let candidate: WorkItem = {
          ...base,
          title: task.title,
          outcome: task.outcome,
          acceptance: task.acceptance,
          updatedAt: now,
          ...(task.owner === undefined ? {} : { owner: task.owner }),
          ...(task.outcomeKey === undefined ? {} : { outcomeKey: task.outcomeKey }),
          relations,
          checkpoints: current
            ? [
                ...base.checkpoints,
                {
                  id: operationRequestId("plan-revision", identity),
                  note: task.revisionNote ?? "Plan contract revised.",
                  recordedAt: now.toISOString(),
                  verificationState: base.verification.state,
                },
              ]
            : base.checkpoints,
        };
        if (task.acceptanceItems)
          candidate = withAcceptanceItems(candidate, task.acceptanceItems, "revise");
        if (task.intentRefs) candidate = withIntentRefs(candidate, task.intentRefs);
        await guardIntentReferences(facade, candidate.intentRefs ?? [], signal);
        const body = [
          task.body.trimEnd(),
          "",
          "## Verification contract",
          "",
          ...task.verification.map((check) => `- ${check}`),
          "",
          "These are planned checks, not execution results.",
          "",
          `Publication: ${publication.id}; correlation: ${task.correlationId}; [owning phase](${path.posix.relative(new ObjectRegistry(facade.definitions).get("work_item").directory, owner.path).split("/").map(encodeURIComponent).join("/")}).`,
          "",
        ]
          .join("\n")
          .trimStart();
        await guardProgressRelations(
          facade,
          {
            type: "work_item",
            object: candidate,
            body,
            path: current?.path ?? "",
            checksum: current?.checksum ?? "",
          },
          signal,
        );
        new ObjectRegistry(facade.definitions).decode("work_item", candidate);
        return { object: candidate, body };
      },
    },
    signal,
  );
}

async function recordPublicationReceipt(
  facade: ObjectFacade,
  request: PlanResumeRequest,
  publication: Publication,
  stepId: string,
  receipt: WorkflowReceipt,
  signal?: AbortSignal,
) {
  const identity = {
    ownerId: request.ownerId.toLowerCase(),
    publicationId: publication.id,
    fingerprint: publication.fingerprint,
    stepId,
    receipt,
  };
  return mutateOwner(
    facade,
    {
      ownerId: request.ownerId.toLowerCase(),
      requestId: operationRequestId("plan-receipt", identity),
      payload: { operation: "plan-receipt", ...identity },
      ...(request.claimToken === undefined ? {} : { claimToken: request.claimToken }),
      change: (work) => {
        const current = selectPublication(work, publication.id);
        if (current.fingerprint !== publication.fingerprint)
          throw new FrameworkError(
            "SOURCE_CONFLICT",
            "The accepted publication contract changed during recovery.",
          );
        const existing = current.receipts.find((entry) => entry.stepId === stepId);
        if (existing && workflowDigest(existing.receipt) !== workflowDigest(receipt))
          throw new FrameworkError(
            "SOURCE_CONFLICT",
            "A publication step has conflicting receipts.",
          );
        const updated: Publication = {
          ...current,
          receipts: existing ? current.receipts : [...current.receipts, { stepId, receipt }],
        };
        return {
          object: {
            ...work,
            publications: (work.publications ?? []).map((entry) =>
              entry.id === publication.id ? updated : entry,
            ),
          },
        };
      },
    },
    signal,
  );
}

async function setPublicationState(
  facade: ObjectFacade,
  request: PlanResumeRequest,
  state: Publication["state"],
  signal?: AbortSignal,
  expectedFingerprint?: string,
) {
  const source = completeWorkItem(await facade.get("work_item", request.ownerId, signal));
  const publication = selectPublication(source.object, request.id);
  if (expectedFingerprint !== undefined && publication.fingerprint !== expectedFingerprint)
    throw new FrameworkError(
      "SOURCE_CONFLICT",
      "The accepted publication changed before its state could be reconciled.",
    );
  const identity = {
    ownerId: request.ownerId.toLowerCase(),
    id: request.id,
    fingerprint: publication.fingerprint,
    state,
    receipts: publication.receipts,
  };
  return mutateOwner(
    facade,
    {
      ownerId: request.ownerId.toLowerCase(),
      requestId: operationRequestId("plan-state", identity),
      payload: { operation: "plan-state", ...identity },
      ...(request.claimToken === undefined ? {} : { claimToken: request.claimToken }),
      change: (work) => {
        const current = selectPublication(work, request.id);
        if (
          current.fingerprint !== publication.fingerprint ||
          (state === "published" && current.receipts.length !== current.plan.tasks.length)
        )
          throw new FrameworkError(
            "SOURCE_CONFLICT",
            "Publication completion requires the unchanged accepted plan and a receipt for every task.",
          );
        return {
          object: {
            ...work,
            publications: (work.publications ?? []).map((entry) =>
              entry.id === request.id
                ? {
                    ...entry,
                    state: current.state === "published" ? "published" : state,
                  }
                : entry,
            ),
          },
        };
      },
    },
    signal,
  );
}

export async function inspectPublication(
  facade: ObjectFacade,
  request: { readonly ownerId: string; readonly id: string },
  signal?: AbortSignal,
) {
  const source = completeWorkItem(await facade.get("work_item", request.ownerId, signal));
  const publication = selectPublication(source.object, request.id);
  const reconciled = [];
  for (const entry of publication.receipts)
    reconciled.push({
      stepId: entry.stepId,
      ...(await reconcileReceipt(facade, entry.receipt, signal)),
    });
  const savedSteps = new Set(publication.receipts.map((receipt) => receipt.stepId));
  const pending = publication.plan.tasks.filter((task) => !savedSteps.has(task.correlationId));
  const unreceiptedSources = [];
  for (const task of pending) {
    try {
      const actual = await readOptional(facade, "work_item", task.id, signal);
      if (actual)
        unreceiptedSources.push({
          stepId: task.correlationId,
          ...sourceRevision(actual),
          state: "receipt-unreconciled",
        });
    } catch (error) {
      signal?.throwIfAborted();
      unreceiptedSources.push({
        stepId: task.correlationId,
        id: task.id,
        state: "unresolved",
        diagnostic: errorFinding(error, "work_item", task.id),
      });
    }
  }
  const unresolved = reconciled.some((entry) => entry.state === "unresolved");
  return {
    owner: sourceRevision(source),
    id: publication.id,
    fingerprint: publication.fingerprint,
    state: pending.length === 0 && !unresolved ? "published" : "partial",
    manifestState: publication.state,
    savedIds: reconciled.filter((entry) => entry.state !== "unresolved").map((entry) => entry.id),
    pending: pending.map((task) => ({ stepId: task.correlationId, id: task.id })),
    receipts: publication.receipts,
    sources: reconciled,
    unreceiptedSources,
    changedAfterPublication: reconciled
      .filter((entry) => entry.state === "changed-after-publication")
      .map((entry) => entry.id),
    recovery:
      "Resume the same publication id. Successful source writes are reconciled through durable step receipts; unresolved or subsequently changed sources are never overwritten automatically.",
    semantics:
      "The manifest tracks publication recovery, not task execution status. Work-item sources remain authoritative for live work.",
  };
}

export async function resumePlan(
  facade: ObjectFacade,
  request: PlanResumeRequest,
  signal?: AbortSignal,
  options: PublicationExecutionOptions = {},
) {
  const input = Schema.decodeUnknownSync(PlanResumeRequestSchema, { onExcessProperty: "error" })(
    request,
  );
  const owner = completeWorkItem(await facade.get("work_item", input.ownerId, signal));
  const publication = selectPublication(owner.object, input.id);
  await bindCompositeRequest(facade, "plan-resume", input, signal, publication.fingerprint);
  return runPublication(facade, input, signal, options, publication.fingerprint);
}

async function runPublication(
  facade: ObjectFacade,
  input: PlanResumeRequest,
  signal?: AbortSignal,
  options: PublicationExecutionOptions = {},
  acceptedFingerprint?: string,
) {
  const owner = completeWorkItem(await facade.get("work_item", input.ownerId, signal));
  const publication = selectPublication(owner.object, input.id);
  if (acceptedFingerprint !== undefined && publication.fingerprint !== acceptedFingerprint)
    throw new FrameworkError(
      "SOURCE_CONFLICT",
      "The publication contract differs from the one accepted by this composite request.",
    );
  const byCorrelation = indexPlanTasks(publication.plan);
  const savedSteps = new Set(publication.receipts.map((receipt) => receipt.stepId));
  try {
    for (const stepId of publication.order) {
      signal?.throwIfAborted();
      const task = byCorrelation.get(stepId);
      if (!task)
        throw new FrameworkError(
          "SOURCE_CONFLICT",
          "The publication order names an absent task contract.",
        );
      if (savedSteps.has(stepId)) continue;
      const claim = input.targetClaims?.find(
        (entry) => entry.type === "work_item" && entry.id.toLowerCase() === task.id.toLowerCase(),
      )?.claimToken;
      const mutation = await publishTask(
        facade,
        owner,
        publication,
        { task, relations: taskRelations(owner.object.id, task, byCorrelation) },
        signal,
        claim,
        input.claimToken,
      );
      await options.afterWrite?.({
        kind: "target",
        operationId: publication.id,
        targetId: task.id,
      });
      await recordPublicationReceipt(facade, input, publication, stepId, mutation.receipt, signal);
      await options.afterWrite?.({
        kind: "receipt",
        operationId: publication.id,
        targetId: task.id,
      });
    }
    await setPublicationState(facade, input, "published", signal, publication.fingerprint);
    await options.afterWrite?.({
      kind: "complete",
      operationId: publication.id,
      targetId: input.ownerId,
    });
  } catch (error) {
    try {
      await setPublicationState(facade, input, "partial", signal, publication.fingerprint);
    } catch {
      // Recovery receipts live beside the sources, so a failed manifest update cannot justify replaying blindly.
    }
    return {
      ...(await inspectPublication(facade, input, signal)),
      diagnostic: errorFinding(error, "work_item", input.ownerId, "publications"),
    };
  }
  return inspectPublication(facade, input, signal);
}

export async function publishPlan(
  facade: ObjectFacade,
  request: PlanPublishRequest,
  signal?: AbortSignal,
  options: PublicationExecutionOptions = {},
) {
  const input = Schema.decodeUnknownSync(PlanPublishRequestSchema, { onExcessProperty: "error" })(
    request,
  );
  let source = completeWorkItem(await facade.get("work_item", input.ownerId, signal));
  const fingerprint = workflowDigest(input.plan);
  const existing = source.object.publications?.find((entry) => entry.id === input.plan.id);
  const resume: PlanResumeRequest = {
    ownerId: input.ownerId,
    id: input.plan.id,
    requestId: input.requestId,
    ...(input.claimToken === undefined ? {} : { claimToken: input.claimToken }),
    ...(input.targetClaims === undefined ? {} : { targetClaims: input.targetClaims }),
  };
  if (existing) {
    if (existing.fingerprint !== fingerprint)
      throw new FrameworkError(
        "IDEMPOTENCY_CONFLICT",
        "This publication id already identifies a different accepted plan.",
      );
    await bindCompositeRequest(facade, "plan-publish", input, signal);
    return runPublication(facade, resume, signal, options, fingerprint);
  }
  const preflight = async (owner: StoredObject<WorkItem>) => {
    const preview = await inspectPlan(facade, { owner, plan: input.plan }, signal);
    if (!preview.valid)
      throw new FrameworkError(
        "PLAN_INVALID",
        "The canonical decomposition failed read-only validation.",
        { findings: preview.findings },
      );
    return preview;
  };
  let preview = await preflight(source);
  // A new rejected plan does not reserve a request id. Binding uses an owner mutation
  // to record the receipt and can reserialize its Markdown even when logically unchanged.
  const binding = await bindCompositeRequest(facade, "plan-publish", input, signal);
  if (binding.receipt.checksum !== source.checksum) {
    // Binding may normalize the owner, or return a historical receipt. Validate the
    // actual baseline before using its checksum for the manifest write.
    const latest = completeWorkItem(await facade.get("work_item", input.ownerId, signal));
    if (latest.object.publications?.some((entry) => entry.id === input.plan.id))
      return runPublication(facade, resume, signal, options, fingerprint);
    if (latest.checksum !== source.checksum || latest.path !== source.path)
      preview = await preflight(latest);
    source = latest;
  }
  const identity = { ownerId: input.ownerId.toLowerCase(), fingerprint, plan: input.plan };
  const directory = new ObjectRegistry(facade.definitions).get("work_item").directory;
  await mutateOwner(
    facade,
    {
      ownerId: input.ownerId,
      requestId: operationRequestId("plan-manifest", identity),
      payload: { operation: "plan-manifest", ...identity },
      expectedChecksum: source.checksum,
      ...(input.claimToken === undefined ? {} : { claimToken: input.claimToken }),
      change: (work, stored) => {
        if (work.publications?.some((entry) => entry.id === input.plan.id))
          throw new FrameworkError(
            "ALREADY_EXISTS",
            "The publication was captured concurrently; resume its existing manifest.",
          );
        const publication: Publication = {
          id: input.plan.id,
          fingerprint,
          createdAt: new Date().toISOString(),
          plan: input.plan,
          order: preview.order,
          state: "publishing",
          receipts: [],
        };
        return {
          object: { ...work, publications: [...(work.publications ?? []), publication] },
          body: renderParentIndex(stored.body, stored, input.plan, directory),
        };
      },
    },
    signal,
  );
  try {
    await options.afterWrite?.({
      kind: "manifest",
      operationId: input.plan.id,
      targetId: input.ownerId,
    });
  } catch (error) {
    return {
      ...(await inspectPublication(facade, resume, signal)),
      diagnostic: errorFinding(error, "work_item", input.ownerId, "publications"),
    };
  }
  return runPublication(facade, resume, signal, options, fingerprint);
}

export async function auditPlan(
  facade: ObjectFacade,
  request: PlanAuditRequest,
  signal?: AbortSignal,
) {
  const input = Schema.decodeUnknownSync(PlanAuditRequestSchema, { onExcessProperty: "error" })(
    request,
  );
  const owner = completeWorkItem(await facade.get("work_item", input.ownerId, signal));
  const publication =
    input.id === undefined ? undefined : selectPublication(owner.object, input.id);
  const byCorrelation = publication === undefined ? undefined : indexPlanTasks(publication.plan);
  const proposedById =
    publication && new Map(publication.plan.tasks.map((task) => [task.id.toLowerCase(), task]));
  const scanned = await scanWorkItems(facade, input.maxScan ?? 200, signal);
  const findings: WorkflowFinding[] = [...scanned.findings];
  const relevant = scanned.work.filter((source) =>
    proposedById
      ? proposedById.has(source.object.id)
      : source.object.relations.parent === owner.object.id,
  );
  const required = input.requiredCriteria ?? publication?.plan.requiredCriteria ?? [];
  const sources = [sourceRevision(owner), ...relevant.map(sourceRevision)];
  for (const criterion of required) {
    try {
      const current = await readOptional(facade, criterion.type, criterion.id, signal);
      if (!current)
        throw new FrameworkError("NOT_FOUND", "The required criterion source is missing.");
      sources.push(sourceRevision(current));
    } catch (error) {
      signal?.throwIfAborted();
      findings.push(errorFinding(error, criterion.type, criterion.id));
    }
    if (
      !relevant.some((source) =>
        source.object.intentRefs?.some(
          (ref) =>
            ref.role === "implements" &&
            ref.target.type === criterion.type &&
            ref.target.id.toLowerCase() === criterion.id.toLowerCase(),
        ),
      )
    )
      findings.push(
        planFinding(
          owner.object.id,
          scanned.complete ? "UNCOVERED_CRITERION" : "COVERAGE_INDETERMINATE",
          `No observed implementing task covers ${criterion.type}:${criterion.id}.`,
          "publications",
          scanned.complete ? "error" : "warning",
        ),
      );
  }
  const ownersByOutcome = new Map<string, string[]>();
  for (const source of scanned.work) {
    const item = source.object;
    if (
      item.outcomeKey &&
      !["completed", "cancelled"].includes(item.status) &&
      item.retiredAt === null
    ) {
      const owners = ownersByOutcome.get(item.outcomeKey) ?? [];
      owners.push(item.id);
      ownersByOutcome.set(item.outcomeKey, owners);
    }
  }
  for (const [key, owners] of ownersByOutcome)
    if (owners.length > 1)
      findings.push(
        planFinding(
          owner.object.id,
          "DUPLICATE_OWNER",
          `Canonical outcome ${key} has multiple live owners: ${owners.join(", ")}.`,
          "outcomeKey",
        ),
      );
  const byId = new Map(scanned.work.map((source) => [source.object.id, source.object]));
  const active = new Set<string>();
  const visited = new Set<string>();
  const visit = (id: string, trail: readonly string[]) => {
    if (active.has(id)) {
      findings.push(
        planFinding(
          id,
          "CYCLE",
          `Observed dependency cycle: ${[...trail, id].join(" -> ")}.`,
          "relations.dependencies",
        ),
      );
      return;
    }
    if (visited.has(id)) return;
    const item = byId.get(id);
    if (!item) return;
    active.add(id);
    for (const target of dependencyTargetIds(item.relations.dependencies))
      visit(target, [...trail, id]);
    active.delete(id);
    visited.add(id);
  };
  for (const source of relevant) {
    const item = source.object;
    visit(item.id, []);
    if (!(item.intentRefs?.length || item.outcomeKey))
      findings.push(
        planFinding(
          item.id,
          "ORPHAN_OUTCOME",
          "The outcome has no explicit canonical outcome key or typed intent reference; link its requirement or explain its independent ownership.",
          "intentRefs",
          "warning",
        ),
      );
    const inspected = await inspectIntentReferences(facade, item.intentRefs ?? [], signal);
    for (const finding of inspected.findings)
      findings.push(planFinding(item.id, finding.code, finding.message, "intentRefs"));
    const task = proposedById?.get(item.id);
    if (byCorrelation && task) {
      const declared = taskDependencies(byCorrelation, task);
      for (const target of dependencyTargetIds(item.relations.dependencies))
        if (!declared.includes(target))
          findings.push(
            planFinding(
              item.id,
              "UNDECLARED_DEPENDENCY",
              `Source depends on ${target}, which is absent from the accepted decomposition.`,
              "relations.dependencies",
            ),
          );
      for (const target of declared)
        if (!dependencyTargetIds(item.relations.dependencies).includes(target))
          findings.push(
            planFinding(
              item.id,
              "DEPENDENCY_MISSING",
              `Accepted dependency ${target} is absent from its owning task.`,
              "relations.dependencies",
            ),
          );
    }
    for (const target of dependencyTargetIds(item.relations.dependencies))
      if (!byId.has(target))
        findings.push(
          planFinding(
            item.id,
            "DEPENDENCY_UNRESOLVED",
            `Dependency ${target} is missing, unreadable, or outside this bounded source scan.`,
            "relations.dependencies",
            "warning",
          ),
        );
  }
  for (const candidate of input.candidateContradictions ?? [])
    findings.push({
      code: "CANDIDATE_CONTRADICTION",
      message: candidate.description,
      repairOwner: candidate.repairOwner,
      ...(candidate.field === undefined ? {} : { field: candidate.field }),
      category: "candidate-semantic",
      severity: "warning",
    });
  return {
    owner: sourceRevision(owner),
    findings,
    sources,
    source: {
      observed: scanned.observed,
      complete: scanned.complete,
      truncated: scanned.truncated,
      continuation: scanned.continuation,
      snapshot: false,
    },
    semantics:
      "Structural findings inspect declared identities, edges and owners. Candidate semantic contradictions are caller-authored hypotheses. Neither category establishes implementation acceptance.",
  };
}
