import { describe, expect, test } from "bun:test";
import type { PlanningRow, PlanningTask } from "../../subsystems/progress/planning/contracts.ts";
import { sortPlanningRows } from "../client/planning-view-operations.js";

function task(overrides: Partial<PlanningTask> = {}): PlanningTask {
  return {
    sourceId: "source",
    queueId: "queue",
    owner: null,
    status: "planned",
    deadline: null,
    scheduledAt: null,
    startedAt: null,
    completedAt: null,
    ...overrides,
  };
}

function row(id: string, overrides: Partial<PlanningRow> = {}): PlanningRow {
  return {
    id,
    kind: "task",
    label: id,
    parentId: null,
    parentRelationshipId: null,
    depth: 0,
    childIds: [],
    order: 0,
    properties: {},
    startDate: null,
    finishDate: null,
    scheduleId: null,
    scheduleScopeId: null,
    summary: false,
    coverage: { scheduled: 0, total: 0 },
    ...overrides,
  };
}

const ids = (rows: readonly PlanningRow[]) => rows.map((value) => value.id);

function hierarchy(): PlanningRow[] {
  const phase = (id: string, label: string, order: number, childIds: string[]): PlanningRow =>
    row(id, {
      kind: "phase",
      label,
      order,
      childIds,
      summary: true,
    });
  const child = (id: string, label: string, parentId: string, order: number): PlanningRow =>
    row(id, {
      label,
      parentId,
      parentRelationshipId: `contains-${parentId}-${id}`,
      depth: 1,
      order,
      task: task(),
    });
  // Depth-first input in authored (manual) order.
  return [
    phase("p1", "P1", 1, ["c1-zulu", "c1-alpha"]),
    child("c1-zulu", "Zulu", "p1", 1),
    child("c1-alpha", "Alpha", "p1", 2),
    phase("p2", "P2", 2, ["c2-zulu", "c2-alpha"]),
    child("c2-zulu", "Zulu", "p2", 1),
    child("c2-alpha", "Alpha", "p2", 2),
  ];
}

