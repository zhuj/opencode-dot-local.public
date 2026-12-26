import { isValidInputId } from "../../../lib/base-schema.ts";
import { FrameworkError } from "../../../lib/errors.ts";
import type { ObjectFacade } from "../../../lib/types.ts";
import { inspectReadyWork, type ReadinessReason } from "../../workflows/readiness.ts";
import { assessVerification } from "../../workflows/verification.ts";
import { blockingWorkItemDependencyIds } from "../dependencies.ts";
import { completeWorkItem } from "../source.ts";
import {
  compareTaskIds,
  loadTaskInventory,
  TASK_SCAN_MAX,
  type TaskEdge,
  type TaskInventory,
  type TaskRef,
  type TaskSource,
  taskRefKey,
} from "./inventory.ts";
import { getTaskProjectRoot } from "./membership.ts";
import type {
  TaskGetRequest,
  TaskQueryRequest,
  TaskReadyRequest,
  TaskTreeRequest,
} from "./requests.ts";

export const TASK_QUERY_LIMIT_DEFAULT = 50;
export const TASK_QUERY_LIMIT_MAX = 200;
export const TASK_TREE_DEPTH_DEFAULT = 5;
export const TASK_TREE_DEPTH_MAX = 20;
export const TASK_TREE_LIMIT_DEFAULT = 200;
export const TASK_TREE_LIMIT_MAX = 2000;
const REPORT_LIMIT = 100;
const DETAIL_TEXT_BUDGET = 32_000;

export interface TaskReadOptions {
  readonly projectRoot?: string;
  readonly now?: Date;
  readonly inventory?: TaskInventory;
}

function bounded(value: number, minimum: number, maximum: number, field: string): number {
  if (!Number.isSafeInteger(value) || value < minimum || value > maximum)
    throw new FrameworkError(
      "VALIDATION_ERROR",
      `${field} must be an integer from ${minimum} to ${maximum}.`,
    );
  return value;
}

function canonicalId(value: string): string {
  if (!isValidInputId(value))
    throw new FrameworkError("VALIDATION_ERROR", "Invalid task reference identifier.");
  return value.toLowerCase();
}

function clock(options: TaskReadOptions): Date {
  const now = options.now ?? new Date();
  if (!Number.isFinite(now.getTime()))
    throw new FrameworkError("VALIDATION_ERROR", "The inspection clock is invalid.");
  return now;
}

async function inventoryFor(
  facade: ObjectFacade,
  maxScan: number | undefined,
  options: TaskReadOptions,
  signal?: AbortSignal,
): Promise<TaskInventory> {
  if (maxScan !== undefined) bounded(maxScan, 1, TASK_SCAN_MAX, "maxScan");
  signal?.throwIfAborted();
  return (
    options.inventory ??
    (await loadTaskInventory(facade, maxScan === undefined ? {} : { maxScan }, signal))
  );
}

function observation(inventory: TaskInventory) {
  return {
    complete: inventory.complete,
    issues: inventory.issues.slice(0, REPORT_LIMIT).map((issue) => ({
      ...issue,
      message: issue.message.slice(0, 1000),
    })),
    omittedIssues: Math.max(0, inventory.issues.length - REPORT_LIMIT),
    observedAt: inventory.observedAt,
    consistency: inventory.consistency,
    scan: {
      inspected: inventory.scanned,
      observed: inventory.observed,
      maximum: inventory.maxScan,
    },
  };
}

function requireTask(inventory: TaskInventory, requestedId: string): TaskSource {
  const id = canonicalId(requestedId);
  const task = inventory.tasks.get(id);
  if (!task)
    throw new FrameworkError(
      inventory.complete ? "NOT_FOUND" : "TASK_INVENTORY_INCOMPLETE",
      inventory.complete
        ? "No task with this identifier exists in the observed task inventory."
        : "This task cannot be resolved uniquely from the incomplete source observation.",
      { id, ...observation(inventory) },
    );
  return task;
}

function isOverdue(source: TaskSource, now: Date): boolean {
  const item = source.object;
  return (
    item.task.deadline !== null &&
    Date.parse(item.task.deadline) < now.getTime() &&
    item.retiredAt === null &&
    !["completed", "cancelled"].includes(item.status)
  );
}

