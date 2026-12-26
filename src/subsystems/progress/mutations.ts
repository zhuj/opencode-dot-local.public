import { randomUUID } from "node:crypto";
import { Schema } from "effect";
import { CreationNameSchema } from "../../creation-name.ts";
import { FrameworkError } from "../../lib/errors.ts";
import type { ObjectMutationResult } from "../../lib/mutation-types.ts";
import { mutationFingerprint } from "../../lib/mutations.ts";
import type { ObjectFacade, StoredObject } from "../../lib/types.ts";
import { mutateWorkflow } from "../workflows/mutations.ts";
import {
  guardProgressDependencies,
  guardProgressRelations,
  normalizeDependencies,
  normalizeReadinessInputs,
  type ProgressDependencyRecord,
} from "./dependencies.ts";
import {
  type PlanningNodeCreateRequest,
  PlanningNodeCreateRequestSchema,
  type PlanningRelationsUpdateRequest,
  PlanningRelationsUpdateRequestSchema,
  type ProgressPlanRequest,
  type ProgressUpdateRequest,
} from "./requests.ts";
import {
  type PlanningMilestone,
  PlanningMilestoneSchema,
  type PlanningPhase,
  type PlanningScope,
  type PlanningSyncPoint,
  PlanningSyncPointSchema,
  type ReadinessInput,
  type WorkItem,
  WorkItemSchema,
} from "./schemas.ts";
import { completeWorkItem, summarizeProgress } from "./source.ts";

export async function planProgress(
  facade: ObjectFacade,
  request: ProgressPlanRequest,
  signal?: AbortSignal,
) {
  signal?.throwIfAborted();
  const now = new Date();
  const id =
    request.name === undefined
      ? request.requestId === undefined
        ? `work-${randomUUID()}`
        : `work-${mutationFingerprint(request.requestId).slice(0, 32)}`
      : Schema.decodeUnknownSync(CreationNameSchema)(request.name).toLowerCase();
  const object: WorkItem = {
    id,
    name: id,
    title: request.title,
    description: request.outcome,
    createdAt: now,
    updatedAt: now,
    retiredAt: null,
    tags: {},
    metadata: {},
    outcome: request.outcome,
    acceptance: request.acceptance ?? [],
    status: "planned",
    ...(request.owner === undefined ? {} : { owner: request.owner }),
    nextAction: request.nextAction ?? `Begin: ${request.title}`,
    blockers: [],
    verification: { state: "pending" },
    checkpoints: [],
    relations: {
      parent: request.parentId?.toLowerCase() ?? null,
      dependencies: normalizeDependencies("work_item", id, request.dependencies ?? []),
    },
  };
  const guardRelations = () =>
    guardProgressRelations(
      facade,
      { type: "work_item", object, body: "", path: "", checksum: "" },
      signal,
    );
  if (request.requestId === undefined) {
    await guardRelations();
    return summarizeProgress(
      completeWorkItem(await facade.create("work_item", object, "", signal)),
    );
  }
  const mutation = await mutateWorkflow(
    facade,
    {
      requestId: request.requestId,
      type: "work_item",
      id,
      payload: request,
      expectedChecksum: null,
      change: async () => {
        // A committed retry returns its historical receipt before consulting a
        // dependency graph that may legitimately have changed since publication.
        await guardRelations();
        return { object, body: "" };
      },
    },
    signal,
  );
  if ("deleted" in mutation.result)
    throw new FrameworkError("INTERNAL", "Planning returned a deletion receipt.");
  return { ...summarizeProgress(completeWorkItem(mutation.result)), receipt: mutation.receipt };
}

/** Optional host preflight, run only for a new durable planning-node mutation. */
export type PlanningNodeCreationGuard = (candidate: {
  readonly object: unknown;
  readonly body: string;
}) => void | Promise<void>;

const planningKindFields: Readonly<Record<string, readonly string[]>> = {
  planning_scope: ["horizonStart", "horizonFinish", "statusDate"],
  planning_phase: [],
  planning_milestone: ["date", "evidence"],
  planning_sync_point: ["date", "policy", "quorum"],
};

/**
 * Create one native planning record with the same durable requestId protocol
 * as queued tasks. Diagram placement stays a separate guarded graph edit.
 */
