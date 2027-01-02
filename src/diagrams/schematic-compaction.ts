import {
  DEFAULT_MINIMUM_NODE_DISTANCE,
  DEFAULT_MINIMUM_NODE_EDGE_DISTANCE,
} from "./connection-preferences.js";
import type { Bounds, EdgeOverlap, LayoutDirection, Point } from "./contracts.js";
import type { LayoutProgressReporter } from "./layout-progress.js";
import { inflate, overlaps, SchematicSpatialIndex } from "./schematic-geometry.js";
import { routeSchematicEdges, type SchematicRoutingResult } from "./schematic-routing.js";
import type { SchematicEdge, SchematicNode } from "./schematic-types.js";
import { SchematicWorkBudget } from "./schematic-work-budget.js";

export interface SchematicChannelPlan {
  nodes: readonly SchematicNode[];
  positions: Record<string, Bounds>;
  routing: SchematicRoutingResult;
}
export interface SchematicCompactionResult {
  plan: SchematicChannelPlan;
  mode: "none" | "packed" | "tracks";
  attempts: SchematicRoutingResult[];
  workUnits: number;
  workLimit: number;
  budgetExhausted: boolean;
  expandedWidth: number;
  expandedHeight: number;
}

/** Node envelopes and all path vertices; captions do not change routing space. */
export function schematicPlanExtent(
  nodes: readonly SchematicNode[],
  paths: Readonly<Record<string, readonly Point[]>>,
): { width: number; height: number } {
  let left = Infinity,
    right = -Infinity,
    top = Infinity,
    bottom = -Infinity;
  const include = (point: Point) => {
    left = Math.min(left, point.x);
    right = Math.max(right, point.x);
    top = Math.min(top, point.y);
    bottom = Math.max(bottom, point.y);
  };
  for (const { envelope } of nodes) {
    include(envelope);
    include({ x: envelope.x + envelope.width, y: envelope.y + envelope.height });
  }
  for (const path of Object.values(paths)) for (const point of path) include(point);
  return { width: nodes.length ? right - left : 0, height: nodes.length ? bottom - top : 0 };
}

/**
 * Refinement is transactional in memory: a complete validated expanded plan is
 * retained until an entire smaller candidate passes. Work limits never expose
 * a partial candidate, and wall-clock speed cannot change the chosen geometry.
 */
export async function refineSchematicChannels(
  expanded: SchematicChannelPlan,
  packed: Omit<SchematicChannelPlan, "routing"> | undefined,
  edges: readonly SchematicEdge[],
  direction: LayoutDirection,
  onProgress?: LayoutProgressReporter,
  budget = new SchematicWorkBudget(),
  minimumEdgeDistance?: number,
  edgeOverlap?: EdgeOverlap,
  minimumNodeEdgeDistance = DEFAULT_MINIMUM_NODE_EDGE_DISTANCE,
  minimumNodeDistance = DEFAULT_MINIMUM_NODE_DISTANCE,
): Promise<SchematicCompactionResult> {
  const extent = schematicPlanExtent(expanded.nodes, expanded.routing.paths);
  const result: SchematicCompactionResult = {
    plan: expanded,
    mode: "none",
    attempts: [],
    workUnits: 0,
    workLimit: budget.limit,
    budgetExhausted: false,
    expandedWidth: extent.width,
    expandedHeight: extent.height,
  };
  const candidates: {
    mode: "packed" | "tracks";
    nodes: readonly SchematicNode[];
    positions: Record<string, Bounds>;
  }[] = [];
  if (packed) candidates.push({ mode: "packed", ...packed });
  candidates.push({ mode: "tracks", nodes: expanded.nodes, positions: expanded.positions });
  for (const candidate of candidates) {
    // Some nodes may be isolated and never visit a route validator. Reject a
    // packed row that would overlap their current complete port envelopes.
    const occupied = new SchematicSpatialIndex<Bounds>();
    let clear = true;
    for (const node of candidate.nodes) {
      const bounds = inflate(node.envelope, minimumNodeDistance / 2),
        nearby = occupied.query(bounds);
      if (!budget.consume(nearby.length + 1)) {
        clear = false;
        break;
      }
      if (nearby.some((other) => overlaps(bounds, other))) {
        clear = false;
        break;
      }
      occupied.add(bounds);
    }
    if (budget.exhausted) break;
    if (!clear) continue;
    const routing = await routeSchematicEdges(candidate.nodes, edges, {
      channelDirection: direction,
      channelCompaction: candidate.mode,
      onProgress,
      workBudget: budget,
      minimumEdgeDistance,
      edgeOverlap,
      minimumNodeEdgeDistance,
    });
    result.attempts.push(routing);
    if (routing.refinementAborted || budget.exhausted) break;
    if (
      routing.failed.length ||
      Object.keys(routing.edges).length !== edges.length ||
      routing.warnings.length > expanded.routing.warnings.length
    )
      continue;
    const next = schematicPlanExtent(candidate.nodes, routing.paths);
    if (
      next.width > extent.width + 0.001 ||
      next.height > extent.height + 0.001 ||
      next.width * next.height >= extent.width * extent.height - 0.001
    )
      continue;
    result.plan = { nodes: candidate.nodes, positions: candidate.positions, routing };
    result.mode = candidate.mode;
    break;
  }
  result.workUnits = budget.used;
  result.budgetExhausted = budget.exhausted;
  return result;
}
