import { Schema } from "effect";
import { FrameworkError } from "../../../lib/errors.ts";
import type { ObjectMutationResult } from "../../../lib/mutation-types.ts";
import { mutationFingerprint } from "../../../lib/mutations.ts";
import type { ObjectFacade, StoredObject } from "../../../lib/types.ts";
import { mutateWorkflow } from "../../workflows/mutations.ts";
import { withAcceptanceItems } from "../../workflows/verification.ts";
import { fsWorkItemDependency, type TaskQueue, TaskQueueSchema } from "../schemas.ts";
import { completeWorkItem } from "../source.ts";
import { type TaskWorkItem, validateChecklistAction, withTaskChecklist } from "./checklists.ts";
import { stageRevision } from "./contracts.ts";
import {
  markTaskRelationRemoval,
  type OutgoingTaskRelation,
  outgoingTaskTargets,
  withOutgoingTaskTargets,
} from "./relations.ts";
import {
  type TaskChecklistRequest,
  TaskChecklistRequestSchema,
  type TaskCreateRequest,
  TaskCreateRequestSchema,
  type TaskQueueCreateRequest,
  TaskQueueCreateRequestSchema,
  type TaskQueueUpdateRequest,
  TaskQueueUpdateRequestSchema,
  type TaskRelationRequest,
  TaskRelationRequestSchema,
  type TaskTransitionRequest,
  TaskTransitionRequestSchema,
  type TaskUpdateRequest,
  TaskUpdateRequestSchema,
} from "./requests.ts";

const parseOptions = { onExcessProperty: "error" as const };
const canonicalReferences = (ids: readonly string[] | undefined): string[] =>
  (ids ?? []).map((id) => id.toLowerCase());
const creationId = (
  prefix: string,
  request: { readonly name?: string; readonly requestId: string },
) =>
  request.name?.toLowerCase() ?? `${prefix}-${mutationFingerprint(request.requestId).slice(0, 32)}`;

function completeTask(current: StoredObject | null): StoredObject<TaskWorkItem> {
  if (!current) throw new FrameworkError("NOT_FOUND", "The task does not exist.");
  const stored = completeWorkItem(current);
  if (stored.object.task === undefined)
    throw new FrameworkError(
      "VALIDATION_ERROR",
      "This work item is not a task; it has no task queue contract.",
    );
  return { ...stored, object: { ...stored.object, task: stored.object.task } };
}

function withCheckpoint(
  item: TaskWorkItem,
  request: { readonly requestId: string; readonly note: string },
  now: Date,
): TaskWorkItem {
  const id = `task-${mutationFingerprint(request.requestId).slice(0, 32)}`;
  if (item.checkpoints.some((checkpoint) => checkpoint.id === id))
    throw new FrameworkError(
      "ENTRY_CONFLICT",
      "This task checkpoint already exists; retry the original requestId.",
    );
  return {
    ...item,
    updatedAt: now,
    checkpoints: [
      ...item.checkpoints,
      {
        id,
        note: request.note,
        recordedAt: now.toISOString(),
        verificationState: item.verification.state,
      },
    ],
  };
}

type TaskMutationRequest = Pick<
  TaskUpdateRequest,
  "requestId" | "id" | "expectedChecksum" | "note" | "claimToken"
>;

interface TaskRevision {
  readonly object: TaskWorkItem;
  readonly body: string;
  readonly removal?: OutgoingTaskRelation;
}

/** Optional host preflight, run only for a new durable task mutation. */
export type TaskCreationGuard = (candidate: {
  readonly object: unknown;
  readonly body: string;
}) => void | Promise<void>;

/** Mutate one locked source; raw caller intent remains stable across retries and generated dates. */
function changeTask(
  facade: ObjectFacade,
  request: TaskMutationRequest,
  revise: (current: StoredObject<TaskWorkItem>, now: Date) => TaskRevision,
  signal?: AbortSignal,
): Promise<ObjectMutationResult> {
  return mutateWorkflow(
    facade,
    {
      requestId: request.requestId,
      type: "work_item",
      id: request.id.toLowerCase(),
      expectedChecksum: request.expectedChecksum,
      ...(request.claimToken === undefined ? {} : { claimToken: request.claimToken }),
      payload: request,
      change: (current) => {
        signal?.throwIfAborted();
        const now = new Date();
        const candidate = revise(completeTask(current), now);
        const change = {
          object: withCheckpoint(candidate.object, request, now),
          body: candidate.body,
        };
        if (candidate.removal) markTaskRelationRemoval(change, candidate.removal);
        return change;
      },
    },
    signal,
  );
}