export function createPlanningNode(
  facade: ObjectFacade,
  request: PlanningNodeCreateRequest,
  signal?: AbortSignal,
  beforeCreate?: PlanningNodeCreationGuard,
): Promise<ObjectMutationResult> {
  const input = Schema.decodeUnknownSync(PlanningNodeCreateRequestSchema, {
    onExcessProperty: "error",
  })(request);
  const allowed = planningKindFields[input.type] ?? [];
  for (const key of [
    "horizonStart",
    "horizonFinish",
    "statusDate",
    "date",
    "evidence",
    "policy",
    "quorum",
  ] as const)
    if (input[key] !== undefined && !allowed.includes(key))
      throw new FrameworkError(
        "VALIDATION_ERROR",
        `${key} does not apply to a ${input.type} record.`,
      );
  const id =
    input.name?.toLowerCase() ?? `planning-${mutationFingerprint(input.requestId).slice(0, 32)}`;
  return mutateWorkflow(
    facade,
    {
      requestId: input.requestId,
      type: input.type,
      id,
      expectedChecksum: null,
      payload: input,
      change: async () => {
        const now = new Date();
        const description = input.description ?? "";
        const base = {
          id,
          name: id,
          title: input.title,
          description,
          createdAt: now,
          updatedAt: now,
          retiredAt: null,
          tags: {},
          metadata: {},
          outcome: description || input.title,
          acceptance: [],
          status: "planned" as const,
          ...(input.owner === undefined ? {} : { owner: input.owner }),
          nextAction: `Begin: ${input.title}`,
          blockers: [],
          verification: { state: "pending" as const },
          checkpoints: [],
        };
        const object =
          input.type === "planning_scope"
            ? ({
                ...base,
                ...(input.horizonStart === undefined ? {} : { horizonStart: input.horizonStart }),
                ...(input.horizonFinish === undefined
                  ? {}
                  : { horizonFinish: input.horizonFinish }),
                ...(input.statusDate === undefined ? {} : { statusDate: input.statusDate }),
              } satisfies PlanningScope)
            : input.type === "planning_phase"
              ? ({ ...base } satisfies PlanningPhase)
              : input.type === "planning_milestone"
                ? ({
                    ...base,
                    ...(input.date === undefined ? {} : { date: input.date }),
                    ...(input.evidence === undefined ? {} : { evidence: input.evidence }),
                    relations: {
                      dependencies: normalizeDependencies(input.type, id, input.dependencies ?? []),
                    },
                  } satisfies PlanningMilestone)
                : ({
                    ...base,
                    ...(input.date === undefined ? {} : { date: input.date }),
                    policy: input.policy ?? "all",
                    ...(input.quorum === undefined ? {} : { quorum: input.quorum }),
                    relations: {
                      dependencies: normalizeDependencies(input.type, id, input.dependencies ?? []),
                    },
                    // Creation pins decided inputs server-side exactly like the
                    // update path (storedInputs empty: every decision is new).
                    readinessInputs: await pinReadinessInputs(
                      facade,
                      input.readinessInputs ?? [],
                      [],
                      signal,
                    ),
                  } satisfies PlanningSyncPoint);
        const candidate = { object, body: input.body ?? "" };
        if (
          (input.type === "planning_milestone" || input.type === "planning_sync_point") &&
          (input.dependencies?.length ?? 0) > 0
        )
          await guardProgressDependencies(
            facade,
            {
              type: input.type,
              object: object as PlanningMilestone | PlanningSyncPoint,
              body: candidate.body,
              path: "",
              checksum: "",
            },
            signal,
          );
        // Native receipt lookup precedes this callback, so a retry returns its
        // original outcome even when the host projection is currently blocked.
        await beforeCreate?.(candidate);
        return candidate;
      },
    },
    signal,
  );
}

/** Optional host preflight for a native relations write, mirroring PlanningNodeCreationGuard. */
export type PlanningRelationsWriteGuard = (candidate: {
  readonly object: unknown;
  readonly body: string;
}) => void | Promise<void>;

const relationsRecordSchemas = {
  work_item: WorkItemSchema,
  planning_milestone: PlanningMilestoneSchema,
  planning_sync_point: PlanningSyncPointSchema,
} as const;

