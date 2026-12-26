import { Schema } from "effect";
import { isValidId } from "../../../lib/base-schema.ts";
import { FrameworkError } from "../../../lib/errors.ts";
import type { SourceGraphNode, SourceGraphSnapshot } from "../../../lib/source-graph.ts";
import type { ObjectFacade, ObjectListResult } from "../../../lib/types.ts";
import { type Project, ProjectSchema } from "../../structree/schemas/project.ts";
import { blockingWorkItemDependencyIds } from "../dependencies.ts";
import { type TaskQueue, TaskQueueSchema, type WorkItem, WorkItemSchema } from "../schemas.ts";
import type { TaskContract } from "./contracts.ts";
import type { OutgoingTaskRelation } from "./relations.ts";

export const TASK_SCAN_MAX = 20_000;

export interface TaskInventoryOptions {
  readonly maxScan?: number;
}

export interface TaskSource {
  readonly type: "work_item";
  readonly object: WorkItem & { readonly task: TaskContract };
  readonly path: string;
  readonly checksum: string;
}

export interface TaskQueueSource {
  readonly type: "task_queue";
  readonly object: TaskQueue;
  readonly path: string;
  readonly checksum: string;
}

export interface TaskProjectSource {
  readonly type: "project";
  readonly object: Project;
  readonly path: string;
  readonly checksum: string;
}

export interface TaskRef {
  readonly type: "project" | "task_queue" | "work_item";
  readonly id: string;
}

export interface TaskEdge {
  readonly kind:
    | "project-queue"
    | "queue-task"
    | "parent"
    | "is-blocked-by"
    | "requires-to-finish"
    | "relates";
  readonly source: TaskRef;
  readonly target: TaskRef;
}

export interface TaskInventoryIssue {
  readonly code: string;
  readonly message: string;
  readonly path?: string;
  readonly id?: string;
  readonly type?: string;
  /** An outgoing typed edge whose target was absent from reliably acquired sources. */
  readonly danglingRelation?: OutgoingTaskRelation;
}

/** One source observation. Maps never select an owner for an ambiguous identity. */
export interface TaskInventory {
  readonly tasks: ReadonlyMap<string, TaskSource>;
  readonly queues: ReadonlyMap<string, TaskQueueSource>;
  readonly projects: ReadonlyMap<string, TaskProjectSource>;
  readonly children: ReadonlyMap<string, readonly string[]>;
  /** Native work items remain independent; these links cannot silently disappear. */
  readonly legacyChildren: ReadonlyMap<string, readonly string[]>;
  readonly legacyDependents: ReadonlyMap<string, readonly string[]>;
  readonly tasksByQueue: ReadonlyMap<string, readonly string[]>;
  readonly queuesByProject: ReadonlyMap<string, readonly string[]>;
  readonly edges: readonly TaskEdge[];
  readonly outgoing: ReadonlyMap<string, readonly TaskEdge[]>;
  readonly incoming: ReadonlyMap<string, readonly TaskEdge[]>;
  /** True only with complete, readable, unambiguous task-relevant source observations. */
  readonly acquisitionComplete: boolean;
  /** Both source acquisition and task graph integrity are complete. */
  readonly complete: boolean;
  readonly issues: readonly TaskInventoryIssue[];
  readonly observedAt: string;
  readonly consistency: "non-transactional";
  readonly scanned: number;
  readonly observed: number;
  readonly maxScan: number;
}

const relevantTypes: readonly string[] = Object.freeze(["project", "task_queue", "work_item"]);
export const taskRefKey = (ref: { readonly type: string; readonly id: string }): string =>
  JSON.stringify([ref.type, ref.id]);
export const compareTaskIds = (left: string, right: string): number =>
  left < right ? -1 : left > right ? 1 : 0;

function append<K, V>(map: Map<K, V[]>, key: K, value: V): void {
  const values = map.get(key);
  if (values) values.push(value);
  else map.set(key, [value]);
}