function taskSummary(source: TaskSource, inventory: TaskInventory, now: Date) {
  const item = source.object;
  const queue = inventory.queues.get(item.task.queueId);
  return {
    type: "work_item" as const,
    id: item.id,
    title: item.title,
    kind: item.task.kind,
    status: item.status,
    queueId: item.task.queueId,
    projectId: queue?.object.relations.project ?? null,
    parentId: item.relations.parent,
    ...(item.owner === undefined ? {} : { owner: item.owner }),
    createdAt: item.createdAt.toISOString(),
    updatedAt: item.updatedAt.toISOString(),
    retiredAt: item.retiredAt?.toISOString() ?? null,
    deadline: item.task.deadline,
    scheduledAt: item.task.scheduledAt,
    startedAt: item.task.startedAt,
    completedAt: item.task.completedAt,
    overdue: isOverdue(source, now),
    stages: {
      total: item.task.stages.length,
      done: item.task.stages.filter((stage) => stage.status === "done").length,
      required: item.task.stages.filter((stage) => stage.required).length,
      requiredDone: item.task.stages.filter((stage) => stage.required && stage.status === "done")
        .length,
    },
    dod: { total: item.acceptanceItems?.length ?? 0, support: "not-assessed" as const },
    childCount: inventory.children.get(item.id)?.length ?? 0,
    legacyChildCount: inventory.legacyChildren.get(item.id)?.length ?? 0,
    path: source.path,
    checksum: source.checksum,
  };
}

/** Text previews share one budget; omitted content never becomes an empty contract. */
function textBudget(maximum: number) {
  let remaining = maximum;
  let omitted = 0;
  return {
    take(text: string, limit = maximum): { text: string; omittedCharacters: number } {
      const length = Math.min(text.length, limit, remaining);
      remaining -= length;
      omitted += text.length - length;
      return { text: text.slice(0, length), omittedCharacters: text.length - length };
    },
    get omitted() {
      return omitted;
    },
  };
}

export async function getTask(
  facade: ObjectFacade,
  request: TaskGetRequest,
  options: TaskReadOptions = {},
  signal?: AbortSignal,
) {
  const inventory = await inventoryFor(facade, undefined, options, signal);
  const source = requireTask(inventory, request.id);
  const stored = completeWorkItem(await facade.get("work_item", source.object.id, signal));
  if (stored.checksum !== source.checksum)
    throw new FrameworkError(
      "SOURCE_CHANGED",
      "The task changed during inspection; read it again before editing.",
      { id: source.object.id },
    );
  const item = source.object;
  const budget = textBudget(DETAIL_TEXT_BUDGET);
  const description = budget.take(item.description, 4000);
  const outcome = budget.take(item.outcome, 4000);
  const nextAction = budget.take(item.nextAction, 4000);
  const stages = item.task.stages.map((stage) => ({
    id: stage.id,
    revision: stage.revision,
    status: stage.status,
    required: stage.required,
    content: budget.take(stage.text, 2000),
    ...(stage.note === undefined ? {} : { note: budget.take(stage.note, 2000) }),
    ...(stage.evidence === undefined ? {} : { evidence: budget.take(stage.evidence, 4000) }),
  }));
  const dod = (item.acceptanceItems ?? []).map((criterion) => ({
    id: criterion.id,
    revision: criterion.revision,
    content: budget.take(criterion.text, 2000),
  }));
  const blockers = item.blockers.map((blocker) => budget.take(blocker, 2000));
  const childIds = inventory.children.get(item.id) ?? [];
  const legacyChildIds = inventory.legacyChildren.get(item.id) ?? [];
  const queue = inventory.queues.get(item.task.queueId);
  const project =
    queue === undefined ? undefined : inventory.projects.get(queue.object.relations.project);
  const body = request.includeBody ? budget.take(stored.body, 16_000) : undefined;
  return {
    ...taskSummary(source, inventory, clock(options)),
    description,
    outcome,
    nextAction,
    blockers,
    checklists: {
      stages,
      dod,
      dodSupport: "Call tasks_ready or progress_verification to assess current evidence.",
    },
    relations: {
      parent: item.relations.parent,
      "is-blocked-by": blockingWorkItemDependencyIds(item.relations.dependencies),
      "requires-to-finish": item.task.requiresToFinish,
      relates: item.task.relatesTo,
    },
    children: {
      ids: childIds.slice(0, REPORT_LIMIT),
      total: childIds.length,
      omitted: Math.max(0, childIds.length - REPORT_LIMIT),
    },
    legacyChildren: {
      ids: legacyChildIds.slice(0, REPORT_LIMIT),
      total: legacyChildIds.length,
      omitted: Math.max(0, legacyChildIds.length - REPORT_LIMIT),
      editableThroughTasks: false as const,
    },
    context: {
      queue:
        queue === undefined
          ? null
          : {
              id: queue.object.id,
              title: queue.object.title,
              status: queue.object.status,
              path: queue.path,
              checksum: queue.checksum,
            },
      project:
        project === undefined
          ? null
          : {
              id: project.object.id,
              title: project.object.title.slice(0, 200),
              path: project.path,
              checksum: project.checksum,
            },
    },
    claim:
      item.claim === undefined
        ? null
        : { owner: item.claim.owner, expiresAt: item.claim.expiresAt, fence: item.claim.fence },
    ...(body === undefined ? {} : { body }),
    content: {
      maximumCharacters: DETAIL_TEXT_BUDGET,
      omittedCharacters: budget.omitted,
      fullSource: source.path,
    },
    ...observation(inventory),
  };
}