function completeRelationsRecord(
  type: keyof typeof relationsRecordSchemas,
  stored: StoredObject,
): ProgressDependencyRecord {
  const schema = relationsRecordSchemas[type];
  if (stored.partial || !Schema.is(schema)(stored.object))
    throw new FrameworkError(
      "VALIDATION_ERROR",
      "Relations updates require a complete, schema-valid source record; repair partial sources before editing.",
      { id: stored.object.id, type },
    );
  if ((stored as { readonly assurance?: unknown }).assurance !== undefined)
    throw new FrameworkError(
      "VALIDATION_ERROR",
      "Relations updates refuse a source whose identity is unverified.",
      { id: stored.object.id, type },
    );
  return stored.object as ProgressDependencyRecord;
}

/**
 * Pin accepted/rejected readiness inputs to the target's current binding.
 * The server always recomputes the pin ({sourceType, sourceId,
 * sourceChecksum}) from the target's stored checksum at write time — a
 * caller-supplied pin is never trusted, stale or not, because recording a
 * decision now binds the target as it stands now. Unresolvable or partial
 * targets keep the decision without a pin (the builder reads it unknown).
 */
async function pinReadinessInputs(
  facade: ObjectFacade,
  inputs: readonly (ReadinessInput & { readonly expectedTargetChecksum?: string })[],
  storedInputs: readonly ReadinessInput[],
  signal?: AbortSignal,
): Promise<ReadinessInput[]> {
  const normalized = normalizeReadinessInputs("planning_sync_point", "", inputs);
  const storedByTarget = new Map(
    storedInputs.map((input) => [`${input.targetType}:${input.targetId.toLowerCase()}`, input]),
  );
  const targets = new Map<string, StoredObject | null>();
  const result: ReadinessInput[] = [];
  for (const input of normalized) {
    const {
      pinnedTarget: _callerPin,
      expectedTargetChecksum,
      ...withoutPin
    } = input as ReadinessInput & { readonly expectedTargetChecksum?: string };
    if (input.decision === "pending") {
      result.push(withoutPin);
      continue;
    }
    // Untouched decisions keep their stored pin verbatim: a replace-set write
    // that merely resubmits an input must not silently un-stale it. Only a
    // decision/evidence change (or a first-time decision) is re-pinned now.
    const storedInput = storedByTarget.get(`${input.targetType}:${input.targetId.toLowerCase()}`);
    if (
      storedInput?.decision === input.decision &&
      storedInput.evidence === input.evidence &&
      storedInput.pinnedTarget !== undefined
    ) {
      result.push({
        ...withoutPin,
        pinnedTarget: storedInput.pinnedTarget,
        ...(storedInput.recordedAt === undefined ? {} : { recordedAt: storedInput.recordedAt }),
      });
      continue;
    }
    const key = `${input.targetType}:${input.targetId}`;
    if (!targets.has(key)) {
      let target: StoredObject | null = null;
      try {
        const read = await facade.get(input.targetType, input.targetId, signal);
        if (!read.partial && Schema.is(relationsRecordSchemas[input.targetType])(read.object))
          target = read;
      } catch (error) {
        if (!(error instanceof FrameworkError) || error.code !== "NOT_FOUND") throw error;
      }
      targets.set(key, target);
    }
    const target = targets.get(key);
    // R3-C5b: a decided transfer carrying an expected target checksum
    // demotes to pending (evidence retained) when the target moved since
    // the caller's read — the pin is never written against a stale read.
    if (
      expectedTargetChecksum !== undefined &&
      (target === null || target === undefined || expectedTargetChecksum !== target.checksum)
    ) {
      result.push({ ...withoutPin, decision: "pending", recordedAt: new Date().toISOString() });
      continue;
    }
    const recordedAt = new Date().toISOString();
    result.push(
      target
        ? {
            ...withoutPin,
            pinnedTarget: {
              sourceType: input.targetType,
              sourceId: input.targetId,
              sourceChecksum: target.checksum,
            },
            recordedAt,
          }
        : { ...withoutPin, recordedAt },
    );
  }
  return result;
}

/**
 * Replace-set native relations write (dependencies and/or readinessInputs)
 * on one work item, milestone or sync point. Checksum-guarded and retry-safe
 * through the same durable requestId protocol as createPlanningNode; a
 * committed retry returns its historical receipt without re-validating a
 * graph that may have changed since.
 */
