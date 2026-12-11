import type { EdgeLengthPriority, Point } from "../contracts.js";
/** One visible edge occurrence. Parallel occurrences deliberately remain separate. */
export interface EdgeLengthSample {
    id: string;
    sourceId: string;
    targetId: string;
    length: number;
}
export interface IncidentEdgeLengths {
    edgeCount: number;
    maxLength: number;
    totalLength: number;
}
export interface EdgeLengthSummary extends IncidentEdgeLengths {
    /** Keys are node occurrence IDs, including any explicitly supplied isolated nodes. */
    byNode: Record<string, IncidentEdgeLengths>;
}
/** Exact polyline length in diagram units; no rounded-corner or arrowhead approximation. */
export declare function polylineLength(points: readonly Point[]): number;
/** A self-loop contributes once to its node, while every parallel edge contributes separately. */
export declare function summarizeEdgeLengths(samples: readonly EdgeLengthSample[], nodeIds?: readonly string[]): EdgeLengthSummary;
/**
 * Lower is better. Compare global maximum then total (or total then maximum),
 * followed by the descending per-node incident profiles using the same priority.
 * Callers compare feasibility and span violations first. Objectives are compared
 * at fixed 0.001-unit precision (raw summaries are retained). No weighted sum.
 */
export declare function compareEdgeLengthSummaries(a: EdgeLengthSummary, b: EdgeLengthSummary, priority?: EdgeLengthPriority): number;