export async function queryTasks(
  facade: ObjectFacade,
  request: TaskQueryRequest,
  options: TaskReadOptions = {},
  signal?: AbortSignal,
) {
  const limit = bounded(
    request.limit ?? TASK_QUERY_LIMIT_DEFAULT,
    1,
    TASK_QUERY_LIMIT_MAX,
    "limit",
  );
  const offset = bounded(request.offset ?? 0, 0, TASK_SCAN_MAX, "offset");
  const queueId = request.queueId === undefined ? undefined : canonicalId(request.queueId);
  const projectId = request.projectId === undefined ? undefined : canonicalId(request.projectId);
  const parentId = request.parentId == null ? request.parentId : canonicalId(request.parentId);
  const now = clock(options);
  const inventory = await inventoryFor(facade, request.maxScan, options, signal);
  const matches: TaskSource[] = [];
  for (const source of inventory.tasks.values()) {
    signal?.throwIfAborted();
    const item = source.object;
    if (queueId !== undefined && item.task.queueId !== queueId) continue;
    if (
      projectId !== undefined &&
      inventory.queues.get(item.task.queueId)?.object.relations.project !== projectId
    )
      continue;
    if (parentId !== undefined && item.relations.parent !== parentId) continue;
    if (request.status !== undefined && item.status !== request.status) continue;
    if (request.kind !== undefined && item.task.kind !== request.kind) continue;
    if (request.owner !== undefined && item.owner !== request.owner) continue;
    if (request.overdue !== undefined && isOverdue(source, now) !== request.overdue) continue;
    matches.push(source);
  }
  matches.sort((left, right) => compareTaskIds(left.object.id, right.object.id));
  const hasMore = offset + limit < matches.length;
  return {
    tasks: matches
      .slice(offset, offset + limit)
      .map((source) => taskSummary(source, inventory, now)),
    total: inventory.complete ? matches.length : null,
    observedMatches: matches.length,
    page: { offset, limit, hasMore, nextOffset: hasMore ? offset + limit : null },
    order: "id-ascending" as const,
    pagination: "Each call observes sources afresh; concurrent edits can change page membership.",
    ...observation(inventory),
  };
}