export function createTaskQueue(
  facade: ObjectFacade,
  request: TaskQueueCreateRequest,
  signal?: AbortSignal,
): Promise<ObjectMutationResult> {
  const input = Schema.decodeUnknownSync(TaskQueueCreateRequestSchema, parseOptions)(request);
  const id = creationId("queue", input);
  return mutateWorkflow(
    facade,
    {
      requestId: input.requestId,
      type: "task_queue",
      id,
      expectedChecksum: null,
      payload: input,
      change: () => {
        const now = new Date();
        const object: TaskQueue = {
          id,
          name: id,
          title: input.title,
          description: input.description ?? "",
          createdAt: now,
          updatedAt: now,
          retiredAt: null,
          tags: {},
          metadata: {},
          status: "active",
          relations: { project: input.projectId.toLowerCase() },
        };
        return { object, body: "" };
      },
    },
    signal,
  );
}

export function updateTaskQueue(
  facade: ObjectFacade,
  request: TaskQueueUpdateRequest,
  signal?: AbortSignal,
): Promise<ObjectMutationResult> {
  const input = Schema.decodeUnknownSync(TaskQueueUpdateRequestSchema, parseOptions)(request);
  if (input.title === undefined && input.description === undefined && input.status === undefined)
    throw new FrameworkError(
      "VALIDATION_ERROR",
      "Supply a queue title, description or status change.",
    );
  return mutateWorkflow(
    facade,
    {
      requestId: input.requestId,
      type: "task_queue",
      id: input.id.toLowerCase(),
      expectedChecksum: input.expectedChecksum,
      payload: input,
      change: (current) => {
        if (!current) throw new FrameworkError("NOT_FOUND", "The task queue does not exist.");
        if (!Schema.is(TaskQueueSchema)(current.object))
          throw new FrameworkError(
            "VALIDATION_ERROR",
            "Updating a queue requires a complete schema-valid source.",
          );
        return {
          object: {
            ...current.object,
            title: input.title ?? current.object.title,
            description: input.description ?? current.object.description,
            status: input.status ?? current.object.status,
            updatedAt: new Date(),
          },
          body: current.body,
        };
      },
    },
    signal,
  );
}

export function createTask(
  facade: ObjectFacade,
  request: TaskCreateRequest,
  signal?: AbortSignal,
  beforeCreate?: TaskCreationGuard,
): Promise<ObjectMutationResult> {
  const input = Schema.decodeUnknownSync(TaskCreateRequestSchema, parseOptions)(request);
  const id = creationId("task", input);
  return mutateWorkflow(
    facade,
    {
      requestId: input.requestId,
      type: "work_item",
      id,
      expectedChecksum: null,
      payload: input,
      change: async () => {
        const now = new Date();
        const object: TaskWorkItem = {
          id,
          name: id,
          title: input.title,
          description: input.description,
          createdAt: now,
          updatedAt: now,
          retiredAt: null,
          tags: {},
          metadata: {},
          outcome: input.description,
          acceptance: [],
          status: "planned",
          ...(input.owner === undefined ? {} : { owner: input.owner }),
          nextAction: input.nextAction ?? `Begin: ${input.title}`,
          blockers: [],
          verification: { state: "pending" },
          checkpoints: [],
          relations: {
            parent: input.parentId?.toLowerCase() ?? null,
            dependencies: canonicalReferences(input.dependencies).map(fsWorkItemDependency),
          },
          task: {
            version: 1,
            queueId: input.queueId.toLowerCase(),
            kind: input.kind ?? "task",
            deadline: input.deadline ?? null,
            scheduledAt: input.scheduledAt ?? null,
            startedAt: null,
            completedAt: null,
            stages: (input.stages ?? []).map((stage) => {
              const required = stage.required ?? true;
              return {
                id: stage.id,
                text: stage.text,
                required,
                revision: stageRevision(stage.text, required),
                status: "pending",
              };
            }),
            requiresToFinish: canonicalReferences(input.requiresToFinish),
            relatesTo: canonicalReferences(input.relatesTo),
          },
        };
        const candidate = {
          object: withAcceptanceItems(object, input.dod ?? []),
          body: input.body ?? "",
        };
        // Native receipt lookup precedes this callback. A retry therefore returns
        // its original outcome even if the host's current projection is blocked.
        // Workflow/task guards still validate the candidate after this preflight.
        await beforeCreate?.(candidate);
        return candidate;
      },
    },
    signal,
  );
}

