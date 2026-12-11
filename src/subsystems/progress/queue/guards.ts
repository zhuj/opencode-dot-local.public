import { Schema } from "effect";
import { FrameworkError } from "../../../lib/errors.ts";
import type { ObjectMutationChange } from "../../../lib/mutation-types.ts";
import { mutationFingerprint } from "../../../lib/mutations.ts";
import { ObjectRegistry } from "../../../lib/registry.ts";
import type { ObjectFacade, StoredObject } from "../../../lib/types.ts";
import { inspectReadyWork } from "../../workflows/readiness.ts";
import { assessVerification } from "../../workflows/verification.ts";
import { blockingWorkItemDependencyIds } from "../dependencies.ts";
import { isProgressDefinition, isTaskQueueDefinition, isTasksAvailable } from "../registry.ts";
import { TaskQueueSchema, type WorkItem, WorkItemSchema } from "../schemas.ts";
import { completeWorkItem } from "../source.ts";
import type { TaskContract } from "./contracts.ts";
import { loadTaskInventory, type TaskInventory, type TaskSource } from "./inventory.ts";
import { getTaskProjectRoot, readTaskMembership, readTaskProject } from "./membership.ts";
import { memoizingFacade } from "./memo.ts";
import {
  type OutgoingTaskRelation,
  outgoingTaskTargets,
  taskRelationRemoval,
  withOutgoingTaskTargets,
} from "./relations.ts";

type Task = WorkItem & { readonly task: TaskContract };
const closed = (item: WorkItem) => item.status === "completed" || item.status === "cancelled";
const same = (left: unknown, right: unknown) =>
  mutationFingerprint(left ?? null) === mutationFingerprint(right ?? null);
const registries = new WeakMap<ObjectFacade, ObjectRegistry>();

function registry(facade: ObjectFacade): ObjectRegistry {
  let value = registries.get(facade);
  if (!value) {
    value = new ObjectRegistry(facade.definitions);
    registries.set(facade, value);
  }
  return value;
}

export function hasTaskContract(object: unknown): boolean {
  return (
    object !== null && typeof object === "object" && "task" in object && object.task !== undefined
  );
}

export function workParentId(object: unknown): string | undefined {
  if (!object || typeof object !== "object" || !("relations" in object)) return undefined;
  const relations = object.relations;
  if (!relations || typeof relations !== "object" || !("parent" in relations)) return undefined;
  return typeof relations.parent === "string" ? relations.parent.toLowerCase() : undefined;
}

async function guardLegacyParent(
  facade: ObjectFacade,
  object: unknown,
  signal?: AbortSignal,
): Promise<void> {
  const parentId = workParentId(object);
  if (parentId === undefined || !isTasksAvailable(facade)) return;
  try {
    const parent = await facade.get("work_item", parentId, signal);
    if (hasTaskContract(parent.object))
      throw new FrameworkError(
        "TASK_MIXED_HIERARCHY",
        "A queued task's subtasks must also be queued tasks in the same queue. Use tasks_create; queued plan publication requires an explicit migration.",
        { parentId },
      );
    if (parent.partial || parent.assurance)
      throw new FrameworkError(
        "TASK_PARENT_UNVERIFIED",
        "Resolve the parent source before linking this work item.",
        { parentId },
      );
  } catch (error) {
    signal?.throwIfAborted();
    // Legacy workflows may intentionally name a future parent; creating a task at
    // that identity checks incoming legacy children before it can be published.
    if (!(error instanceof FrameworkError) || error.code !== "NOT_FOUND") throw error;
  }
}

function requireComplete(inventory: TaskInventory): void {
  if (!inventory.complete) {
    // Pin integrity-critical verdicts so a wide issue list cannot crowd out the cycle diagnosis.
    const pinned = inventory.issues.filter((issue) => issue.code === "TASK_DEPENDENCY_CYCLE");
    const rest = inventory.issues.filter((issue) => issue.code !== "TASK_DEPENDENCY_CYCLE");
    throw new FrameworkError(
      "TASK_GRAPH_INCOMPLETE",
      "Task graph coverage is incomplete; repair the reported sources or narrow the stored inventory before a structural change.",
      {
        issues: [...pinned, ...rest].slice(0, 50),
        observed: inventory.observed,
        maximum: inventory.maxScan,
      },
    );
  }
}

