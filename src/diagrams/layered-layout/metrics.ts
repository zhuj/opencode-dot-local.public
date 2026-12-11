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

const empty = (): IncidentEdgeLengths => ({ edgeCount: 0, maxLength: 0, totalLength: 0 });
const compareId = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** Exact polyline length in diagram units; no rounded-corner or arrowhead approximation. */
export function polylineLength(points: readonly Point[]): number {
  let length = 0;
  for (let index = 0; index < points.length; index++) {
    const point = points[index]!;
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y))
      throw new RangeError("Edge lengths require finite route coordinates.");
    if (index) {
      const previous = points[index - 1]!;
      length += Math.hypot(point.x - previous.x, point.y - previous.y);
    }
  }
  return length;
}

/** A self-loop contributes once to its node, while every parallel edge contributes separately. */
export function summarizeEdgeLengths(
  samples: readonly EdgeLengthSample[],
  nodeIds: readonly string[] = [],
): EdgeLengthSummary {
  const total = empty(),
    byNode = new Map(nodeIds.map((id) => [id, empty()]));
  const add = (value: IncidentEdgeLengths, length: number) => {
    value.edgeCount++;
    value.totalLength += length;
    value.maxLength = Math.max(value.maxLength, length);
  };
  // Stable accumulation also makes summaries independent of object insertion order.
  for (const edge of [...samples].sort(
    (a, b) =>
      compareId(a.id, b.id) ||
      compareId(a.sourceId, b.sourceId) ||
      compareId(a.targetId, b.targetId),
  )) {
    if (!Number.isFinite(edge.length) || edge.length < 0)
      throw new RangeError("Edge lengths must be finite and nonnegative.");
    add(total, edge.length);
    for (const id of edge.sourceId === edge.targetId
      ? [edge.sourceId]
      : [edge.sourceId, edge.targetId]) {
      const incident = byNode.get(id) ?? empty();
      add(incident, edge.length);
      byNode.set(id, incident);
    }
  }
  return { ...total, byNode: Object.fromEntries([...byNode].sort(([a], [b]) => compareId(a, b))) };
}

/**
 * Lower is better. Compare global maximum then total (or total then maximum),
 * followed by the descending per-node incident profiles using the same priority.
 * Callers compare feasibility and span violations first. Objectives are compared
 * at fixed 0.001-unit precision (raw summaries are retained). No weighted sum.
 */
export function compareEdgeLengthSummaries(
  a: EdgeLengthSummary,
  b: EdgeLengthSummary,
  priority: EdgeLengthPriority = "longest-first",
): number {
  const fields =
    priority === "total-first"
      ? (["totalLength", "maxLength"] as const)
      : (["maxLength", "totalLength"] as const);
  const compare = (left: IncidentEdgeLengths, right: IncidentEdgeLengths): number => {
    for (const field of fields) {
      const difference = Math.round(left[field] * 1000) - Math.round(right[field] * 1000);
      if (difference) return difference < 0 ? -1 : 1;
    }
    return 0;
  };
  const global = compare(a, b);
  if (global) return global;
  const first = Object.values(a.byNode).sort((left, right) => -compare(left, right));
  const second = Object.values(b.byNode).sort((left, right) => -compare(left, right));
  for (let index = 0; index < Math.max(first.length, second.length); index++) {
    const difference = compare(first[index] ?? empty(), second[index] ?? empty());
    if (difference) return difference;
  }
  return 0;
}