describe("sortPlanningRows", () => {
  test("manual ascending reproduces the authored input order exactly", () => {
    const rows = hierarchy();
    expect(ids(sortPlanningRows(rows, "manual", "asc"))).toEqual(ids(rows));
  });

  test("manual descending inverts the authored sibling order", () => {
    expect(ids(sortPlanningRows(hierarchy(), "manual", "desc"))).toEqual([
      "p2",
      "c2-alpha",
      "c2-zulu",
      "p1",
      "c1-alpha",
      "c1-zulu",
    ]);
  });

  test("name sorts siblings by label within each parent group only", () => {
    const rows = hierarchy();
    expect(ids(sortPlanningRows(rows, "name", "asc"))).toEqual([
      "p1",
      "c1-alpha",
      "c1-zulu",
      "p2",
      "c2-alpha",
      "c2-zulu",
    ]);
    expect(ids(sortPlanningRows(rows, "name", "desc"))).toEqual([
      "p2",
      "c2-zulu",
      "c2-alpha",
      "p1",
      "c1-zulu",
      "c1-alpha",
    ]);
  });

  test("date uses start then finish and keeps undated rows last in both directions", () => {
    const rows = [
      row("late", { order: 3, startDate: "2026-01-03", finishDate: "2026-01-05" }),
      row("finish-only", { order: 1, finishDate: "2026-01-02" }),
      row("undated", { order: 2 }),
      row("early", { order: 4, startDate: "2026-01-01", finishDate: "2026-01-09" }),
    ];
    expect(ids(sortPlanningRows(rows, "date", "asc"))).toEqual([
      "early",
      "finish-only",
      "late",
      "undated",
    ]);
    expect(ids(sortPlanningRows(rows, "date", "desc"))).toEqual([
      "late",
      "finish-only",
      "early",
      "undated",
    ]);
  });

  test("deadline uses the task deadline and falls back to finish date", () => {
    const rows = [
      row("deadline-late", {
        order: 1,
        finishDate: "2026-01-10",
        task: task({ deadline: "2026-02-01" }),
      }),
      row("no-deadline", {
        order: 2,
        finishDate: "2026-01-05",
        task: task({ deadline: null }),
      }),
      row("milestone", {
        kind: "milestone",
        order: 3,
        finishDate: "2026-01-20",
      }),
      row("undated", { order: 4, task: task({ deadline: null }) }),
    ];
    expect(ids(sortPlanningRows(rows, "deadline", "asc"))).toEqual([
      "no-deadline",
      "milestone",
      "deadline-late",
      "undated",
    ]);
    expect(ids(sortPlanningRows(rows, "deadline", "desc"))).toEqual([
      "deadline-late",
      "milestone",
      "no-deadline",
      "undated",
    ]);
  });

  test("deadline ties break by start date, then title", () => {
    const rows = [
      row("b-late-start", {
        label: "Alpha",
        order: 1,
        startDate: "2026-01-20",
        task: task({ deadline: "2026-02-01" }),
      }),
      row("a-early-b", {
        label: "Beta",
        order: 2,
        startDate: "2026-01-10",
        task: task({ deadline: "2026-02-01" }),
      }),
      row("a-early-a", {
        label: "Alpha",
        order: 3,
        startDate: "2026-01-10",
        task: task({ deadline: "2026-02-01" }),
      }),
    ];
    expect(ids(sortPlanningRows(rows, "deadline", "asc"))).toEqual([
      "a-early-a",
      "a-early-b",
      "b-late-start",
    ]);
  });

  test("status follows the progression, with other rows tie-broken by start date then label", () => {
    const withStatus = (id: string, status: string | null, overrides: Partial<PlanningRow> = {}) =>
      row(id, { task: task({ status }), ...overrides });
    const rows = [
      withStatus("cancelled", "cancelled"),
      withStatus("planned", "planned"),
      withStatus("unknown", "review", { startDate: "2026-01-01" }),
      withStatus("blocked", "blocked"),
      withStatus("completed", "completed"),
      withStatus("active", "active"),
      row("phase-other", {
        kind: "phase",
        label: "PhaseOther",
        startDate: "2026-01-02",
        summary: true,
      }),
      withStatus("paused", "paused"),
      withStatus("null-status", null, { startDate: "2026-01-03" }),
    ];
    expect(ids(sortPlanningRows(rows, "status", "asc"))).toEqual([
      "blocked",
      "active",
      "paused",
      "planned",
      "completed",
      "cancelled",
      "unknown",
      "phase-other",
      "null-status",
    ]);
    // Known ranks invert; the other/null group and its tiebreaks stay last/ascending.
    expect(ids(sortPlanningRows(rows, "status", "desc"))).toEqual([
      "cancelled",
      "completed",
      "planned",
      "paused",
      "active",
      "blocked",
      "unknown",
      "phase-other",
      "null-status",
    ]);
  });

  test("rows whose parent is absent from the visible set sort as roots", () => {
    const rows = [
      row("orphan", { label: "Alpha", parentId: "missing", order: 2 }),
      row("root", { label: "Beta", order: 1 }),
    ];
    expect(ids(sortPlanningRows(rows, "name", "asc"))).toEqual(["orphan", "root"]);
    expect(ids(sortPlanningRows(rows, "manual", "asc"))).toEqual(["root", "orphan"]);
  });

  test("equal primary keys fall back to authored order, then label, then input index", () => {
    const rows = [
      row("second-label", { label: "Beta", order: 2, startDate: "2026-01-01" }),
      row("first-label", { label: "Alpha", order: 1, startDate: "2026-01-01" }),
      row("same-order-a", { label: "Same", order: 3, startDate: "2026-01-01" }),
      row("same-order-b", { label: "Same", order: 3, startDate: "2026-01-01" }),
    ];
    // Date ties keep authored order (not label) first; identical order+label keep input order.
    expect(ids(sortPlanningRows(rows, "date", "desc"))).toEqual([
      "first-label",
      "second-label",
      "same-order-a",
      "same-order-b",
    ]);
  });

  test("empty and single-row inputs return equal rows", () => {
    expect(sortPlanningRows([], "name", "asc")).toEqual([]);
    const single = [row("only")];
    expect(ids(sortPlanningRows(single, "status", "desc"))).toEqual(["only"]);
  });

  test("does not mutate the input array or reorder the row objects in place", () => {
    const rows = hierarchy();
    const beforeIds = ids(rows);
    const beforeOrders = rows.map((value) => value.order);
    const result = sortPlanningRows(rows, "name", "desc");
    expect(ids(rows)).toEqual(beforeIds);
    expect(rows.map((value) => value.order)).toEqual(beforeOrders);
    expect(result).not.toBe(rows);
    // Result reuses the same row objects; only their sequence in a new array changes.
    expect(new Set(result)).toEqual(new Set(rows));
  });
});