export function updatePlanningRelations(
  facade: ObjectFacade,
  request: PlanningRelationsUpdateRequest,
  signal?: AbortSignal,
  beforeWrite?: PlanningRelationsWriteGuard,
): Promise<ObjectMutationResult> {
  const input = Schema.decodeUnknownSync(PlanningRelationsUpdateRequestSchema, {
    onExcessProperty: "error",
  })(request);
  return mutateWorkflow(
    facade,
    {
      requestId: input.requestId,
      type: input.sourceType,
      id: input.sourceId.toLowerCase(),
      expectedChecksum: input.expectedChecksum,
      payload: input,
      change: async (current) => {
        if (!current) throw new FrameworkError("NOT_FOUND", "Cannot update missing relations.");
        const stored = completeRelationsRecord(input.sourceType, current);
        const dependencies =
          input.dependencies === undefined
            ? undefined
            : normalizeDependencies(input.sourceType, input.sourceId, input.dependencies);
        const readinessInputs =
          input.readinessInputs === undefined
            ? undefined
            : await pinReadinessInputs(
                facade,
                input.readinessInputs,
                (stored as PlanningSyncPoint).readinessInputs ?? [],
                signal,
              );
        const object = {
          ...stored,
          updatedAt: new Date(),
          ...(dependencies === undefined
            ? {}
            : { relations: { ...stored.relations, dependencies } }),
          ...(readinessInputs === undefined ? {} : { readinessInputs }),
        } as ProgressDependencyRecord;
        if (!Schema.is(relationsRecordSchemas[input.sourceType])(object))
          throw new FrameworkError(
            "VALIDATION_ERROR",
            "Invalid planning record after relations update.",
          );
        if (dependencies !== undefined)
          await guardProgressDependencies(
            facade,
            {
              type: input.sourceType,
              object,
              body: current.body,
              path: current.path,
              checksum: current.checksum,
            },
            signal,
          );
        await beforeWrite?.({ object, body: current.body });
        return { object, body: current.body };
      },
    },
    signal,
  );
}

function updateNote(item: WorkItem, request: ProgressUpdateRequest): string {
  const changes = [
    ...(request.status === undefined ? [] : [`Status: ${item.status} -> ${request.status}.`]),
    ...(request.verification === undefined
      ? []
      : [`Verification explicitly recorded: ${request.verification.state}.`]),
    ...(request.blockers === undefined ? [] : ["Blockers explicitly updated."]),
    ...(request.nextAction === undefined ? [] : ["Next action updated."]),
    ...(request.owner === undefined ? [] : ["Owner explicitly updated."]),
    ...(request.parentId === undefined && request.dependencies === undefined
      ? []
      : ["Relations explicitly updated."]),
  ];
  return changes.join(" ");
}