export function updateTask(
  facade: ObjectFacade,
  request: TaskUpdateRequest,
  signal?: AbortSignal,
): Promise<ObjectMutationResult> {
  const input = Schema.decodeUnknownSync(TaskUpdateRequestSchema, parseOptions)(request);
  if (
    [
      input.title,
      input.description,
      input.body,
      input.kind,
      input.deadline,
      input.scheduledAt,
      input.owner,
      input.parentId,
      input.nextAction,
    ].every((value) => value === undefined)
  )
    throw new FrameworkError("VALIDATION_ERROR", "Supply at least one task field to update.");
  return changeTask(
    facade,
    input,
    (stored) => {
      const item = stored.object;
      const { owner: previousOwner, ...withoutOwner } = item;
      const owner = input.owner === undefined ? previousOwner : input.owner;
      return {
        object: {
          ...withoutOwner,
          ...(owner == null ? {} : { owner }),
          title: input.title ?? item.title,
          description: input.description ?? item.description,
          outcome: input.description ?? item.outcome,
          nextAction: input.nextAction ?? item.nextAction,
          relations: {
            ...item.relations,
            parent:
              input.parentId === undefined
                ? item.relations.parent
                : (input.parentId?.toLowerCase() ?? null),
          },
          task: {
            ...item.task,
            kind: input.kind ?? item.task.kind,
            deadline: input.deadline === undefined ? item.task.deadline : input.deadline,
            scheduledAt:
              input.scheduledAt === undefined ? item.task.scheduledAt : input.scheduledAt,
          },
        },
        body: input.body ?? stored.body,
      };
    },
    signal,
  );
}

export function transitionTask(
  facade: ObjectFacade,
  request: TaskTransitionRequest,
  signal?: AbortSignal,
): Promise<ObjectMutationResult> {
  const input = Schema.decodeUnknownSync(TaskTransitionRequestSchema, parseOptions)(request);
  return changeTask(
    facade,
    input,
    (stored, now) => {
      const blockers = input.blockers ?? (input.status === "blocked" ? stored.object.blockers : []);
      if (input.status === "blocked" && blockers.length === 0)
        throw new FrameworkError(
          "VALIDATION_ERROR",
          "Blocked tasks require at least one explicit blocker and a next action.",
        );
      return {
        object: {
          ...stored.object,
          status: input.status,
          nextAction: input.nextAction ?? stored.object.nextAction,
          blockers,
          task: {
            ...stored.object.task,
            startedAt:
              input.status === "active"
                ? (stored.object.task.startedAt ?? now.toISOString())
                : stored.object.task.startedAt,
            completedAt:
              input.status === "completed"
                ? (stored.object.task.completedAt ?? now.toISOString())
                : input.status === "cancelled"
                  ? stored.object.task.completedAt
                  : null,
          },
        },
        body: stored.body,
      };
    },
    signal,
  );
}

export function mutateTaskChecklist(
  facade: ObjectFacade,
  request: TaskChecklistRequest,
  signal?: AbortSignal,
): Promise<ObjectMutationResult> {
  const input = Schema.decodeUnknownSync(TaskChecklistRequestSchema, parseOptions)(request);
  validateChecklistAction(input);
  return changeTask(
    facade,
    input,
    (stored) => ({
      object: withTaskChecklist(stored.object, input),
      body: stored.body,
    }),
    signal,
  );
}

export function mutateTaskRelation(
  facade: ObjectFacade,
  request: TaskRelationRequest,
  signal?: AbortSignal,
): Promise<ObjectMutationResult> {
  const input = Schema.decodeUnknownSync(TaskRelationRequestSchema, parseOptions)(request);
  return changeTask(
    facade,
    input,
    (stored) => {
      const item = stored.object;
      const targetId = input.targetId.toLowerCase();
      const previous = outgoingTaskTargets(item, input.kind);
      if (input.action === "remove" && !previous.includes(targetId))
        throw new FrameworkError("NOT_FOUND", "The requested task relation does not exist.");
      const next =
        input.action === "remove"
          ? previous.filter((id) => id !== targetId)
          : [...new Set([...previous, targetId])];
      if (next.length > 100)
        throw new FrameworkError(
          "VALIDATION_ERROR",
          "A task relation kind may have at most 100 targets.",
        );
      return {
        object: withOutgoingTaskTargets(item, input.kind, next),
        body: stored.body,
        ...(input.action === "remove" ? { removal: { kind: input.kind, targetId } } : {}),
      };
    },
    signal,
  );
}