export async function taskTree(
  facade: ObjectFacade,
  request: TaskTreeRequest,
  options: TaskReadOptions = {},
  signal?: AbortSignal,
) {
  const depth = bounded(request.depth ?? TASK_TREE_DEPTH_DEFAULT, 0, TASK_TREE_DEPTH_MAX, "depth");
  const limit = bounded(request.limit ?? TASK_TREE_LIMIT_DEFAULT, 1, TASK_TREE_LIMIT_MAX, "limit");
  if (
    [request.id, request.queueId, request.projectId].filter((value) => value !== undefined).length >
    1
  )
    throw new FrameworkError("VALIDATION_ERROR", "Select one tree root: id, queueId or projectId.");
  const inventory = await inventoryFor(facade, request.maxScan, options, signal);
  const now = clock(options);
  const roots: TaskRef[] =
    request.id !== undefined
      ? [{ type: "work_item", id: requireTask(inventory, request.id).object.id }]
      : request.queueId !== undefined
        ? [{ type: "task_queue", id: canonicalId(request.queueId) }]
        : request.projectId !== undefined
          ? [{ type: "project", id: canonicalId(request.projectId) }]
          : [...inventory.projects.keys()]
              .sort(compareTaskIds)
              .map((id) => ({ type: "project", id }));
  const exists = (ref: TaskRef) =>
    ref.type === "work_item"
      ? inventory.tasks.has(ref.id)
      : ref.type === "task_queue"
        ? inventory.queues.has(ref.id)
        : inventory.projects.has(ref.id);
  if (
    (request.queueId !== undefined || request.projectId !== undefined) &&
    roots[0] &&
    !exists(roots[0])
  )
    throw new FrameworkError(
      inventory.complete ? "NOT_FOUND" : "TASK_INVENTORY_INCOMPLETE",
      "The requested tree root is not uniquely resolved.",
      { ...roots[0], ...observation(inventory) },
    );
  if (
    request.id === undefined &&
    request.queueId === undefined &&
    request.projectId === undefined
  ) {
    for (const queue of inventory.queues.values())
      if (!inventory.projects.has(queue.object.relations.project))
        roots.push({ type: "task_queue", id: queue.object.id });
    for (const task of inventory.tasks.values())
      if (!inventory.queues.has(task.object.task.queueId))
        roots.push({ type: "work_item", id: task.object.id });
  }
  roots.sort((left, right) => compareTaskIds(taskRefKey(left), taskRefKey(right)));
  const selected = new Map<string, { ref: TaskRef; depth: number; context: boolean }>();
  let nodeLimitReached = false;
  let depthLimitReached = false;
  const add = (ref: TaskRef, level: number, context: boolean): boolean => {
    const key = taskRefKey(ref);
    if (selected.has(key) || !exists(ref)) return false;
    if (selected.size >= limit) {
      nodeLimitReached = true;
      return false;
    }
    selected.set(key, { ref, depth: level, context });
    return true;
  };
  const childrenOf = (ref: TaskRef): TaskRef[] => {
    if (ref.type === "project")
      return (inventory.queuesByProject.get(ref.id) ?? []).map((id) => ({
        type: "task_queue",
        id,
      }));
    if (ref.type === "work_item")
      return (inventory.children.get(ref.id) ?? []).map((id) => ({ type: "work_item", id }));
    return (inventory.tasksByQueue.get(ref.id) ?? [])
      .filter((id) => {
        const parentId = inventory.tasks.get(id)?.object.relations.parent;
        return parentId == null || inventory.tasks.get(parentId)?.object.task.queueId !== ref.id;
      })
      .map((id) => ({ type: "work_item", id }));
  };
  const pending: { ref: TaskRef; depth: number }[] = [];
  for (const root of roots) if (add(root, 0, false)) pending.push({ ref: root, depth: 0 });
  for (let index = 0; index < pending.length; index++) {
    signal?.throwIfAborted();
    const current = pending[index];
    if (current === undefined) continue;
    const children = childrenOf(current.ref);
    if (current.depth >= depth) {
      if (children.length > 0) depthLimitReached = true;
      continue;
    }
    for (const ref of children)
      if (add(ref, current.depth + 1, false)) pending.push({ ref, depth: current.depth + 1 });
  }
  // Include the selected task's provenance and ancestors, then one-hop typed links.
  // Association endpoints are context only; they never recursively expand the tree.
  const hierarchy = [...selected.values()];
  const ancestorsExpanded = new Set<string>();
  for (const entry of hierarchy) {
    if (entry.ref.type !== "work_item") continue;
    const source = inventory.tasks.get(entry.ref.id);
    if (source === undefined) continue;
    const queue = inventory.queues.get(source.object.task.queueId);
    if (queue) {
      add({ type: "task_queue", id: queue.object.id }, -1, true);
      add({ type: "project", id: queue.object.relations.project }, -2, true);
    }
    ancestorsExpanded.add(source.object.id);
    let parentId = source.object.relations.parent;
    while (parentId !== null && !ancestorsExpanded.has(parentId)) {
      signal?.throwIfAborted();
      ancestorsExpanded.add(parentId);
      const parent = inventory.tasks.get(parentId);
      if (!parent) break;
      add({ type: "work_item", id: parentId }, -1, true);
      parentId = parent.object.relations.parent;
    }
    for (const edge of inventory.outgoing.get(taskRefKey(entry.ref)) ?? [])
      if (["is-blocked-by", "requires-to-finish", "relates"].includes(edge.kind)) {
        add(edge.target, entry.depth + 1, true);
        const target = inventory.tasks.get(edge.target.id);
        const targetQueue =
          target === undefined ? undefined : inventory.queues.get(target.object.task.queueId);
        if (targetQueue) {
          add({ type: "task_queue", id: targetQueue.object.id }, -1, true);
          add({ type: "project", id: targetQueue.object.relations.project }, -2, true);
        }
      }
  }
  const edgeLimit = Math.min(10_000, limit * 8);
  const edges: TaskEdge[] = [];
  let omittedEdges = 0;
  for (const edge of inventory.edges) {
    const hasSource = selected.has(taskRefKey(edge.source));
    const hasTarget = selected.has(taskRefKey(edge.target));
    if (!hasSource && !hasTarget) continue;
    if (hasSource && hasTarget && edges.length < edgeLimit) edges.push(edge);
    else omittedEdges++;
  }
  const nodes = [...selected.values()].map((entry) => {
    if (entry.ref.type === "work_item")
      return {
        ...taskSummary(requireTask(inventory, entry.ref.id), inventory, now),
        depth: entry.depth,
        context: entry.context,
      };
    const source =
      entry.ref.type === "task_queue"
        ? inventory.queues.get(entry.ref.id)
        : inventory.projects.get(entry.ref.id);
    if (source === undefined)
      throw new FrameworkError("TASK_INVENTORY_INCOMPLETE", "Tree context no longer resolves.");
    return {
      ...entry.ref,
      title: source.object.title.slice(0, 200),
      ...(source.type === "task_queue" ? { status: source.object.status } : {}),
      path: source.path,
      checksum: source.checksum,
      depth: entry.depth,
      context: entry.context,
    };
  });
  const truncated = nodeLimitReached || depthLimitReached || omittedEdges > 0;
  return {
    nodes,
    edges,
    roots: roots.slice(0, limit),
    omittedRoots: Math.max(0, roots.length - limit),
    truncated,
    limits: { nodes: limit, depth, edges: edgeLimit },
    omissions: { nodeLimitReached, depthLimitReached, edges: omittedEdges },
    ...observation(inventory),
    sourceComplete: inventory.complete,
    complete: inventory.complete && !truncated,
  };
}