/** One append-only checkpoint per guarded update; no implicit status or verification transitions. */
async function reviseProgress(
  facade: ObjectFacade,
  stored: ReturnType<typeof completeWorkItem>,
  request: ProgressUpdateRequest,
  signal?: AbortSignal,
) {
  signal?.throwIfAborted();
  if (stored.assurance !== undefined)
    throw new FrameworkError(
      "VALIDATION_ERROR",
      "Cannot update a work item whose source identity is unverified.",
    );
  if (facade.config?.writes?.checksumGuard === true && stored.checksum !== request.expectedChecksum)
    throw new FrameworkError("CHECKSUM_CONFLICT", "The source revision has changed.");
  const revisionRequested =
    request.title !== undefined ||
    request.outcome !== undefined ||
    request.acceptance !== undefined ||
    request.body !== undefined;
  if (revisionRequested && !request.checkpoint?.note.trim())
    throw new FrameworkError(
      "VALIDATION_ERROR",
      "Revising title, outcome, acceptance or body requires an explicit checkpoint.note explaining the revision.",
    );
  const item = stored.object;
  if (request.acceptance !== undefined && item.acceptanceItems !== undefined)
    throw new FrameworkError(
      "VALIDATION_ERROR",
      "Identified acceptance must be revised through progress_acceptance_set so stable criterion identities are preserved.",
    );
  if (
    request.checkpoint?.id !== undefined &&
    item.checkpoints.some((entry) => entry.id === request.checkpoint?.id)
  )
    throw new FrameworkError(
      "ENTRY_CONFLICT",
      "The checkpoint id already exists; retry with its original requestId or use an explicit history entry update.",
    );
  const note = request.checkpoint?.note ?? updateNote(item, request);
  if (!note.trim())
    throw new FrameworkError(
      "VALIDATION_ERROR",
      "Supply a checkpoint or an explicit state change.",
    );
  const now = new Date();
  const verification =
    request.verification === undefined
      ? item.verification
      : {
          ...item.verification,
          ...request.verification,
          recordedAt: now.toISOString(),
        };
  if (
    request.verification?.state === "passed" &&
    !request.verification.evidence &&
    !request.verification.testResult
  ) {
    throw new FrameworkError(
      "VALIDATION_ERROR",
      "Passed verification requires explicit evidence or a test result in this update.",
    );
  }
  const evidence = request.checkpoint?.evidence ?? request.verification?.evidence;
  const testResult = request.checkpoint?.testResult ?? request.verification?.testResult;
  const candidate: WorkItem = {
    ...item,
    updatedAt: now,
    title: request.title ?? item.title,
    outcome: request.outcome ?? item.outcome,
    acceptance: request.acceptance ?? item.acceptance,
    status: request.status ?? item.status,
    nextAction: request.nextAction ?? item.nextAction,
    blockers: request.blockers ?? item.blockers,
    ...(request.owner === undefined ? {} : { owner: request.owner }),
    verification,
    checkpoints: [
      ...item.checkpoints,
      {
        ...(request.checkpoint?.id === undefined &&
        request.requestId === undefined &&
        request.claimToken === undefined
          ? {}
          : { id: request.checkpoint?.id ?? randomUUID() }),
        note,
        recordedAt: now.toISOString(),
        verificationState: verification.state,
        ...(request.verification === undefined
          ? {}
          : {
              verification: { ...request.verification, recordedAt: now.toISOString() },
            }),
        ...(evidence === undefined ? {} : { evidence }),
        ...(testResult === undefined ? {} : { testResult }),
      },
    ],
    relations: {
      parent:
        request.parentId === undefined
          ? item.relations.parent
          : (request.parentId?.toLowerCase() ?? null),
      dependencies:
        request.dependencies === undefined
          ? item.relations.dependencies
          : normalizeDependencies("work_item", item.id, request.dependencies),
    },
  };
  if (!Schema.is(WorkItemSchema)(candidate))
    throw new FrameworkError(
      "VALIDATION_ERROR",
      "Invalid work item. Blocked work requires a reason and all work requires a nonblank next action.",
    );
  if (request.parentId !== undefined || request.dependencies !== undefined) {
    await guardProgressRelations(facade, { ...stored, object: candidate }, signal);
  }
  return { object: candidate, body: request.body ?? stored.body };
}

export async function updateProgress(
  facade: ObjectFacade,
  request: ProgressUpdateRequest,
  signal?: AbortSignal,
) {
  if (request.requestId !== undefined || request.claimToken !== undefined) {
    const mutation = await mutateWorkflow(
      facade,
      {
        requestId: request.requestId ?? `progress-update-${randomUUID()}`,
        type: "work_item",
        id: request.id.toLowerCase(),
        expectedChecksum: request.expectedChecksum,
        payload: request,
        ...(request.claimToken === undefined ? {} : { claimToken: request.claimToken }),
        change: async (current) => {
          if (!current) throw new FrameworkError("NOT_FOUND", "Cannot update missing work.");
          return reviseProgress(facade, completeWorkItem(current), request, signal);
        },
      },
      signal,
    );
    if ("deleted" in mutation.result)
      throw new FrameworkError("INTERNAL", "Progress update returned a deletion receipt.");
    return { ...summarizeProgress(completeWorkItem(mutation.result)), receipt: mutation.receipt };
  }
  const stored = completeWorkItem(await facade.get("work_item", request.id.toLowerCase(), signal));
  const change = await reviseProgress(facade, stored, request, signal);
  return summarizeProgress(
    completeWorkItem(
      await facade.update(
        "work_item",
        stored.object.id,
        change.object,
        change.body,
        request.expectedChecksum,
        signal,
      ),
    ),
  );
}
