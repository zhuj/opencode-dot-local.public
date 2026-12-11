import {
  CONNECTION_ROUTINGS,
  type ConnectionLayoutPreferences,
  EDGE_OVERLAPS,
  type EdgeGeometry,
  type EdgeRouting,
  RELATION_DIRECTIONS,
} from "./contracts.js";

export const DEFAULT_RELATION_DIRECTION = "reverse" as const;
export const DEFAULT_CONNECTION_ROUTING = "smooth" as const;
export const DEFAULT_EDGE_OVERLAP = "none" as const;
export const DEFAULT_MINIMUM_NODE_DISTANCE = 24;
export const MIN_NODE_DISTANCE = 4;
export const MAX_NODE_DISTANCE = 240;
export const DEFAULT_MINIMUM_NODE_EDGE_DISTANCE = 10;
export const MIN_NODE_EDGE_DISTANCE = 4;
export const MAX_NODE_EDGE_DISTANCE = 120;
export const DEFAULT_MINIMUM_EDGE_DISTANCE = 18;
export const MIN_EDGE_DISTANCE = 4;
export const MAX_EDGE_DISTANCE = 120;

export type ResolvedConnectionPreferences = Required<ConnectionLayoutPreferences>;
export const DEFAULT_CONNECTION_PREFERENCES: Readonly<ResolvedConnectionPreferences> =
  Object.freeze({
    relationDirection: DEFAULT_RELATION_DIRECTION,
    connectionRouting: DEFAULT_CONNECTION_ROUTING,
    edgeOverlap: DEFAULT_EDGE_OVERLAP,
    minimumNodeDistance: DEFAULT_MINIMUM_NODE_DISTANCE,
    minimumNodeEdgeDistance: DEFAULT_MINIMUM_NODE_EDGE_DISTANCE,
    minimumEdgeDistance: DEFAULT_MINIMUM_EDGE_DISTANCE,
  });

/** Resolve a calculation's overrides without filling or mutating the saved document. */
export function resolveConnectionPreferences(
  saved?: ConnectionLayoutPreferences | null,
  overrides?: ConnectionLayoutPreferences | null,
): ResolvedConnectionPreferences {
  const relationDirection =
    overrides?.relationDirection ?? saved?.relationDirection ?? DEFAULT_RELATION_DIRECTION;
  const connectionRouting =
    overrides?.connectionRouting ?? saved?.connectionRouting ?? DEFAULT_CONNECTION_ROUTING;
  const edgeOverlap = overrides?.edgeOverlap ?? saved?.edgeOverlap ?? DEFAULT_EDGE_OVERLAP;
  const minimumNodeDistance =
    overrides?.minimumNodeDistance ?? saved?.minimumNodeDistance ?? DEFAULT_MINIMUM_NODE_DISTANCE;
  const minimumNodeEdgeDistance =
    overrides?.minimumNodeEdgeDistance ??
    saved?.minimumNodeEdgeDistance ??
    DEFAULT_MINIMUM_NODE_EDGE_DISTANCE;
  const minimumEdgeDistance =
    overrides?.minimumEdgeDistance ?? saved?.minimumEdgeDistance ?? DEFAULT_MINIMUM_EDGE_DISTANCE;
  if (!RELATION_DIRECTIONS.includes(relationDirection))
    throw new Error("Choose a supported relationship direction.");
  if (!CONNECTION_ROUTINGS.includes(connectionRouting))
    throw new Error("Choose smooth, direct, or automatic perpendicular connections.");
  if (!EDGE_OVERLAPS.includes(edgeOverlap))
    throw new Error("Choose all, by-type, or no near-node connection overlap.");
  if (
    !Number.isFinite(minimumNodeDistance) ||
    minimumNodeDistance < MIN_NODE_DISTANCE ||
    minimumNodeDistance > MAX_NODE_DISTANCE
  )
    throw new Error(
      `Minimum node gap must be between ${MIN_NODE_DISTANCE} and ${MAX_NODE_DISTANCE} diagram units.`,
    );
  if (
    !Number.isFinite(minimumNodeEdgeDistance) ||
    minimumNodeEdgeDistance < MIN_NODE_EDGE_DISTANCE ||
    minimumNodeEdgeDistance > MAX_NODE_EDGE_DISTANCE
  )
    throw new Error(
      `Minimum node–connection gap must be between ${MIN_NODE_EDGE_DISTANCE} and ${MAX_NODE_EDGE_DISTANCE} diagram units.`,
    );
  if (
    !Number.isFinite(minimumEdgeDistance) ||
    minimumEdgeDistance < MIN_EDGE_DISTANCE ||
    minimumEdgeDistance > MAX_EDGE_DISTANCE
  )
    throw new Error(
      `Minimum connection gap must be between ${MIN_EDGE_DISTANCE} and ${MAX_EDGE_DISTANCE} diagram units.`,
    );
  return {
    relationDirection,
    connectionRouting,
    edgeOverlap,
    minimumNodeDistance,
    minimumNodeEdgeDistance,
    minimumEdgeDistance,
  };
}

/** An occurrence's explicit shape wins; missing routing borrows the view's policy. */
export function effectiveEdgeRouting(
  edge: Pick<EdgeGeometry, "routing">,
  saved?: ConnectionLayoutPreferences,
): EdgeRouting {
  if (edge.routing !== undefined) return edge.routing;
  const routing = resolveConnectionPreferences(saved).connectionRouting;
  return routing === "direct"
    ? "polyline"
    : routing === "perpendicular"
      ? "orthogonal-rounded"
      : "smooth";
}