function taskStructure(item: Task) {
  return {
    relations: item.relations,
    requiresToFinish: item.task.requiresToFinish,
    relatesTo: item.task.relatesTo,
  };
}

function completionContract(item: Task) {
  return {
    ...taskStructure(item),
    stages: item.task.stages,
    acceptanceItems: item.acceptanceItems,
    intentRefs: item.intentRefs,
  };
}

function candidateFacade(
  facade: ObjectFacade,
  current: StoredObject | null,
  candidate: Task,
  body: string,
): ObjectFacade {
  const overlay = Object.create(facade) as ObjectFacade;
  // Claim authority was already checked under the mutation lock. It is not a
  // dependency failure when the current owner explicitly starts or finishes work.
  const { claim: _claim, ...object } = candidate;
  Object.defineProperty(overlay, "get", {
    value: (type: string, id: string, signal?: AbortSignal) =>
      type === "work_item" && id.toLowerCase() === candidate.id
        ? Promise.resolve({
            type: "work_item",
            object,
            body,
            path: current?.path ?? "",
            checksum: current?.checksum ?? "",
          })
        : facade.get(type, id, signal),
  });
  return overlay;
}

/** Iterative DFS also catches mixed start/finish/parent-child completion deadlocks. */
function assertAcyclic(tasks: ReadonlyMap<string, Task>): void {
  const edges = new Map<string, string[]>();
  for (const item of tasks.values()) {
    edges.set(item.id, [
      ...blockingWorkItemDependencyIds(item.relations.dependencies),
      ...item.task.requiresToFinish,
    ]);
  }
  for (const item of tasks.values()) {
    if (item.relations.parent) edges.get(item.relations.parent)?.push(item.id);
  }
  const states = new Map<string, number>();
  for (const id of tasks.keys()) {
    if (states.has(id)) continue;
    const stack = [{ id, offset: 0 }];
    states.set(id, 1);
    while (stack.length) {
      const frame = stack[stack.length - 1];
      if (!frame) break;
      const targets = edges.get(frame.id) ?? [];
      const target = targets[frame.offset++];
      if (target === undefined) {
        states.set(frame.id, 2);
        stack.pop();
      } else if (states.get(target) === 1) {
        const start = stack.findIndex((entry) => entry.id === target);
        throw new FrameworkError(
          "TASK_DEPENDENCY_CYCLE",
          "Task hierarchy and start/finish dependencies must not create a completion deadlock.",
          {
            cycle: [...stack.slice(start).map((entry) => entry.id), target].slice(0, 100),
          },
        );
      } else if (!states.has(target)) {
        states.set(target, 1);
        stack.push({ id: target, offset: 0 });
      }
    }
  }
}

function isExactDanglingRemoval(
  inventory: TaskInventory,
  current: StoredObject | null,
  revision: {
    readonly candidate: Task;
    readonly body: string;
    readonly removal: OutgoingTaskRelation | undefined;
  },
): boolean {
  const { candidate, body, removal } = revision;
  if (!current || !removal || !inventory.acquisitionComplete || inventory.issues.length !== 1)
    return false;
  const issue = inventory.issues[0];
  const source = inventory.tasks.get(candidate.id);
  if (
    !source ||
    current.object.id !== candidate.id ||
    current.path !== source.path ||
    current.checksum !== source.checksum ||
    current.body !== body ||
    issue?.code !== "TASK_RELATION_UNRESOLVED" ||
    issue.id !== candidate.id ||
    issue.path !== source.path ||
    issue.danglingRelation?.kind !== removal.kind ||
    issue.danglingRelation.targetId !== removal.targetId
  )
    return false;

  const previous = outgoingTaskTargets(source.object, removal.kind);
  const remaining = previous.filter((id) => id !== removal.targetId);
  if (previous.length - remaining.length !== 1) return false;
  const expected = withOutgoingTaskTargets(source.object, removal.kind, remaining);
  // The command appends a checkpoint. Apart from its audit fields and the exact
  // edge, every authored field, including lifecycle, must match the preimage.
  return same(
    { ...expected, updatedAt: candidate.updatedAt, checkpoints: candidate.checkpoints },
    candidate,
  );
}

