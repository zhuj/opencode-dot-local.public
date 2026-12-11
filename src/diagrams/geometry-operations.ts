import {
  type Bounds,
  DomainError,
  type EdgeGeometryPatch,
  type NodeLayoutHint,
  type Operation,
  type ViewLayoutSettings,
} from "./contracts.js";

/**
 * Operational per-layout computation caps (layout engines and layout-planning
 * option schemas). These are not model/document capacities; see
 * MAX_MODEL_ENTITIES/MAX_MODEL_RELATIONSHIPS in model-limits.ts.
 */
export const MAX_GEOMETRY_NODES = 2_000;
export const MAX_GEOMETRY_EDGES = 4_000;
export type GeometryOperation = Extract<
  Operation,
  { kind: "updateNodeOccurrence" | "updateEdgeOccurrence" | "updateViewLayout" }
>;

export function isGeometryOperation(operation: Operation): operation is GeometryOperation {
  return (
    operation.kind === "updateNodeOccurrence" ||
    operation.kind === "updateEdgeOccurrence" ||
    operation.kind === "updateViewLayout"
  );
}

/** Configuration and label styling flush outstanding movement before acknowledgement. */
export function isDeferredGeometryOperation(operation: Operation): operation is GeometryOperation {
  switch (operation.kind) {
    case "updateNodeOccurrence":
      return true;
    case "updateEdgeOccurrence":
      return operation.labelAppearance === undefined;
    case "updateViewLayout":
      return (
        operation.settings === undefined &&
        operation.nodeHints === undefined &&
        !Object.values(operation.edges ?? {}).some((edge) => edge.labelAppearance !== undefined)
      );
    default:
      return false;
  }
}

export function labelPlacementFromArgs(
  args: Record<string, unknown> | undefined,
): Pick<EdgeGeometryPatch, "labelPlacement"> {
  const { labelSegment, labelRatio, labelOffset, labelBasis, clearLabelPlacement } = args ?? {};
  if (labelBasis !== undefined && labelBasis !== "curve")
    throw new DomainError("INVALID_LABEL_BASIS", "The label basis must be curve when supplied.");
  if (
    typeof labelSegment === "number" &&
    typeof labelRatio === "number" &&
    typeof labelOffset === "number"
  )
    return {
      labelPlacement: {
        segment: labelSegment,
        ratio: labelRatio,
        offset: labelOffset,
        ...(labelBasis === "curve" ? { basis: labelBasis } : {}),
      },
    };
  return clearLabelPlacement === true ? { labelPlacement: null } : {};
}

function mergeRoute(target: EdgeGeometryPatch, patch: EdgeGeometryPatch): void {
  for (const key of [
    "routingPoints",
    "routing",
    "routeMode",
    "labelPlacement",
    "labelAppearance",
  ] as const) {
    if (patch[key] !== undefined) Object.assign(target, { [key]: patch[key] });
  }
}

/** Compact one caller's large layout; never merge independently guarded writes. */
export function compactGeometryOperations(operations: Operation[]): Operation[] {
  if (operations.length <= 256 || !operations.every(isGeometryOperation)) return operations;
  type Layout = {
    nodes: Record<string, Bounds>;
    edges: Record<string, EdgeGeometryPatch>;
    settings?: ViewLayoutSettings | null;
    nodeHints?: Record<string, NodeLayoutHint | null>;
  };
  const views = new Map<string, Layout>();
  for (const operation of operations) {
    const layout: Layout = views.get(operation.viewId) ?? {
      nodes: Object.create(null),
      edges: Object.create(null),
    };
    views.set(operation.viewId, layout);
    if (operation.kind === "updateNodeOccurrence")
      layout.nodes[operation.occurrenceId] = operation.bounds;
    else if (operation.kind === "updateEdgeOccurrence") {
      mergeRoute((layout.edges[operation.occurrenceId] ??= {}), operation);
    } else {
      Object.assign(layout.nodes, operation.nodes);
      for (const [id, route] of Object.entries(operation.edges ?? {}))
        mergeRoute((layout.edges[id] ??= {}), route);
      if (operation.settings !== undefined) layout.settings = operation.settings;
      if (operation.nodeHints !== undefined)
        Object.assign((layout.nodeHints ??= Object.create(null)), operation.nodeHints);
    }
  }
  return [...views].map(([viewId, layout]) => ({
    kind: "updateViewLayout",
    viewId,
    ...(Object.keys(layout.nodes).length ? { nodes: layout.nodes } : {}),
    ...(Object.keys(layout.edges).length ? { edges: layout.edges } : {}),
    ...(layout.settings !== undefined ? { settings: layout.settings } : {}),
    ...(layout.nodeHints !== undefined ? { nodeHints: layout.nodeHints } : {}),
  }));
}
