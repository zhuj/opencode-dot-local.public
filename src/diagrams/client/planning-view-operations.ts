import type { PlanningRow } from "../../subsystems/progress/planning/contracts.ts";
import type { ModelDocument, Operation } from "../contracts.js";
import { planningVisibleRows } from "../planning-gantt-layout.js";
import { ALL_VIEW_ID } from "../projections.js";

/** Hidden group occurrences cannot keep their still-included descendants collapsed. */
export function planningRowsInView(
  rows: readonly PlanningRow[],
  included: ReadonlySet<string>,
  collapsed: ReadonlySet<string>,
): PlanningRow[] {
  return planningVisibleRows(
    rows,
    included,
    new Set([...collapsed].filter((id) => included.has(id))),
  );
}

export type PlanningSortMode = "manual" | "name" | "date" | "deadline" | "status";
export type PlanningSortDirection = "asc" | "desc";

// Progression rank for status sorting; anything absent or unrecognized ranks as "other".
const STATUS_RANK: Readonly<Record<string, number>> = {
  blocked: 0,
  active: 1,
  paused: 2,
  planned: 3,
  completed: 4,
  cancelled: 5,
};
const STATUS_OTHER = 6;

interface SortEntry {
  row: PlanningRow;
  index: number;
}

const compareStrings = (left: string, right: string): number =>
  left < right ? -1 : left > right ? 1 : 0;

const dateKey = (row: PlanningRow): string | null => row.startDate ?? row.finishDate;
const deadlineKey = (row: PlanningRow): string | null => row.task?.deadline ?? row.finishDate;
const statusKey = (row: PlanningRow): number => {
  const status = row.task?.status;
  return status === null || status === undefined
    ? STATUS_OTHER
    : (STATUS_RANK[status] ?? STATUS_OTHER);
};

/**
 * Compare nullable date-like keys: missing keys stay last in both directions;
 * present keys invert with `desc`.
 */
function compareNullableKey(
  left: string | null,
  right: string | null,
  direction: PlanningSortDirection,
): number {
  if (left === null && right === null) return 0;
  if (left === null) return 1;
  if (right === null) return -1;
  const order = compareStrings(left, right);
  return direction === "desc" ? -order : order;
}

function comparePrimary(
  left: SortEntry,
  right: SortEntry,
  mode: PlanningSortMode,
  direction: PlanningSortDirection,
): number {
  const sign = direction === "desc" ? -1 : 1;
  switch (mode) {
    case "manual":
      return sign * (left.row.order - right.row.order);
    case "name":
      return sign * left.row.label.localeCompare(right.row.label);
    case "date":
      return compareNullableKey(dateKey(left.row), dateKey(right.row), direction);
    case "deadline":
      return compareNullableKey(deadlineKey(left.row), deadlineKey(right.row), direction);
    case "status": {
      const leftRank = statusKey(left.row),
        rightRank = statusKey(right.row);
      // The other/null group stays last in both directions, like a missing key.
      if (leftRank === STATUS_OTHER && rightRank === STATUS_OTHER) return 0;
      if (leftRank === STATUS_OTHER) return 1;
      if (rightRank === STATUS_OTHER) return -1;
      return sign * (leftRank - rightRank);
    }
  }
}

/**
 * Tiebreaks are manual-relative and never invert with direction: authored
 * `order`, then label, then input index. Status and deadline instead break
 * ties by start date (missing last), then label, then authored order and
 * input index — so the default deadline order is deadline, start, title.
 * Manual itself is stable by input index after `order`, so ascending manual
 * reproduces an already authored-ordered input exactly.
 */