function validateStructure(inventory: TaskInventory, candidate: Task): void {
  if ((inventory.legacyChildren.get(candidate.id)?.length ?? 0) > 0)
    throw new FrameworkError(
      "TASK_MIXED_HIERARCHY",
      "Reassign existing legacy children before using their parent identity for a queued task.",
      { ids: inventory.legacyChildren.get(candidate.id)?.slice(0, 100) },
    );
  const tasks = new Map<string, Task>(
    [...inventory.tasks].map(([id, source]) => [id, source.object]),
  );
  tasks.set(candidate.id, candidate);
  const queue = inventory.queues.get(candidate.task.queueId);
  if (!queue)
    throw new FrameworkError(
      "TASK_QUEUE_UNRESOLVED",
      "The queue must be present in the inspected task graph.",
    );
  const parentId = candidate.relations.parent;
  if (parentId !== null) {
    const parent = tasks.get(parentId);
    if (!parent || parent.task.queueId !== candidate.task.queueId)
      throw new FrameworkError("TASK_PARENT_QUEUE", "A parent must be a task in the same queue.");
    if (parentId === candidate.id)
      throw new FrameworkError("TASK_SELF_RELATION", "A task cannot be its own parent.");
    const before = inventory.tasks.get(candidate.id)?.object;
    if (closed(parent) && (!before || before.relations.parent !== parentId || !closed(candidate)))
      throw new FrameworkError(
        "TASK_PARENT_CLOSED",
        "Reopen the parent before adding or reopening a subtask.",
      );
  }
  for (const [kind, ids] of [
    ["is-blocked-by", blockingWorkItemDependencyIds(candidate.relations.dependencies)],
    ["requires-to-finish", candidate.task.requiresToFinish],
    ["relates", candidate.task.relatesTo],
  ] as const) {
    if (new Set(ids).size !== ids.length)
      throw new FrameworkError(
        "TASK_DUPLICATE_RELATION",
        "Task relations must not repeat a target.",
        { kind },
      );
    for (const id of ids) {
      if (id === candidate.id)
        throw new FrameworkError("TASK_SELF_RELATION", "A task cannot relate to itself.", { kind });
      const target = tasks.get(id);
      const targetQueue = target && inventory.queues.get(target.task.queueId);
      if (!target || !targetQueue)
        throw new FrameworkError(
          "TASK_RELATION_UNRESOLVED",
          "Typed relations must resolve to queued tasks.",
          { kind, id },
        );
      if (targetQueue.object.relations.project !== queue.object.relations.project)
        throw new FrameworkError(
          "TASK_RELATION_PROJECT",
          "Task relations may cross queues within the same project.",
          { kind, id },
        );
    }
  }
  assertAcyclic(tasks);
}

async function guardQueue(
  facade: ObjectFacade,
  current: StoredObject | null,
  change: ObjectMutationChange,
  signal?: AbortSignal,
): Promise<ObjectMutationChange> {
  const before = current && Schema.is(TaskQueueSchema)(current.object) ? current.object : null;
  if (current && !before)
    throw new FrameworkError("VALIDATION_ERROR", "Cannot change an invalid queue source.");
  if ("delete" in change) {
    if (!before) return change;
    const inventory = await loadTaskInventory(facade, {}, signal);
    requireComplete(inventory);
    if ((inventory.tasksByQueue.get(before.id)?.length ?? 0) > 0)
      throw new FrameworkError(
        "TASK_QUEUE_NOT_EMPTY",
        "A queue containing tasks can be archived but cannot be deleted.",
      );
    return change;
  }
  const candidate = registry(facade).decode("task_queue", change.object);
  if (!Schema.is(TaskQueueSchema)(candidate))
    throw new FrameworkError("VALIDATION_ERROR", "Invalid task queue.");
  const normalized = {
    ...candidate,
    id: candidate.id.toLowerCase(),
    relations: { project: candidate.relations.project.toLowerCase() },
  };
  if (before && before.relations.project !== normalized.relations.project)
    throw new FrameworkError(
      "TASK_QUEUE_PROJECT_IMMUTABLE",
      "Queue project moves require a separate migration; the owning project is immutable.",
    );
  await readTaskProject(facade, normalized.relations.project, signal);
  if (
    before &&
    (normalized.status === "archived" || normalized.retiredAt !== null) &&
    (before.status !== normalized.status ||
      before.retiredAt?.getTime() !== normalized.retiredAt?.getTime())
  ) {
    const inventory = await loadTaskInventory(facade, {}, signal);
    requireComplete(inventory);
    const open = [...inventory.tasks.values()].filter(
      (source) => source.object.task.queueId === before.id && !closed(source.object),
    );
    if (open.length)
      throw new FrameworkError(
        "TASK_QUEUE_OPEN_WORK",
        "Close or cancel every task before archiving its queue.",
        { ids: open.slice(0, 100).map((source) => source.object.id), total: open.length },
      );
  }
  return { ...change, object: normalized };
}