/** Custom facades without sourceGraph still get bounded, honest source pagination. */
async function listSnapshot(
  facade: ObjectFacade,
  maxScan: number,
  signal?: AbortSignal,
): Promise<SourceGraphSnapshot> {
  const nodes: SourceGraphNode[] = [];
  const issues: TaskInventoryIssue[] = [];
  let complete = true;
  const observedAt = new Date().toISOString();
  for (const type of relevantTypes) {
    let offset = 0;
    let cursor: string | undefined;
    while (true) {
      signal?.throwIfAborted();
      const remaining = maxScan - nodes.length;
      if (remaining <= 0) {
        complete = false;
        issues.push({
          code: "TASK_SCAN_LIMIT",
          message: "Task source inspection reached its budget.",
        });
        break;
      }
      let page: ObjectListResult;
      try {
        page = await facade.list(
          type,
          {
            // Constant page size: a continuation cursor pins the original
            // page limit, so shrinking it here would fail the continuation
            // and invent an unreadable-source error. The budget is enforced
            // on returned rows below (slice + over-budget break).
            limit: 1000,
            offset,
            ...(cursor === undefined ? {} : { cursor }),
            cursorScope: "tasks-inventory-v1",
          },
          signal,
        );
      } catch {
        signal?.throwIfAborted();
        complete = false;
        issues.push({
          code: "TASK_SOURCE_UNREADABLE",
          message: `Could not inspect ${type} sources.`,
        });
        break;
      }
      complete &&= page.complete !== false;
      const pageIssues = page.issues ?? [];
      // The source-graph path requires zero issues for completeness; keep both
      // facade modes consistent so benign diagnostics never pass as a complete graph.
      if (pageIssues.length > 0) complete = false;
      issues.push(...pageIssues);
      for (const stored of page.objects.slice(0, remaining)) {
        const unverified = stored.assurance !== undefined;
        if (unverified)
          issues.push({
            code: "TASK_SOURCE_UNVERIFIED",
            message:
              "Source identity is unverified; this object is excluded from the task inventory.",
            path: stored.path,
          });
        nodes.push({
          type: stored.type,
          id: stored.object.id,
          header: { ...stored.object },
          source: { path: stored.path, checksum: stored.checksum },
          partial: stored.partial === true || unverified,
          references: [],
        });
      }
      if (page.objects.length > remaining) {
        complete = false;
        issues.push({
          code: "TASK_SCAN_LIMIT",
          message: "The facade returned more sources than the inspection budget.",
        });
        break;
      }
      const next =
        page.continuation ??
        (page.total !== null && offset + page.objects.length < page.total
          ? { offset: offset + page.objects.length }
          : undefined);
      if (!next) break;
      if (next.offset <= offset || page.objects.length === 0) {
        complete = false;
        issues.push({
          code: "TASK_PAGINATION_STALLED",
          message: "Source pagination did not advance; remaining task sources are unknown.",
        });
        break;
      }
      offset = next.offset;
      cursor = next.cursor;
    }
  }
  return { nodes, complete, issues, observedAt, consistency: "non-transactional" };
}

/**
 * Project task semantics once from source headers. The generic progress registry and
 * library relation model remain independent of queue and task-specific edge types.
 */
