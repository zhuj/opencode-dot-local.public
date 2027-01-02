import type { PlanningRow } from "../subsystems/progress/planning/contracts.ts";
export declare const PLANNING_ROW_HEIGHT = 46;
export declare const PLANNING_HEADER_HEIGHT = 58;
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
export declare function planningTimeline(rows: readonly PlanningRow[], today: string, requestedPixelsPerDay: number, options?: {
    fitWidth?: number;
    horizonStart?: string;
    horizonFinish?: string;
}): PlanningTimeline;
export declare function planningBar(row: Pick<PlanningRow, "startDate" | "finishDate" | "kind">, timeline: PlanningTimeline): PlanningBar | undefined;
export declare const planningDateAt: (day: number) => string;
/** A bounded render window with overscan; selected cells can be retained independently. */
export declare function planningRowWindow(count: number, scrollTop: number, height: number, overscan?: number): {
    start: number;
    finish: number;
};
export declare function planningVisibleRows(rows: readonly PlanningRow[], included: ReadonlySet<string>, collapsed: ReadonlySet<string>): PlanningRow[];
