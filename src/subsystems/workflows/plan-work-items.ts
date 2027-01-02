import { Schema } from "effect";
import { FrameworkError } from "../../lib/errors.ts";
import type { SourceGraphIssue, SourceGraphNode } from "../../lib/source-graph.ts";
import { LIST_LIMIT_MAX, type ObjectFacade, type ReadObject } from "../../lib/types.ts";
import { type WorkItem, WorkItemSchema } from "../progress/schemas.ts";
import { completeWorkItem } from "../progress/source.ts";
import { sourceRevision } from "./publication.ts";
import type { WorkflowSourceRevision } from "./workflow-record-schemas.ts";

export interface PlanWorkItem {
  readonly object: WorkItem;
  readonly revision: WorkflowSourceRevision;
}

export interface PlanWorkItemInventory {
  readonly get: (id: string) => PlanWorkItem | undefined;
  readonly scanIssue: SourceGraphIssue | undefined;
}

function incomplete(issues: readonly SourceGraphIssue[] | undefined) {
  return new FrameworkError(
    "GRAPH_INCOMPLETE",
    "Cannot preflight plan relations without a complete work-item source observation.",
    { issues },
  );
}

const contentIssueCodes = new Set([
  "DUPLICATE_ID",
  "FRONTMATTER",
  "YAML",
  "VALIDATION",
  "PARTIAL",
  "RELATION_VALUE",
]);

function hasOnlyKnownIdentityConflicts(issues: readonly SourceGraphIssue[]) {
  return (
    issues.some(({ code }) => code === "DUPLICATE_ID") &&
    issues.every(({ code }) => contentIssueCodes.has(code))
  );
}

/** Unlike a list, a scoped source graph retains both copies of an ambiguous identity. */
async function loadConflictedWorkItems(
  facade: ObjectFacade,
  maximum: number,
  signal?: AbortSignal,
): Promise<PlanWorkItemInventory> {
  const graph = await facade.sourceGraph?.(signal, ["work_item"]);
  if (!graph || graph.nodes.length > maximum || !hasOnlyKnownIdentityConflicts(graph.issues))
    throw incomplete(graph?.issues);

  const nodes = new Map<string, SourceGraphNode>();
  const duplicatePaths = new Set<string>();
  const duplicates = new Set<string>();
  for (const node of graph.nodes) {
    signal?.throwIfAborted();
    if (node.type !== "work_item") throw incomplete(graph.issues);
    const id = node.id.toLowerCase();
    const previous = nodes.get(id);
    if (previous) {
      duplicates.add(id);
      duplicatePaths.add(previous.source.path);
      duplicatePaths.add(node.source.path);
    } else nodes.set(id, node);
  }
  const duplicateIssues = graph.issues.filter(({ code }) => code === "DUPLICATE_ID");
  if (
    duplicateIssues.some(({ path }) => path === undefined || !duplicatePaths.delete(path)) ||
    duplicatePaths.size
  )
    throw incomplete(graph.issues);

  return {
    scanIssue: graph.issues[0],
    get(id) {
      if (duplicates.has(id))
        throw new FrameworkError("DUPLICATE_ID", `Multiple work-item sources use identity ${id}.`);
      const node = nodes.get(id);
      if (!node) return;
      if (node.partial || !Schema.is(WorkItemSchema)(node.header))
        throw new FrameworkError("VALIDATION_ERROR", "Referenced work item is partial or invalid.");
      return {
        object: node.header,
        revision: { ...node.source, id, type: "work_item" },
      };
    },
  };
}

/** Native gets scan the type on each call; cursor pages reuse a single work-item observation. */
export async function loadPlanWorkItems(
  facade: ObjectFacade,
  signal?: AbortSignal,
): Promise<PlanWorkItemInventory> {
  const sources = new Map<string, ReadObject>();
  const maximum = Math.max(LIST_LIMIT_MAX, facade.listPagination?.maxObjects ?? 0);
  let page = await facade.list("work_item", { limit: LIST_LIMIT_MAX }, signal);
  const { total, issues = [] } = page;
  if (total === null && facade.sourceGraph && hasOnlyKnownIdentityConflicts(issues))
    return loadConflictedWorkItems(facade, maximum, signal);

  let scanIssue: (typeof issues)[number] | undefined = issues[0];
  while (true) {
    signal?.throwIfAborted();
    if (total === null || page.total !== total || total > maximum) throw incomplete(page.issues);
    scanIssue ??= page.issues?.[0];
    for (const source of page.objects) {
      const id = source.object.id.toLowerCase();
      if (sources.has(id)) throw incomplete(page.issues);
      sources.set(id, source);
    }
    const next = page.continuation;
    if (!next && sources.size === total)
      return {
        scanIssue,
        get(id) {
          const source = sources.get(id);
          if (!source) return;
          const work = completeWorkItem(source);
          return { object: work.object, revision: sourceRevision(work) };
        },
      };
    if (
      !next?.cursor ||
      !page.objects.length ||
      next.offset !== sources.size ||
      next.offset >= total
    )
      throw incomplete(page.issues);
    page = await facade.list("work_item", { cursor: next.cursor }, signal);
  }
}