export async function loadTaskInventory(
  facade: ObjectFacade,
  options: TaskInventoryOptions = {},
  signal?: AbortSignal,
): Promise<TaskInventory> {
  const maxScan = options.maxScan ?? TASK_SCAN_MAX;
  if (!Number.isSafeInteger(maxScan) || maxScan < 1 || maxScan > TASK_SCAN_MAX)
    throw new FrameworkError(
      "VALIDATION_ERROR",
      `Task inspection maxScan must be 1..${TASK_SCAN_MAX}.`,
    );
  signal?.throwIfAborted();
  const snapshot = facade.sourceGraph
    ? await facade.sourceGraph(signal, relevantTypes)
    : await listSnapshot(facade, maxScan, signal);
  signal?.throwIfAborted();
  const issues: TaskInventoryIssue[] = [...snapshot.issues];
  // A legacy graph provider may ignore the selector. Never reinterpret its verdict or
  // discard an issue merely because its path looks unrelated to task inventory.
  let acquisitionComplete = snapshot.complete && issues.length === 0;
  const observations: SourceGraphNode[] = [];
  const seen = new Set<string>();
  const ambiguous = new Set<string>();
  const scannedByType = new Map<string, number>();
  let observed = 0;
  // Identity detection includes observations beyond the validation budget, so a
  // truncated duplicate can never turn a visible source into a unique owner.
  for (const node of snapshot.nodes) {
    signal?.throwIfAborted();
    if (!relevantTypes.includes(node.type)) continue;
    observed++;
    scannedByType.set(node.type, (scannedByType.get(node.type) ?? 0) + 1);
    const key = taskRefKey(node);
    if (seen.has(key)) ambiguous.add(key);
    seen.add(key);
    if (observations.length < maxScan) observations.push(node);
  }
  if (observed > maxScan) {
    acquisitionComplete = false;
    issues.push({
      code: "TASK_SCAN_LIMIT",
      message: `Inspected ${maxScan} of ${observed} observed sources (${[...scannedByType]
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([type, count]) => `${type}=${count}`)
        .join(", ")}).`,
    });
  }
  const tasks = new Map<string, TaskSource>();
  const queues = new Map<string, TaskQueueSource>();
  const projects = new Map<string, TaskProjectSource>();
  const legacyChildren = new Map<string, string[]>();
  const legacyDependents = new Map<string, string[]>();
  const legacyParentSources: { id: string; parentId: string; path: string }[] = [];
  const reportedDuplicates = new Set<string>();
  for (const node of observations) {
    signal?.throwIfAborted();
    const key = taskRefKey(node);
    const problem = (code: string, message: string) => {
      acquisitionComplete = false;
      issues.push({ code, message, type: node.type, id: node.id, path: node.source.path });
    };
    if (ambiguous.has(key)) {
      if (!reportedDuplicates.has(key)) {
        problem(
          "TASK_SOURCE_AMBIGUOUS",
          "Multiple sources declare this identity; no editable owner was selected.",
        );
        reportedDuplicates.add(key);
      }
      continue;
    }
    if (node.partial || !isValidId(node.id) || node.header.id !== node.id) {
      problem(
        "TASK_SOURCE_PARTIAL",
        "The source is partial or its identity is not safely established.",
      );
      continue;
    }
    if (node.type === "work_item") {
      if (!Schema.is(WorkItemSchema)(node.header)) {
        problem("TASK_SOURCE_INVALID", "The work-item source does not satisfy its schema.");
      } else if (node.header.task !== undefined) {
        tasks.set(node.id, {
          type: "work_item",
          object: { ...node.header, task: node.header.task },
          ...node.source,
        });
      } else {
        const parentId = node.header.relations.parent?.toLowerCase();
        if (parentId !== undefined) {
          append(legacyChildren, parentId, node.id);
          legacyParentSources.push({ id: node.id, parentId, path: node.source.path });
        }
        for (const target of new Set(
          blockingWorkItemDependencyIds(node.header.relations.dependencies).map((id) =>
            id.toLowerCase(),
          ),
        ))
          append(legacyDependents, target, node.id);
      }
    } else if (node.type === "task_queue") {
      if (!Schema.is(TaskQueueSchema)(node.header))
        problem("TASK_SOURCE_INVALID", "The queue source does not satisfy its schema.");
      else queues.set(node.id, { type: "task_queue", object: node.header, ...node.source });
    } else if (!Schema.is(ProjectSchema)(node.header)) {
      problem("TASK_SOURCE_INVALID", "The project source does not satisfy its schema.");
    } else projects.set(node.id, { type: "project", object: node.header, ...node.source });
  }
  for (const source of legacyParentSources) {
    if (!tasks.has(source.parentId)) continue;
    issues.push({
      code: "TASK_LEGACY_CHILD",
      message: `Legacy work item ${source.id} names queued task ${source.parentId} as its parent. Mixed task/legacy hierarchies require explicit repair; this child is not an editable task.`,
      type: "work_item",
      id: source.id,
      path: source.path,
    });
  }
  const children = new Map<string, string[]>();
  const tasksByQueue = new Map<string, string[]>();
  const queuesByProject = new Map<string, string[]>();
  const edges: TaskEdge[] = [];
  const outgoing = new Map<string, TaskEdge[]>();
  const incoming = new Map<string, TaskEdge[]>();
  const addEdge = (edge: TaskEdge) => {
    edges.push(edge);
    append(outgoing, taskRefKey(edge.source), edge);
    append(incoming, taskRefKey(edge.target), edge);
  };
  const invalidRelation = (
    source: TaskSource | TaskQueueSource,
    issue: Pick<TaskInventoryIssue, "code" | "message" | "danglingRelation">,
  ) => {
    issues.push({ ...issue, type: source.type, id: source.object.id, path: source.path });
  };
  const orderedQueues = [...queues.values()].sort((left, right) =>
    compareTaskIds(left.object.id, right.object.id),
  );
  const orderedTasks = [...tasks.values()].sort((left, right) =>
    compareTaskIds(left.object.id, right.object.id),
  );
  for (const queue of orderedQueues) {
    const projectId = queue.object.relations.project;
    append(queuesByProject, projectId, queue.object.id);
    addEdge({
      kind: "project-queue",
      source: { type: "project", id: projectId },
      target: { type: "task_queue", id: queue.object.id },
    });
    if (!projects.has(projectId))
      invalidRelation(queue, {
        code: "TASK_PROJECT_UNRESOLVED",
        message:
          "The queue's owning project is missing, ambiguous, invalid or outside the scan budget.",
      });
  }
  for (const source of orderedTasks) {
    signal?.throwIfAborted();
    const item = source.object;
    const ref: TaskRef = { type: "work_item", id: item.id };
    const queue = queues.get(item.task.queueId);
    append(tasksByQueue, item.task.queueId, item.id);
    addEdge({
      kind: "queue-task",
      source: { type: "task_queue", id: item.task.queueId },
      target: ref,
    });
    if (!queue)
      invalidRelation(source, {
        code: "TASK_QUEUE_UNRESOLVED",
        message: "The task's queue is missing, ambiguous, invalid or outside the scan budget.",
      });
    if (item.relations.parent !== null) {
      append(children, item.relations.parent, item.id);
      addEdge({
        kind: "parent",
        source: { type: "work_item", id: item.relations.parent },
        target: ref,
      });
      const parent = tasks.get(item.relations.parent);
      if (!parent)
        invalidRelation(source, {
          code: "TASK_PARENT_UNRESOLVED",
          message: "The parent is not a uniquely resolved task.",
        });
      else if (parent.object.task.queueId !== item.task.queueId)
        invalidRelation(source, {
          code: "TASK_PARENT_QUEUE",
          message: "A task and its parent must belong to the same queue.",
        });
      if (item.relations.parent === item.id)
        invalidRelation(source, {
          code: "TASK_SELF_RELATION",
          message: "A task cannot be its own parent.",
        });
    }
    for (const [kind, targets] of [
      ["is-blocked-by", blockingWorkItemDependencyIds(item.relations.dependencies)],
      ["requires-to-finish", item.task.requiresToFinish],
      ["relates", item.task.relatesTo],
    ] as const) {
      for (const id of targets) {
        const targetRef = { type: "work_item", id } as const;
        addEdge({ kind, source: ref, target: targetRef });
        const target = tasks.get(id);
        if (!target)
          invalidRelation(source, {
            code: "TASK_RELATION_UNRESOLVED",
            message: `The ${kind} target ${id} is not a uniquely resolved task.`,
            ...(acquisitionComplete && !seen.has(taskRefKey(targetRef))
              ? { danglingRelation: { kind, targetId: id } }
              : {}),
          });
        else {
          const targetQueue = queues.get(target.object.task.queueId);
          if (
            queue &&
            targetQueue &&
            queue.object.relations.project !== targetQueue.object.relations.project
          )
            invalidRelation(source, {
              code: "TASK_RELATION_PROJECT",
              message: `The ${kind} target ${id} belongs to another project.`,
            });
        }
        if (id === item.id)
          invalidRelation(source, {
            code: "TASK_SELF_RELATION",
            message: `A task cannot declare ${kind} toward itself.`,
          });
      }
    }
  }
  for (const index of [children, legacyChildren, legacyDependents, tasksByQueue, queuesByProject])
    for (const ids of index.values()) ids.sort(compareTaskIds);
  // Kahn's algorithm is iterative and linear, including for long imported chains.
  // Parents wait for children to close; combine those edges with prerequisites to
  // detect deadlocks spanning both task hierarchy and explicit dependencies.
  const indegree = new Map([...tasks.keys()].map((id) => [id, 0]));
  const prerequisites = new Map<string, string[]>();
  for (const edge of edges) {
    if (!["parent", "is-blocked-by", "requires-to-finish"].includes(edge.kind)) continue;
    if (!tasks.has(edge.source.id) || !tasks.has(edge.target.id)) continue;
    append(prerequisites, edge.source.id, edge.target.id);
    indegree.set(edge.target.id, (indegree.get(edge.target.id) ?? 0) + 1);
  }
  const ready = [...indegree].filter(([, degree]) => degree === 0).map(([id]) => id);
  for (let index = 0; index < ready.length; index++) {
    signal?.throwIfAborted();
    const id = ready[index];
    if (id === undefined) continue;
    for (const target of prerequisites.get(id) ?? []) {
      const degree = (indegree.get(target) ?? 0) - 1;
      indegree.set(target, degree);
      if (degree === 0) ready.push(target);
    }
  }
  if (ready.length < tasks.size) {
    issues.push({
      code: "TASK_DEPENDENCY_CYCLE",
      message: "Task hierarchy and prerequisite edges contain a completion deadlock or cycle.",
    });
  }
  return {
    tasks,
    queues,
    projects,
    children,
    legacyChildren,
    legacyDependents,
    tasksByQueue,
    queuesByProject,
    edges,
    outgoing,
    incoming,
    acquisitionComplete,
    complete: acquisitionComplete && issues.length === 0,
    issues,
    observedAt: snapshot.observedAt,
    consistency: "non-transactional",
    scanned: observations.length,
    observed,
    maxScan,
  };
}