async function requireSupported(
  facade: ObjectFacade,
  source: TaskSource,
  projectRoot: string | undefined,
  signal?: AbortSignal,
) {
  if (source.object.status !== "completed" || source.object.retiredAt !== null)
    throw new FrameworkError(
      "TASK_DEPENDENCY_INCOMPLETE",
      "A gating prerequisite must be a current completed task.",
      { id: source.object.id },
    );
  const assessment = await assessVerification(
    facade,
    source.object.id,
    projectRoot === undefined ? {} : { projectRoot },
    signal,
  );
  if (assessment.checksum !== source.checksum || !assessment.currentPassingSupport)
    throw new FrameworkError(
      "TASK_DEPENDENCY_UNVERIFIED",
      "The prerequisite lacks current passing criterion support.",
      { id: source.object.id, assessment },
    );
}

/** Application-level guard used inside the storage engine's existing mutation lock. */
export async function guardTaskMutation(
  facade: ObjectFacade,
  type: string,
  current: StoredObject | null,
  change: ObjectMutationChange,
  signal?: AbortSignal,
): Promise<ObjectMutationChange> {
  // One read-through memo per mutation: identical identity reads inside this guard
  // are the same source observed under one lock, so re-reading is redundant.
  facade = memoizingFacade(facade);
  if (type === "task_queue" && facade.definitions.some(isTaskQueueDefinition)) {
    if (!isTasksAvailable(facade))
      throw new FrameworkError(
        "CAPABILITY_UNAVAILABLE",
        "The task queue requires canonical project and work-item definitions.",
      );
    return guardQueue(facade, current, change, signal);
  }
  if (type === "project" && "delete" in change && current && isTasksAvailable(facade)) {
    const inventory = await loadTaskInventory(facade, {}, signal);
    requireComplete(inventory);
    if ((inventory.queuesByProject.get(current.object.id)?.length ?? 0) > 0)
      throw new FrameworkError(
        "TASK_PROJECT_NOT_EMPTY",
        "Remove empty task queues before deleting their owning project.",
      );
    return change;
  }
  if (type !== "work_item" || !facade.definitions.some(isProgressDefinition)) return change;
  const before = current ? completeWorkItem(current).object : undefined;
  if (!before?.task && ("delete" in change || !hasTaskContract(change.object))) {
    if (!("delete" in change)) {
      await guardLegacyParent(facade, change.object, signal);
      return change;
    }
    // A legacy (task-less) record referenced by task edges would be silently orphaned
    // by this delete, so the reverse direction is protected like a queued task's.
    if (before && isTasksAvailable(facade)) {
      const inventory = await loadTaskInventory(facade, {}, signal);
      const incoming = inventory.edges.filter(
        (edge) =>
          edge.target.type === "work_item" &&
          edge.target.id === before.id &&
          !["queue-task", "parent"].includes(edge.kind),
      );
      const referenced =
        incoming.length > 0 ||
        (inventory.children.get(before.id)?.length ?? 0) > 0 ||
        (inventory.legacyDependents.get(before.id)?.length ?? 0) > 0;
      // The reference verdict names the blocking relations; completeness covers the rest.
      if (referenced)
        throw new FrameworkError(
          "TASK_REFERENCED",
          "Remove incoming task relations and subtasks before deleting their target.",
        );
      requireComplete(inventory);
    }
    return change;
  }
  if (!isTasksAvailable(facade))
    throw new FrameworkError(
      "CAPABILITY_UNAVAILABLE",
      "Queued tasks require the canonical task subsystem.",
    );
  if ("delete" in change) {
    if (!before) return change;
    const inventory = await loadTaskInventory(facade, {}, signal);
    requireComplete(inventory);
    if (before.task) await readTaskMembership(facade, before.task, signal);
    if (!closed(before))
      throw new FrameworkError("TASK_NOT_CLOSED", "Cancel or complete a task before deleting it.");
    const incoming = inventory.edges.filter(
      (edge) =>
        edge.target.type === "work_item" &&
        edge.target.id === before.id &&
        !["queue-task", "parent"].includes(edge.kind),
    );
    if (
      incoming.length ||
      (inventory.children.get(before.id)?.length ?? 0) > 0 ||
      (inventory.legacyDependents.get(before.id)?.length ?? 0) > 0
    )
      throw new FrameworkError(
        "TASK_REFERENCED",
        "Remove incoming task relations and subtasks before deleting their target.",
      );
    return change;
  }
  const decoded = registry(facade).decode("work_item", change.object);
  if (!Schema.is(WorkItemSchema)(decoded))
    throw new FrameworkError("VALIDATION_ERROR", "Invalid task work item.");
  if (!decoded.task)
    throw new FrameworkError(
      "TASK_CONTRACT_REQUIRED",
      "The task extension cannot be removed from a queued work item.",
    );
  if (current && !before?.task)
    throw new FrameworkError(
      "TASK_CONVERSION_REQUIRED",
      "Legacy work items remain independent; create a queued task explicitly instead of implicitly converting one.",
    );
  let candidate: Task = {
    ...decoded,
    id: decoded.id.toLowerCase(),
    relations: {
      parent: decoded.relations.parent?.toLowerCase() ?? null,
      dependencies: decoded.relations.dependencies.map((dependency) => ({
        ...dependency,
        targetId: dependency.targetId.toLowerCase(),
      })),
    },
    task: {
      ...decoded.task,
      queueId: decoded.task.queueId.toLowerCase(),
      requiresToFinish: decoded.task.requiresToFinish.map((id) => id.toLowerCase()),
      relatesTo: decoded.task.relatesTo.map((id) => id.toLowerCase()),
    },
  };
  if (candidate.acceptanceItems === undefined || !candidate.description.trim())
    throw new FrameworkError(
      "TASK_CONTRACT_REQUIRED",
      "Tasks require a description and an explicit DoD array (which may initially be empty).",
    );
  if (!current && candidate.status !== "planned")
    throw new FrameworkError(
      "TASK_INITIAL_STATUS",
      "Create tasks in planned status, then transition explicitly.",
    );
  const oldTask = before?.task;
  if (oldTask && oldTask.queueId !== candidate.task.queueId)
    throw new FrameworkError(
      "TASK_QUEUE_IMMUTABLE",
      "Task queue moves require a separate migration; queue membership is immutable.",
    );
  await readTaskMembership(facade, candidate.task, signal);
  for (const stage of candidate.task.stages) {
    const oldStage = oldTask?.stages.find((entry) => entry.id === stage.id);
    if (
      oldStage &&
      oldStage.revision !== stage.revision &&
      (stage.status !== "pending" || stage.evidence !== undefined)
    )
      throw new FrameworkError(
        "TASK_STAGE_REVISION",
        "Changing a stage contract resets its status to pending and removes earlier evidence.",
        { id: stage.id },
      );
  }
  if (
    before?.task &&
    before.status === "completed" &&
    candidate.status === "completed" &&
    !same(completionContract({ ...before, task: before.task }), completionContract(candidate))
  )
    throw new FrameworkError(
      "TASK_REOPEN_REQUIRED",
      "Reopen a completed task before changing its checklist, DoD, hierarchy or dependency contract.",
    );
  const structural =
    !before?.task ||
    !same(taskStructure({ ...before, task: before.task }), taskStructure(candidate));
  const reopening = before !== undefined && closed(before) && !closed(candidate);
  let inventory: TaskInventory | undefined;
  let repairingDanglingRelation = false;
  if (
    structural ||
    reopening ||
    (candidate.status === "completed" && before?.status !== "completed")
  ) {
    inventory = await loadTaskInventory(facade, {}, signal);
    repairingDanglingRelation =
      !inventory.complete &&
      isExactDanglingRemoval(inventory, current, {
        candidate,
        body: change.body,
        removal: taskRelationRemoval(change),
      });
    // Leave incomplete observations and every other integrity defect to source repair.
    if (!repairingDanglingRelation) requireComplete(inventory);
    validateStructure(inventory, candidate);
  }
  const projectRoot = getTaskProjectRoot(facade);
  const now = new Date();
  if (candidate.status === "active" && before?.status !== "active") {
    const overlay = candidateFacade(facade, current, candidate, change.body);
    const readiness = await inspectReadyWork(
      overlay,
      candidate.id,
      { ...(projectRoot === undefined ? {} : { projectRoot }), now },
      signal,
    );
    if (readiness.state !== "ready")
      throw new FrameworkError(
        "TASK_NOT_READY",
        "Resolve start blockers before activating this task.",
        { readiness },
      );
  }
  if (candidate.status === "completed" && before?.status !== "completed") {
    if (before?.status === "cancelled")
      throw new FrameworkError(
        "TASK_REOPEN_REQUIRED",
        "Reopen a cancelled task before requesting completion.",
      );
    if (!current || !before?.task || !inventory)
      throw new FrameworkError(
        "TASK_INITIAL_STATUS",
        "Complete an existing task after recording its verification.",
      );
    if (
      !same(before.acceptanceItems, candidate.acceptanceItems) ||
      !same(before.intentRefs, candidate.intentRefs) ||
      !same(before.verificationObservations, candidate.verificationObservations)
    )
      throw new FrameworkError(
        "TASK_VERIFY_BEFORE_COMPLETE",
        "Save criterion and evidence changes before requesting completion.",
      );
    if (
      candidate.retiredAt !== null ||
      candidate.blockers.length ||
      candidate.task.stages.some((stage) => stage.required && stage.status !== "done")
    )
      throw new FrameworkError(
        "TASK_FINISH_BLOCKED",
        "Complete required stages and clear explicit blockers before finishing an active source.",
      );
    const openChildren = (inventory.children.get(candidate.id) ?? []).filter((id) => {
      const child = inventory?.tasks.get(id);
      return !child || !closed(child.object);
    });
    if (openChildren.length)
      throw new FrameworkError(
        "TASK_CHILDREN_OPEN",
        "Close each subtask explicitly before completing its parent; retired-but-open subtasks still count and must be cancelled or completed.",
        { ids: openChildren.slice(0, 100) },
      );
    const prerequisites = await inspectReadyWork(
      candidateFacade(facade, current, candidate, change.body),
      candidate.id,
      { ...(projectRoot === undefined ? {} : { projectRoot }), now },
      signal,
    );
    if (
      prerequisites.dependencies.some((dependency) => dependency.state !== "ready") ||
      prerequisites.reasons.some((reason) =>
        [
          "DEPENDENCY_CYCLE",
          "GRAPH_LIMIT",
          "SOURCE_CHANGED",
          "SOURCE_UNAVAILABLE",
          "TASK_CONTEXT_CHANGED",
          "UNVERIFIED_SOURCE",
        ].includes(reason.code),
      )
    )
      throw new FrameworkError(
        "TASK_START_DEPENDENCIES_UNREADY",
        "Completion requires current supported start prerequisites, including their transitive dependencies.",
        { dependencies: prerequisites.dependencies, reasons: prerequisites.reasons },
      );
    const assessment = await assessVerification(
      facade,
      candidate.id,
      projectRoot === undefined ? {} : { projectRoot },
      signal,
    );
    if (
      !candidate.acceptanceItems?.length ||
      !assessment.currentPassingSupport ||
      assessment.checksum !== current.checksum
    )
      throw new FrameworkError(
        "TASK_DOD_UNVERIFIED",
        "Every DoD criterion requires current passing support before completion.",
        { assessment },
      );
    for (const id of new Set([
      ...blockingWorkItemDependencyIds(candidate.relations.dependencies),
      ...candidate.task.requiresToFinish,
    ])) {
      const dependency = inventory.tasks.get(id);
      if (!dependency)
        throw new FrameworkError(
          "TASK_RELATION_UNRESOLVED",
          "A gating prerequisite is unavailable.",
          { id },
        );
      await requireSupported(facade, dependency, projectRoot, signal);
    }
  }
  // An exact relation repair does not backfill or normalize lifecycle timestamps.
  if (repairingDanglingRelation) return { ...change, object: candidate };
  candidate = {
    ...candidate,
    task: {
      ...candidate.task,
      startedAt: oldTask?.startedAt ?? (candidate.status === "active" ? now.toISOString() : null),
      completedAt:
        candidate.status === "completed"
          ? before?.status === "completed"
            ? (oldTask?.completedAt ?? now.toISOString())
            : now.toISOString()
          : candidate.status === "cancelled"
            ? (oldTask?.completedAt ?? null)
            : null,
    },
  };
  return { ...change, object: candidate };
}