function compareTiebreak(left: SortEntry, right: SortEntry, mode: PlanningSortMode): number {
  if (mode === "manual") return left.index - right.index;
  if (mode === "status" || mode === "deadline") {
    const byDate = compareNullableKey(dateKey(left.row), dateKey(right.row), "asc");
    if (byDate !== 0) return byDate;
    const byLabel = left.row.label.localeCompare(right.row.label);
    if (byLabel !== 0) return byLabel;
  } else {
    if (left.row.order !== right.row.order) return left.row.order - right.row.order;
    const byLabel = left.row.label.localeCompare(right.row.label);
    if (byLabel !== 0) return byLabel;
  }
  if ((mode === "status" || mode === "deadline") && left.row.order !== right.row.order)
    return left.row.order - right.row.order;
  return left.index - right.index;
}

const compareEntries =
  (mode: PlanningSortMode, direction: PlanningSortDirection) =>
  (left: SortEntry, right: SortEntry): number =>
    comparePrimary(left, right, mode, direction) || compareTiebreak(left, right, mode);

/**
 * View-only hierarchical sibling sort. The forest is rebuilt from `parentId`
 * (rows whose parent is absent from `rows` are roots), each sibling group is
 * sorted by `mode`/`direction`, and the result is flattened depth-first, so a
 * row never leaves its parent group. Input array and row objects are untouched.
 */
export function sortPlanningRows(
  rows: readonly PlanningRow[],
  mode: PlanningSortMode,
  direction: PlanningSortDirection,
): PlanningRow[] {
  if (rows.length < 2) return [...rows];
  const entries: SortEntry[] = rows.map((row, index) => ({ row, index }));
  const visible = new Set(rows.map((row) => row.id));
  const children = new Map<string, SortEntry[]>();
  const roots: SortEntry[] = [];
  for (const entry of entries) {
    const parentId = entry.row.parentId;
    if (parentId === null || !visible.has(parentId)) roots.push(entry);
    else {
      const siblings = children.get(parentId) ?? [];
      siblings.push(entry);
      children.set(parentId, siblings);
    }
  }
  const compare = compareEntries(mode, direction);
  roots.sort(compare);
  for (const siblings of children.values()) siblings.sort(compare);

  const result: PlanningRow[] = [];
  const visited = new Set<SortEntry>();
  const visit = (entry: SortEntry): void => {
    if (visited.has(entry)) return;
    visited.add(entry);
    result.push(entry.row);
    for (const child of children.get(entry.row.id) ?? []) visit(child);
  };
  for (const root of roots) visit(root);
  // Defensive: a parent cycle would leave rows unreachable from any root.
  while (visited.size < entries.length) {
    const remaining = entries.filter((entry) => !visited.has(entry)).sort(compare);
    const first = remaining[0];
    if (!first) break;
    visit(first);
  }
  return result;
}

/** A Gantt row aggregates every occurrence of its canonical object in this view. */
export function planningRemoveViewObjectsOperations(
  document: ModelDocument,
  viewId: string,
  selection: {
    entityIds?: readonly string[];
    relationshipIds?: readonly string[];
    occurrenceIds?: readonly string[];
  },
): Operation[] {
  if (viewId === ALL_VIEW_ID)
    throw new Error(
      "All model always includes every object. Open a saved view to remove a placement.",
    );
  const view = document.views[viewId];
  if (!view) throw new Error("This view is no longer available.");
  const entities = new Set(selection.entityIds ?? []),
    relationships = new Set(selection.relationshipIds ?? []),
    occurrences = new Set(selection.occurrenceIds ?? []);
  const nodes = new Set(
    Object.values(view.nodes)
      .filter((node) => entities.has(node.entityId) || occurrences.has(node.id))
      .map((node) => node.id),
  );
  const edges = Object.values(view.edges).filter(
    (edge) =>
      (relationships.has(edge.relationshipId) || occurrences.has(edge.id)) &&
      !nodes.has(edge.sourceOccurrenceId) &&
      !nodes.has(edge.targetOccurrenceId),
  );
  // Removing a node occurrence already removes incident edge occurrences. Never
  // submit a second removal for an edge that the same atomic batch has removed.
  return [...edges.map((edge) => edge.id), ...nodes].map((occurrenceId) => ({
    kind: "removeOccurrence",
    viewId,
    occurrenceId,
  }));
}
