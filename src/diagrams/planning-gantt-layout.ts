import type { PlanningRow } from "../subsystems/progress/planning/contracts.ts";
import { planningDay } from "../subsystems/progress/planning/model.ts";

export const PLANNING_ROW_HEIGHT = 46;
export const PLANNING_HEADER_HEIGHT = 58;
const DAY = 86_400_000;

export interface PlanningTimeline {
  startDay: number;
  finishDay: number;
  days: number;
  pixelsPerDay: number;
  width: number;
}
export interface PlanningBar {
  x: number;
  width: number;
  event: boolean;
}

/** Geometry uses UTC epoch days, so DST never changes calendar-day widths. */
export function planningTimeline(
  rows: readonly PlanningRow[],
  today: string,
  requestedPixelsPerDay: number,
  options: { fitWidth?: number; horizonStart?: string; horizonFinish?: string } = {},
): PlanningTimeline {
  const fallback = planningDay(today) ?? 0;
  let start = Infinity,
    finish = -Infinity;
  for (const row of rows) {
    const left = planningDay(row.startDate),
      right = planningDay(row.finishDate);
    if (left !== null && right !== null && right >= left) {
      start = Math.min(start, left);
      finish = Math.max(finish, right);
    }
    const deadline = planningDay(row.task?.deadline?.slice(0, 10));
    if (deadline !== null) {
      start = Math.min(start, deadline);
      finish = Math.max(finish, deadline);
    }
  }
  if (!Number.isFinite(start)) {
    start = fallback - 7;
    finish = fallback + 27;
  } else {
    start -= 3;
    finish += 3;
  }
  const horizonStart = planningDay(options.horizonStart),
    horizonFinish = planningDay(options.horizonFinish);
  if (horizonStart !== null && horizonFinish !== null && horizonFinish >= horizonStart) {
    start = horizonStart;
    finish = horizonFinish;
  }
  // Keep padding inside the supported four-digit calendar.
  start = Math.max(-719162, start);
  finish = Math.min(2932896, finish);
  const days = Math.max(1, finish - start + 1);
  const requested =
    options.fitWidth === undefined
      ? requestedPixelsPerDay
      : Math.min(48, Math.max(1, options.fitWidth) / days);
  // Even extremely distant valid dates stay inside browser layout limits.
  const pixelsPerDay = Math.min(
    2_000_000 / days,
    Math.max(options.fitWidth === undefined ? 0.01 : Number.EPSILON, requested),
  );
  return {
    startDay: start,
    finishDay: finish,
    days,
    pixelsPerDay,
    width: Math.min(2_000_000, days * pixelsPerDay),
  };
}

export function planningBar(
  row: Pick<PlanningRow, "startDate" | "finishDate" | "kind">,
  timeline: PlanningTimeline,
): PlanningBar | undefined {
  const start = planningDay(row.startDate),
    finish = planningDay(row.finishDate);
  if (start === null || finish === null || finish < start) return;
  const event = row.kind === "milestone" || row.kind === "syncpoint";
  return {
    x: (start - timeline.startDay + (event ? 0.5 : 0)) * timeline.pixelsPerDay,
    width: event ? 0 : (finish - start + 1) * timeline.pixelsPerDay,
    event,
  };
}

export const planningDateAt = (day: number): string =>
  new Date(day * DAY).toISOString().slice(0, 10);

/** A bounded render window with overscan; selected cells can be retained independently. */
export function planningRowWindow(
  count: number,
  scrollTop: number,
  height: number,
  overscan = 6,
): { start: number; finish: number } {
  const start = Math.max(
    0,
    Math.floor(Math.max(0, scrollTop - PLANNING_HEADER_HEIGHT) / PLANNING_ROW_HEIGHT) - overscan,
  );
  const finish = Math.min(
    count,
    Math.ceil((scrollTop + Math.max(0, height)) / PLANNING_ROW_HEIGHT) + overscan,
  );
  return { start: Math.min(start, count), finish: Math.max(Math.min(start, count), finish) };
}

export function planningVisibleRows(
  rows: readonly PlanningRow[],
  included: ReadonlySet<string>,
  collapsed: ReadonlySet<string>,
): PlanningRow[] {
  const depths = new Map<string, number>();
  const hidden = new Set<string>(),
    result: PlanningRow[] = [];
  for (const row of rows) {
    const depth = row.parentId
      ? (depths.get(row.parentId) ?? 0) + Number(included.has(row.parentId))
      : 0;
    depths.set(row.id, depth);
    if (row.parentId && (hidden.has(row.parentId) || collapsed.has(row.parentId))) {
      hidden.add(row.id);
      continue;
    }
    if (!included.has(row.id)) continue;
    result.push(depth === row.depth ? row : { ...row, depth });
  }
  return result;
}