type TaskReadinessState = "ready" | "blocked" | "indeterminate";
const readinessState = (blocked: boolean, uncertain: boolean): TaskReadinessState =>
  blocked ? "blocked" : uncertain ? "indeterminate" : "ready";

function reasonPreview<T extends { readonly message: string }>(reason: T) {
  return {
    ...reason,
    message: reason.message.slice(0, 1000),
    ...(reason.message.length <= 1000 ? {} : { omittedCharacters: reason.message.length - 1000 }),
  };
}

export async function inspectTaskReadiness(
  facade: ObjectFacade,
  request: TaskReadyRequest,
  options: TaskReadOptions = {},
  signal?: AbortSignal,
) {
  const inventory = await inventoryFor(facade, request.maxScan, options, signal);
  const source = requireTask(inventory, request.id);
  const item = source.object;
  const now = clock(options);
  const projectRoot = options.projectRoot ?? getTaskProjectRoot(facade);
  const evidenceOptions = projectRoot === undefined ? {} : { projectRoot };
  const startReasons: ReadinessReason[] = [];
  const finishReasons: ReadinessReason[] = [];
  let startBlocked = false;
  let finishBlocked = false;
  let startUnknown = !inventory.complete;
  let finishUnknown = !inventory.complete;
  if (!inventory.complete) {
    const reason = {
      code: "TASK_INVENTORY_INCOMPLETE",
      message: "Missing, ambiguous or uninspected sources prevent establishing task readiness.",
      id: item.id,
    };
    startReasons.push(reason);
    finishReasons.push(reason);
  }
  const queue = inventory.queues.get(item.task.queueId);
  const project =
    queue === undefined ? undefined : inventory.projects.get(queue.object.relations.project);
  if (queue === undefined || project === undefined) {
    startUnknown = finishUnknown = true;
    const reason = {
      code: "TASK_CONTEXT_UNRESOLVED",
      message: "The task's queue and project must both resolve to complete unique sources.",
      id: item.id,
    };
    startReasons.push(reason);
    finishReasons.push(reason);
  } else if (
    queue.object.status === "archived" ||
    queue.object.retiredAt !== null ||
    project.object.retiredAt !== null
  ) {
    startBlocked = finishBlocked = true;
    const reason = {
      code: "TASK_QUEUE_HOLD",
      message: "The owning queue is archived or its queue/project is retired.",
      id: item.id,
    };
    startReasons.push(reason);
    finishReasons.push(reason);
  }
  if (item.task.scheduledAt !== null && Date.parse(item.task.scheduledAt) > now.getTime()) {
    startBlocked = true;
    startReasons.push({
      code: "TASK_SCHEDULED",
      message: `Task dispatch is deferred until ${item.task.scheduledAt}.`,
      id: item.id,
    });
  }
  let native: Awaited<ReturnType<typeof inspectReadyWork>> | undefined;
  try {
    native = await inspectReadyWork(facade, item.id, { ...evidenceOptions, now }, signal);
    startBlocked ||= native.state === "blocked";
    startUnknown ||= native.state === "indeterminate";
    startReasons.push(...native.reasons);
    if (native.checksum !== source.checksum) {
      startUnknown = finishUnknown = true;
      const reason = {
        code: "TASK_SOURCE_CHANGED",
        message: "The task changed after its inventory observation.",
        id: item.id,
      };
      startReasons.push(reason);
      finishReasons.push(reason);
    }
    // A completion cannot bypass unresolved start dependencies. Claim ownership and
    // dispatch state remain distinct from criterion/stage/child completion support.
    for (const dependency of native.dependencies) {
      finishBlocked ||= dependency.state === "blocked";
      finishUnknown ||= dependency.state === "indeterminate";
      finishReasons.push(...dependency.reasons);
    }
    for (const reason of native.reasons) {
      if (reason.code === "DEPENDENCY_CYCLE") {
        finishBlocked = true;
        finishReasons.push(reason);
      }
      if (
        [
          "GRAPH_LIMIT",
          "SOURCE_CHANGED",
          "SOURCE_UNAVAILABLE",
          "TASK_CONTEXT_CHANGED",
          "UNVERIFIED_SOURCE",
        ].includes(reason.code)
      ) {
        finishUnknown = true;
        finishReasons.push(reason);
      }
    }
  } catch {
    signal?.throwIfAborted();
    startUnknown = finishUnknown = true;
    const reason = {
      code: "TASK_READINESS_UNAVAILABLE",
      message: "The native work readiness assessment could not resolve the source safely.",
      id: item.id,
    };
    startReasons.push(reason);
    finishReasons.push(reason);
  }
  if (item.retiredAt !== null || item.status === "cancelled") {
    finishBlocked = true;
    finishReasons.push({
      code: "TASK_NOT_FINISHABLE",
      message: "A retired or cancelled task cannot be completed.",
      id: item.id,
    });
  }
  if (item.blockers.length > 0) {
    finishBlocked = true;
    finishReasons.push({
      code: "TASK_BLOCKERS_OPEN",
      message: "Explicit blockers must be resolved before task completion.",
      id: item.id,
    });
  }
  const openStages = item.task.stages.filter((stage) => stage.required && stage.status !== "done");
  if (openStages.length > 0) {
    finishBlocked = true;
    finishReasons.push({
      code: "TASK_STAGES_INCOMPLETE",
      message: `${openStages.length} required stages are not done; skipping a required stage does not satisfy it.`,
      id: item.id,
    });
  }
  // Children resolve from the same inventory scan; a child missing from the
  // observation degrades this report to indeterminate instead of failing it.
  const childIds = inventory.children.get(item.id) ?? [];
  const children: TaskSource[] = [];
  for (const id of childIds) {
    const child = inventory.tasks.get(id);
    if (child === undefined) {
      finishUnknown = true;
      finishReasons.push({
        code: "TASK_CHILD_UNVERIFIED",
        message: "A subtask source is missing from the observed inventory; its state is unknown.",
        id,
      });
      continue;
    }
    children.push(child);
  }
  const openChildren = children.filter(
    (child) => !["completed", "cancelled"].includes(child.object.status),
  );
  if (openChildren.length > 0) {
    finishBlocked = true;
    finishReasons.push({
      code: "TASK_CHILDREN_OPEN",
      message: `${openChildren.length} subtasks remain open; parent completion is always explicit.`,
      id: item.id,
    });
  }
  let dod: Awaited<ReturnType<typeof assessVerification>> | undefined;
  if ((item.acceptanceItems?.length ?? 0) === 0) {
    finishUnknown = true;
    finishReasons.push({
      code: "TASK_DOD_UNDEFINED",
      message: "The task has no identified definition-of-done checklist to verify.",
      id: item.id,
    });
  }
  try {
    dod = await assessVerification(facade, item.id, evidenceOptions, signal);
    if (dod.checksum !== source.checksum || dod.consistency === "changed-during-read") {
      finishUnknown = true;
      finishReasons.push({
        code: "TASK_DOD_CHANGED",
        message:
          "The task or its referenced criteria changed while checking the definition of done.",
        id: item.id,
      });
    } else if (!dod.currentPassingSupport) {
      finishUnknown = true;
      finishReasons.push({
        code: "TASK_DOD_UNSUPPORTED",
        message:
          "Current passing evidence is required for every identified definition-of-done criterion; legacy verification flags are insufficient.",
        id: item.id,
      });
    }
  } catch {
    signal?.throwIfAborted();
    finishUnknown = true;
    finishReasons.push({
      code: "TASK_DOD_UNAVAILABLE",
      message: "Definition-of-done support could not be assessed safely.",
      id: item.id,
    });
  }
  const finishDependencies: {
    id: string;
    state: TaskReadinessState;
    path?: string;
    checksum?: string;
  }[] = [];
  for (const id of item.task.requiresToFinish) {
    signal?.throwIfAborted();
    const target = inventory.tasks.get(id);
    if (!target) {
      finishUnknown = true;
      finishDependencies.push({ id, state: "indeterminate" });
      finishReasons.push({
        code: "TASK_FINISH_TARGET_UNRESOLVED",
        message: "A requires-to-finish target is not a complete, unique task source.",
        id,
      });
    } else if (target.object.status !== "completed" || target.object.retiredAt !== null) {
      finishBlocked = true;
      finishDependencies.push({
        id,
        state: "blocked",
        path: target.path,
        checksum: target.checksum,
      });
      finishReasons.push({
        code: "TASK_FINISH_TARGET_OPEN",
        message:
          "A requires-to-finish target must be current and completed; cancellation does not satisfy it.",
        id,
      });
    } else {
      try {
        const support = await assessVerification(facade, id, evidenceOptions, signal);
        const ready =
          support.checksum === target.checksum &&
          support.consistency !== "changed-during-read" &&
          support.currentPassingSupport;
        finishUnknown ||= !ready;
        finishDependencies.push({
          id,
          state: ready ? "ready" : "indeterminate",
          path: target.path,
          checksum: target.checksum,
        });
        if (!ready)
          finishReasons.push({
            code: "TASK_FINISH_TARGET_UNSUPPORTED",
            message: "A requires-to-finish target lacks stable, current passing evidence.",
            id,
          });
      } catch {
        signal?.throwIfAborted();
        finishUnknown = true;
        finishDependencies.push({
          id,
          state: "indeterminate",
          path: target.path,
          checksum: target.checksum,
        });
        finishReasons.push({
          code: "TASK_FINISH_TARGET_UNREADABLE",
          message: "A requires-to-finish target could not be assessed safely.",
          id,
        });
      }
    }
  }
  // Recheck the membership sources as well as the task. Evidence assessment rechecks
  // its own criterion and file revisions; child states come from the single scan.
  for (const context of [source, queue, project]) {
    if (context === undefined) continue;
    try {
      const latest = await facade.get(context.type, context.object.id, signal);
      if (latest.partial || latest.assurance || latest.checksum !== context.checksum)
        throw new FrameworkError("SOURCE_CHANGED", "Task context changed.");
    } catch {
      signal?.throwIfAborted();
      startUnknown = finishUnknown = true;
      const reason = {
        code: "TASK_CONTEXT_CHANGED",
        message: "A task, queue or project source changed or became unreadable during inspection.",
        id: context.object.id,
      };
      startReasons.push(reason);
      finishReasons.push(reason);
    }
  }
  return {
    id: item.id,
    path: source.path,
    checksum: source.checksum,
    start: {
      state: readinessState(startBlocked, startUnknown),
      unknown: startUnknown,
      reasons: startReasons.slice(0, REPORT_LIMIT).map(reasonPreview),
      omittedReasons: Math.max(0, startReasons.length - REPORT_LIMIT),
      dependencies: native?.dependencies.slice(0, REPORT_LIMIT) ?? [],
      omittedDependencies: Math.max(0, (native?.dependencies.length ?? 0) - REPORT_LIMIT),
    },
    finish: {
      state: readinessState(finishBlocked, finishUnknown),
      unknown: finishUnknown,
      reasons: finishReasons.slice(0, REPORT_LIMIT).map(reasonPreview),
      omittedReasons: Math.max(0, finishReasons.length - REPORT_LIMIT),
      stages: {
        required: item.task.stages.filter((stage) => stage.required).length,
        incomplete: openStages.map((stage) => ({ id: stage.id, status: stage.status })),
      },
      children: {
        total: children.length,
        closed: children.length - openChildren.length,
        open: openChildren.slice(0, REPORT_LIMIT).map((child) => ({
          id: child.object.id,
          status: child.object.status,
          path: child.path,
          checksum: child.checksum,
        })),
        omitted: Math.max(0, openChildren.length - REPORT_LIMIT),
      },
      dependencies: finishDependencies,
      dod:
        dod === undefined
          ? null
          : {
              currentPassingSupport: dod.currentPassingSupport,
              criteria: dod.criteria.slice(0, REPORT_LIMIT).map((criterion) => ({
                ...criterion,
                reasons: criterion.reasons.slice(0, 20).map(reasonPreview),
                omittedReasons: Math.max(0, criterion.reasons.length - 20),
              })),
              omittedCriteria: Math.max(0, dod.criteria.length - REPORT_LIMIT),
              diagnostics: dod.diagnostics,
              history: dod.history,
              policy: dod.policy,
            },
    },
    ...observation(inventory),
    sourceComplete: inventory.complete,
    complete: inventory.complete && !startUnknown && !finishUnknown,
    checkedAt: now.toISOString(),
    authorizationEstablished: false as const,
    acceptanceEstablished: false as const,
    limitations: [
      "Readiness describes the observed sources; claim fencing, write permissions and workflow transitions are checked separately when mutating.",
      "Child states come from one bounded non-transactional source scan. Evidence freshness covers declared inputs and does not establish independent execution or owner acceptance.",
    ],
  };
}
