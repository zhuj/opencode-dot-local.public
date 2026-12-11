import { describe, expect, test } from "bun:test";
import type { PlanningRow } from "../../subsystems/progress/planning/contracts.ts";
import {
  planningBar,
  planningRowWindow,
  planningTimeline,
  planningVisibleRows,
} from "../planning-gantt-layout.js";

const row = (id: string, values: Partial<PlanningRow> = {}): PlanningRow => ({
  id,
  label: id,
  kind: "task",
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
  coverage: { scheduled: 0, total: 1 },
  ...values,
});

describe("planning Gantt geometry", () => {
  test("inclusive task days survive DST; milestone is an event at its calendar day", () => {
    const task = row("task", { startDate: "2026-03-28", finishDate: "2026-03-30" });
    const event = row("event", {
      kind: "milestone",
      startDate: "2026-03-30",
      finishDate: "2026-03-30",
    });
    const timeline = planningTimeline([task, event], "2026-03-29", 20);
    expect(planningBar(task, timeline)?.width).toBe(60);
    expect(planningBar(event, timeline)).toEqual({ x: 110, width: 0, event: true });
  });
  test("empty timelines are usable and large date ranges stay finite", () => {
    expect(planningTimeline([], "2026-11-27", 20).days).toBe(35);
    const timeline = planningTimeline(
      [row("wide", { startDate: "0001-01-01", finishDate: "9999-12-31" })],
      "2026-11-27",
      48,
    );
    expect(timeline.width).toBeLessThanOrEqual(2_000_000);
    expect(Number.isFinite(timeline.pixelsPerDay)).toBe(true);
    const fitted = planningTimeline(
      [row("wide", { startDate: "0001-01-01", finishDate: "9999-12-31" })],
      "2026-11-27",
      48,
      { fitWidth: 600 },
    );
    expect(fitted.width).toBeCloseTo(600, 6);
    expect(
      planningBar(row("wide", { startDate: "0001-01-01", finishDate: "9999-12-31" }), fitted)
        ?.width,
    ).toBeCloseTo(600, 6);
  });
  test("virtualization bounds work by viewport instead of model size", () => {
    const window = planningRowWindow(50_000, 230_000, 800);
    expect(window.finish - window.start).toBeLessThan(35);
    expect(window.start).toBeGreaterThan(4_900);
    expect(planningRowWindow(0, 100, 800)).toEqual({ start: 0, finish: 0 });
  });
  test("collapse and membership alter visible rows without modifying their canonical hierarchy", () => {
    const rows = [
      row("scope", { kind: "scope", summary: true, childIds: ["phase"] }),
      row("phase", { kind: "phase", parentId: "scope", depth: 1, childIds: ["task"] }),
      row("task", { parentId: "phase", depth: 2 }),
    ];
    expect(
      planningVisibleRows(rows, new Set(["scope", "phase", "task"]), new Set(["phase"])).map(
        (item) => item.id,
      ),
    ).toEqual(["scope", "phase"]);
    expect(planningVisibleRows(rows, new Set(["task"]), new Set())[0]?.depth).toBe(0);
    expect(rows[2]?.depth).toBe(2);
  });
});
