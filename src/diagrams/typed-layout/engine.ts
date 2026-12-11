import { resolveConnectionPreferences } from "../connection-preferences.js";
import {
  type Bounds,
  DomainError,
  EDGE_LENGTH_PRIORITIES,
  type EdgeGeometryPatch,
  LAYOUT_DIRECTIONS,
  MAX_LAYER_SPAN,
  MIN_LAYER_SPAN,
  type ModelDocument,
  type NodeOccurrence,
  type Operation,
  type Profile,
  type ViewLayoutSettings,
} from "../contracts.js";
import { dotLocalTypeOrigin } from "../dot-local/catalog.js";
import {
  edgeLabelLayoutInput,
  edgeLabelLayoutOptions,
  finishEdgeLabelLayout,
} from "../edge-label-layout.js";
import { MAX_GEOMETRY_EDGES, MAX_GEOMETRY_NODES } from "../geometry-operations.js";
import {
  compareEdgeLengthSummaries,
  polylineLength,
  summarizeEdgeLengths,
} from "../layered-layout/metrics.js";
import { nodeDistanceWarning } from "../layout-distances.js";
import type { LayoutProgressReporter } from "../layout-progress.js";
import { nodePortLayoutBounds } from "../port-geometry.js";
import { portsForView } from "../port-placement.js";
import { ALL_VIEW_ID, projectView } from "../projections.js";
import { inflate, SchematicSpatialIndex } from "../schematic-geometry.js";
import type { SchematicLayoutPlan, SchematicLayoutRuntime } from "../schematic-layout.js";
import { SchematicWorkBudget } from "../schematic-work-budget.js";
import { typedLayoutsForView } from "./availability.js";
import type { TypedLayoutCell, TypedLayoutContext, TypedLayoutOptions } from "./contracts.js";
import {
  TypedLayoutBudget,
  TypedLayoutDeadline,
  type TypedLayoutRuntime,
  type TypedLayoutStopReason,
  type TypedPlacementQuality,
  typedLayoutAtDeadline,
} from "./execution.js";
import { measureTypedLayerSpan, packTypedLayers, typedLayerTarget } from "./graph.js";
import {
  compareRouteQuality,
  type LayerSpanQuality,
  type RouteQuality,
  routeQualityGoodEnough,
  scoreTypedRoutes,
} from "./route-quality.js";
import { refineTypedRoutes } from "./route-refinement.js";

export const MIN_TYPED_LAYOUT_SPACING = 24;
export const MAX_TYPED_LAYOUT_SPACING = 400;
const coordinateLimit = 1_000_000;
const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const precise = (value: number) => Math.round(value * 1000) / 1000;
const settingsSignature = (value: ViewLayoutSettings | undefined) =>
  JSON.stringify(value, (_key, entry: unknown) =>
    entry && typeof entry === "object" && !Array.isArray(entry)
      ? Object.fromEntries(Object.entries(entry).sort(([a], [b]) => compare(a, b)))
      : entry,
  );

export function typedLayoutContext(
  document: ModelDocument,
  profile: Profile,
  viewId: string,
): TypedLayoutContext {
  const view = projectView(document, profile, viewId);
  const nodeTypes = new Map(profile.nodeTypes.map((type) => [type.id, type]));
  const edgeTypes = new Map(profile.edgeTypes.map((type) => [type.id, type]));
  const origin = (type: { systemId?: string; localTypeId?: string; id: string }) => {
    let systemId = type.systemId ?? profile.id;
    const typeId = type.localTypeId ?? type.id;
    if (systemId === "dot-local") systemId = dotLocalTypeOrigin(typeId).systemId ?? systemId;
    if (systemId === "safe-core" || systemId === "safe-ai") systemId = "safe";
    return { systemId, typeId };
  };
  const nodes = Object.values(view.nodes)
    .sort((a, b) => compare(a.id, b.id))
    .map((occurrence) => {
      const entity = document.entities[occurrence.entityId],
        type = entity && nodeTypes.get(entity.type);
      if (!entity || !type)
        throw new DomainError(
          "TYPED_LAYOUT_OBJECT",
          `Node ${occurrence.id} has no available type.`,
        );
      return { id: occurrence.id, occurrence, entity, type, ...origin(type) };
    });
  const edges = Object.values(view.edges)
    .sort((a, b) => compare(a.id, b.id))
    .map((occurrence) => {
      const relationship = document.relationships[occurrence.relationshipId],
        type = relationship && edgeTypes.get(relationship.type);
      if (!relationship || !type)
        throw new DomainError(
          "TYPED_LAYOUT_OBJECT",
          `Relationship ${occurrence.id} has no available type.`,
        );
      return {
        id: occurrence.id,
        occurrence,
        relationship,
        type,
        ...origin(type),
        source: occurrence.sourceOccurrenceId,
        target: occurrence.targetOccurrenceId,
      };
    });
  return { document, profile, view, nodes, edges };
}

/** Rotate logical cells before measuring them: text and node bodies never rotate. */
function oriented(
  cells: readonly TypedLayoutCell[],
  natural: TypedLayoutOptions["direction"],
  direction: TypedLayoutOptions["direction"],
): TypedLayoutCell[] {
  const angles = { right: 0, down: 1, left: 2, up: 3 };
  const turn = (angles[direction] - angles[natural] + 4) % 4;
  return cells.map((cell) => {
    const x = cell.column,
      y = cell.row;
    return {
      ...cell,
      column: turn === 0 ? x : turn === 1 ? -y : turn === 2 ? -x : y,
      row: turn === 0 ? y : turn === 1 ? x : turn === 2 ? -y : -x,
    };
  });
}

function orientedLayerAxis(
  axis: "row" | "column",
  natural: TypedLayoutOptions["direction"],
  direction: TypedLayoutOptions["direction"],
): "row" | "column" {
  const horizontal = (value: TypedLayoutOptions["direction"]) =>
    value === "right" || value === "left";
  return horizontal(natural) === horizontal(direction) ? axis : axis === "row" ? "column" : "row";
}

/** Expand shared lane slots before rotation so vertical layouts keep the same alignment. */
function alignedSlots(cells: readonly TypedLayoutCell[]): TypedLayoutCell[] {
  const slots = new Map<number, number[]>();
  for (const cell of cells) {
    const row = slots.get(cell.row) ?? [];
    row.push(cell.order ?? 0);
    slots.set(cell.row, row);
  }
  const rows = new Map<number, Map<number, number>>();
  let next = 0;
  for (const row of [...slots.keys()].sort((a, b) => a - b)) {
    rows.set(
      row,
      new Map([...new Set(slots.get(row))].sort((a, b) => a - b).map((order) => [order, next++])),
    );
  }
  return cells.map((cell) => ({ ...cell, row: rows.get(cell.row)!.get(cell.order ?? 0)! }));
}

/** Same-cell cards stack in a stable order; row/column extents include port tabs. */
function pack(
  cells: readonly TypedLayoutCell[],
  envelopes: ReadonlyMap<string, Bounds>,
  spacing: number,
): Map<string, Bounds> {
  const rows = [...new Set(cells.map((cell) => cell.row))].sort((a, b) => a - b);
  const columns = [...new Set(cells.map((cell) => cell.column))].sort((a, b) => a - b);
  const buckets = new Map<string, TypedLayoutCell[]>();
  for (const cell of cells) {
    const key = `${cell.row}:${cell.column}`;
    const bucket = buckets.get(key) ?? [];
    bucket.push(cell);
    buckets.set(key, bucket);
  }
  const widths = new Map<number, number>(),
    heights = new Map<number, number>();
  for (const bucket of buckets.values()) {
    bucket.sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || compare(a.id, b.id));
    const width = Math.max(...bucket.map((cell) => envelopes.get(cell.id)!.width));
    const height =
      bucket.reduce((sum, cell) => sum + envelopes.get(cell.id)!.height, 0) +
      Math.max(0, bucket.length - 1) * spacing;
    widths.set(bucket[0].column, Math.max(widths.get(bucket[0].column) ?? 0, width));
    heights.set(bucket[0].row, Math.max(heights.get(bucket[0].row) ?? 0, height));
  }
  const offsets = (keys: number[], sizes: Map<number, number>) => {
    let next = 0;
    return new Map(
      keys.map((key) => {
        const position = next;
        next += sizes.get(key)! + spacing * 2;
        return [key, position];
      }),
    );
  };
  const xs = offsets(columns, widths),
    ys = offsets(rows, heights);
  const result = new Map<string, Bounds>();
  for (const bucket of buckets.values()) {
    const height =
      bucket.reduce((sum, cell) => sum + envelopes.get(cell.id)!.height, 0) +
      Math.max(0, bucket.length - 1) * spacing;
    let y = ys.get(bucket[0].row)! + (heights.get(bucket[0].row)! - height) / 2;
    for (const cell of bucket) {
      const envelope = envelopes.get(cell.id)!;
      result.set(cell.id, {
        x: xs.get(cell.column)! + (widths.get(cell.column)! - envelope.width) / 2,
        y,
        width: envelope.width,
        height: envelope.height,
      });
      y += envelope.height + spacing;
    }
  }
  return result;
}

function overlaps(a: Bounds, b: Bounds): boolean {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

function routeCorridors(
  context: TypedLayoutContext,
  fixed: ReadonlySet<string>,
  options: TypedLayoutOptions,
): Bounds[] {
  const scope = options.nodeIds && new Set(options.nodeIds);
  const corridors: Bounds[] = [];
  const padding = resolveConnectionPreferences(
    context.view.layout,
    options,
  ).minimumNodeEdgeDistance;
  for (const edge of context.edges) {
    const manual =
      edge.occurrence.routeMode === "manual" ||
      (edge.occurrence.routeMode !== "auto" && !!edge.occurrence.routingPoints?.length);
    const retained =
      (manual && options.preserveManualRoutes === true) ||
      (options.routeEdges === false && fixed.has(edge.source) && fixed.has(edge.target)) ||
      (scope && !scope.has(edge.source) && !scope.has(edge.target));
    if (!retained) continue;
    const source = context.view.nodes[edge.source],
      target = context.view.nodes[edge.target];
    if (!source || !target) continue;
    const points = [
      { x: source.x + source.width / 2, y: source.y + source.height / 2 },
      ...(edge.occurrence.routingPoints ?? []),
      { x: target.x + target.width / 2, y: target.y + target.height / 2 },
    ];
    for (let index = 1; index < points.length; index++) {
      const a = points[index - 1],
        b = points[index];
      corridors.push({
        x: Math.min(a.x, b.x) - padding,
        y: Math.min(a.y, b.y) - padding,
        width: Math.abs(a.x - b.x) + padding * 2,
        height: Math.abs(a.y - b.y) + padding * 2,
      });
    }
  }
  return corridors;
}

function checkedOptions(options: TypedLayoutOptions): void {
  if (!LAYOUT_DIRECTIONS.includes(options.direction))
    throw new DomainError("TYPED_LAYOUT_OPTIONS", "Choose a supported layout direction.");
  if (
    !Number.isFinite(options.spacing) ||
    options.spacing < MIN_TYPED_LAYOUT_SPACING ||
    options.spacing > MAX_TYPED_LAYOUT_SPACING
  )
    throw new DomainError(
      "TYPED_LAYOUT_OPTIONS",
      `Typed layout spacing must be between ${MIN_TYPED_LAYOUT_SPACING} and ${MAX_TYPED_LAYOUT_SPACING}.`,
    );
  if (options.nodeIds && (!options.nodeIds.length || options.nodeIds.length > MAX_GEOMETRY_NODES))
    throw new DomainError("TYPED_LAYOUT_OPTIONS", "Choose a nonempty supported layout scope.");
  if (
    (options.layerWrapping !== undefined && typeof options.layerWrapping !== "boolean") ||
    (options.maxLayerSpan !== undefined &&
      (!Number.isFinite(options.maxLayerSpan) ||
        options.maxLayerSpan < MIN_LAYER_SPAN ||
        options.maxLayerSpan > MAX_LAYER_SPAN)) ||
    (options.edgeLengthPriority !== undefined &&
      !EDGE_LENGTH_PRIORITIES.includes(options.edgeLengthPriority))
  )
    throw new DomainError(
      "TYPED_LAYOUT_OPTIONS",
      `Choose a supported length priority and a layer span between ${MIN_LAYER_SPAN} and ${MAX_LAYER_SPAN}, or Auto.`,
    );
}

type RoutedGeometry = Parameters<NonNullable<SchematicLayoutRuntime["routes"]>>[0] & {
  layerSpan?: LayerSpanQuality;
};
function clearEnvelopes(
  envelopes: ReadonlyMap<string, Bounds>,
  moved: ReadonlySet<string>,
  budget: TypedLayoutBudget,
  distance = 0,
): boolean {
  const placed = new SchematicSpatialIndex<Bounds & { id: string }>();
  for (const [id, envelope] of envelopes) {
    budget.check();
    // Existing overlap between two fixed cards is not introduced by this plan.
    if (
      placed
        .query(inflate(envelope, distance))
        .some(
          (other) =>
            (moved.has(id) || moved.has(other.id)) && overlaps(inflate(envelope, distance), other),
        )
    )
      return false;
    placed.add({ ...envelope, id });
  }
  return true;
}
function clearNodeEnvelopes(
  geometry: RoutedGeometry,
  budget: TypedLayoutBudget,
  plan: SchematicLayoutPlan,
  distance: number,
): boolean {
  const moved = new Set(
    plan.operations.flatMap((operation) =>
      operation.kind === "updateViewLayout" ? Object.keys(operation.nodes ?? {}) : [],
    ),
  );
  return clearEnvelopes(
    new Map(geometry.nodes.map((node) => [node.occurrence.id, node.envelope])),
    moved,
    budget,
    distance,
  );
}
interface CandidateControls {
  budget: TypedLayoutBudget;
  spacingFactor: number;
  edgeOrder: "id" | "reverse" | "short-first" | "long-first";
  crossingPenalty: number;
  /** Auto wraps the first candidate only if its measured layer already exceeds the target. */
  wrapScale: number | "auto";
  routes(value: RoutedGeometry): void;
}
interface TypedLayoutCandidate {
  plan: SchematicLayoutPlan;
  placement?: TypedPlacementQuality;
}

/** The full visible graph is estimated, including fixed routes and scope-crossing edges. */
function placementQuality(
  context: TypedLayoutContext,
  nodes: Readonly<Record<string, Bounds>>,
  edges: Readonly<Record<string, EdgeGeometryPatch>>,
  layerSpan: LayerSpanQuality | undefined,
  budget: TypedLayoutBudget,
): TypedPlacementQuality {
  const center = (id: string) => {
    const node = nodes[id] ?? context.view.nodes[id];
    if (!node)
      throw new DomainError("TYPED_LAYOUT_PLAN", "A visible relationship has no visible endpoint.");
    return { x: node.x + node.width / 2, y: node.y + node.height / 2 };
  };
  const samples = context.edges.map((edge) => {
    budget.check();
    const points = edges[edge.id]?.routingPoints ?? edge.occurrence.routingPoints ?? [];
    return {
      id: edge.id,
      sourceId: edge.source,
      targetId: edge.target,
      length: polylineLength([center(edge.source), ...points, center(edge.target)]),
    };
  });
  return {
    edgeLengthBasis: "center-and-retained-route-estimate",
    edgeLengths: summarizeEdgeLengths(
      samples,
      context.nodes.map((node) => node.id),
    ),
    ...(layerSpan ? { layerSpan } : {}),
  };
}

/** Build one complete candidate without ever modifying the input document. */
async function planTypedLayoutCandidate(
  document: ModelDocument,
  profile: Profile,
  viewId: string,
  options: TypedLayoutOptions,
  controls: CandidateControls,
  onProgress?: LayoutProgressReporter,
): Promise<TypedLayoutCandidate> {
  onProgress?.({ stage: "preparing" });
  checkedOptions(options);
  if (viewId === ALL_VIEW_ID)
    throw new DomainError(
      "TYPED_LAYOUT_VIEW",
      "Choose a saved typed view for a specialized layout.",
    );
  const ctx = typedLayoutContext(document, profile, viewId);
  const definition = typedLayoutsForView(profile, ctx.view.viewTypeId).find(
    (layout) => layout.id === options.layoutId,
  );
  if (!definition)
    throw new DomainError(
      "TYPED_LAYOUT_VIEW",
      "This layout is not available for the current view type. Reopen Auto layout.",
    );
  if (ctx.nodes.length > MAX_GEOMETRY_NODES || ctx.edges.length > MAX_GEOMETRY_EDGES)
    throw new DomainError(
      "TYPED_LAYOUT_LIMIT",
      `Typed layouts support up to ${MAX_GEOMETRY_NODES} visible nodes and ${MAX_GEOMETRY_EDGES} visible relationships.`,
    );
  const presentation = document.views[viewId];
  const connections = resolveConnectionPreferences(presentation.layout, options);
  const visibleDirection =
    connections.relationDirection === "reverse"
      ? ({ right: "left", left: "right", down: "up", up: "down" } as const)[options.direction]
      : options.direction;
  const warnings: string[] = [];
  const scope = options.nodeIds && new Set(options.nodeIds);
  if (scope && [...scope].some((id) => !Object.hasOwn(ctx.view.nodes, id)))
    throw new DomainError(
      "TYPED_LAYOUT_OPTIONS",
      "The layout selection contains an occurrence outside the visible view.",
    );
  controls.budget.check();
  const ports = portsForView(document, profile, ctx.view, options.display);
  const envelopes = new Map(
    ctx.nodes.map((node) => [node.id, nodePortLayoutBounds(node.occurrence, ports.get(node.id))]),
  );
  onProgress?.({ stage: "arranging" });
  const arrangement = definition.arrange(ctx);
  warnings.push(...(arrangement.warnings ?? []));
  const ids = new Set<string>();
  for (const cell of arrangement.cells) {
    if (
      !envelopes.has(cell.id) ||
      ids.has(cell.id) ||
      !Number.isSafeInteger(cell.row) ||
      !Number.isSafeInteger(cell.column) ||
      (cell.order !== undefined && !Number.isFinite(cell.order))
    )
      throw new DomainError(
        "TYPED_LAYOUT_PLAN",
        "The specialized layout returned an invalid occurrence placement.",
      );
    ids.add(cell.id);
  }
  if (ids.size !== ctx.nodes.length)
    throw new DomainError(
      "TYPED_LAYOUT_PLAN",
      "The specialized layout did not preserve every visible occurrence.",
    );
  controls.budget.check();
  const spacing = Math.max(
    connections.minimumNodeDistance,
    options.spacing * controls.spacingFactor,
  );
  const cells = arrangement.alignOrderSlots ? alignedSlots(arrangement.cells) : arrangement.cells;
  const directed = oriented(cells, definition.defaultDirection, visibleDirection);
  const layerAxis =
    definition.layerAxis && options.layerWrapping !== false
      ? orientedLayerAxis(definition.layerAxis, definition.defaultDirection, visibleDirection)
      : undefined;
  const layerTarget = layerAxis
    ? (options.maxLayerSpan ?? typedLayerTarget(directed, envelopes, layerAxis, options.spacing))
    : undefined;
  let planned = pack(directed, envelopes, spacing);
  const wrapping =
    layerAxis &&
    layerTarget !== undefined &&
    (controls.wrapScale === "auto"
      ? measureTypedLayerSpan(directed, planned, layerAxis, layerTarget).overflow > 0.001
      : controls.wrapScale > 0);
  if (wrapping && layerAxis && layerTarget !== undefined) {
    const packed = packTypedLayers(
      directed,
      envelopes,
      layerAxis,
      spacing,
      layerTarget * (controls.wrapScale === "auto" ? 1 : Math.min(1, controls.wrapScale)),
      controls.budget.check,
    );
    planned = packed.positions;
    if (packed.wrappedLayers)
      warnings.push(
        `${packed.wrappedLayers} wide rank/band(s) use consecutive rows or columns. Their original member order and semantic groups are preserved.`,
      );
  }
  const fixed = new Set(
    ctx.nodes
      .filter(
        (node) =>
          (scope && !scope.has(node.id)) ||
          (options.respectPins === true && presentation.nodeHints?.[node.id]?.pinned),
      )
      .map((node) => node.id),
  );
  if (options.preserveManualRoutes === true)
    for (const edge of ctx.edges) {
      if (
        edge.occurrence.routeMode === "manual" ||
        (edge.occurrence.routeMode !== "auto" && edge.occurrence.routingPoints?.length)
      ) {
        fixed.add(edge.source);
        fixed.add(edge.target);
      }
    }
  const anchor = ctx.nodes.find((node) => fixed.has(node.id));
  const origin = anchor
    ? {
        x: envelopes.get(anchor.id)!.x - planned.get(anchor.id)!.x,
        y: envelopes.get(anchor.id)!.y - planned.get(anchor.id)!.y,
      }
    : {
        x: ctx.nodes.length ? Math.min(...[...envelopes.values()].map((value) => value.x)) : 0,
        y: ctx.nodes.length ? Math.min(...[...envelopes.values()].map((value) => value.y)) : 0,
      };
  const movable = new Map(
    [...planned]
      .filter(([id]) => !fixed.has(id))
      .map(([id, bounds]) => [id, { ...bounds, x: bounds.x + origin.x, y: bounds.y + origin.y }]),
  );
  const obstacles = [
    ...[...fixed]
      .map((id) => envelopes.get(id))
      .filter((bounds): bounds is Bounds => !!bounds)
      .map((bounds) => inflate(bounds, connections.minimumNodeDistance)),
    ...routeCorridors(ctx, fixed, { ...options, ...connections }),
  ];
  if (
    [...movable.values()].some((bounds) => obstacles.some((obstacle) => overlaps(bounds, obstacle)))
  ) {
    const dx =
      obstacles.reduce(
        (right, bounds) => Math.max(right, bounds.x + bounds.width),
        Number.NEGATIVE_INFINITY,
      ) +
      Math.max(options.spacing * 2, connections.minimumNodeDistance) -
      Math.min(...[...movable.values()].map((bounds) => bounds.x));
    for (const bounds of movable.values()) bounds.x += dx;
    warnings.push(
      "Fixed nodes and retained route corridors keep their geometry. Movable groups were placed beside them to avoid overlaps; release pins or manual routes for a fully arranged view.",
    );
  }
  const nodes: Record<string, Bounds> = {};
  for (const [id, envelope] of movable) {
    const old = ctx.view.nodes[id],
      oldEnvelope = envelopes.get(id)!;
    const bounds = {
      x: precise(envelope.x + old.x - oldEnvelope.x),
      y: precise(envelope.y + old.y - oldEnvelope.y),
      width: old.width,
      height: old.height,
    };
    envelope.x = bounds.x + oldEnvelope.x - old.x;
    envelope.y = bounds.y + oldEnvelope.y - old.y;
    if (
      ![
        bounds.x,
        bounds.y,
        envelope.x,
        envelope.y,
        envelope.x + envelope.width,
        envelope.y + envelope.height,
      ].every((value) => Number.isFinite(value) && Math.abs(value) <= coordinateLimit)
    )
      throw new DomainError(
        "TYPED_LAYOUT_LIMIT",
        "This arrangement exceeds the canvas limits. Reduce spacing or arrange a smaller view.",
      );
    if (bounds.x !== old.x || bounds.y !== old.y) nodes[id] = bounds;
  }
  if (fixed.size)
    warnings.push(
      `${fixed.size} pinned, unselected, or manual-route endpoint occurrences retain their positions.`,
    );
  const finalEnvelopes = new Map(
    [...envelopes].map(([id, bounds]) => [id, movable.get(id) ?? bounds]),
  );
  if (
    !clearEnvelopes(
      finalEnvelopes,
      new Set(Object.keys(nodes)),
      controls.budget,
      connections.minimumNodeDistance,
    )
  )
    throw new DomainError(
      "TYPED_LAYOUT_ROUTING",
      "Node or port envelopes overlap in this arrangement. Nothing was applied. Increase spacing or release pinned nodes.",
    );
  const nodeGapWarning = nodeDistanceWarning(
    [...finalEnvelopes].map(([id, bounds]) => ({ id, ...bounds })),
    connections.minimumNodeDistance,
  );
  if (nodeGapWarning) warnings.push(nodeGapWarning);
  const layerSpan =
    layerAxis && layerTarget !== undefined
      ? measureTypedLayerSpan(directed, finalEnvelopes, layerAxis, layerTarget)
      : undefined;
  if (layerSpan && layerSpan.overflow > 0.001)
    warnings.push(
      `The largest rank/band spans ${Math.round(layerSpan.maximum)} units against a ${Math.round(layerSpan.target)}-unit target. Fixed positions, measured card sizes or routing constraints limit this verified candidate.`,
    );
  const settings: ViewLayoutSettings = {
    ...presentation.layout,
    ...connections,
    preset: "typed",
    direction: options.direction,
    spacing: options.spacing,
    typedLayout: { id: definition.id, version: definition.version },
    edgeLengthPriority: options.edgeLengthPriority ?? "longest-first",
  };
  delete settings.layerWrapping;
  delete settings.maxLayerSpan;
  if (definition.layerAxis) {
    settings.layerWrapping = options.layerWrapping ?? true;
    if (options.maxLayerSpan !== undefined) settings.maxLayerSpan = options.maxLayerSpan;
  }
  const stats: SchematicLayoutPlan["stats"] = {
    selectedNodes: scope?.size ?? ctx.nodes.length,
    movedNodes: Object.keys(nodes).length,
    routedEdges: 0,
    preservedManualEdges: 0,
    failedEdges: 0,
    elkUsed: false,
    libavoidUsed: false,
  };
  const edges: Record<string, EdgeGeometryPatch> = {};
  if (options.routeEdges !== false && ctx.edges.length) {
    const temporary: ModelDocument = {
      ...document,
      views: {
        ...document.views,
        [viewId]: {
          ...presentation,
          nodes: Object.fromEntries(
            Object.entries(presentation.nodes).map(([id, node]): [string, NodeOccurrence] => [
              id,
              nodes[id] ? { ...node, ...nodes[id] } : node,
            ]),
          ),
        },
      },
    };
    const { planSchematicLayout } = await import("../schematic-layout.js");
    const routed = await planSchematicLayout(
      temporary,
      profile,
      viewId,
      {
        operation: "route-only",
        arrangement: "banded",
        ...connections,
        direction: options.direction,
        spacing: options.spacing,
        caption: presentation.layout?.caption ?? "type",
        respectPins: options.respectPins === true,
        preserveManualRoutes: options.preserveManualRoutes === true,
        nodeIds: options.nodeIds,
        display: options.display,
      },
      onProgress,
      {
        check: controls.budget.check,
        routes: (value) => {
          const measured =
            layerAxis && layerTarget !== undefined
              ? measureTypedLayerSpan(
                  directed,
                  new Map(value.nodes.map((node) => [node.occurrence.id, node.envelope])),
                  layerAxis,
                  layerTarget,
                )
              : undefined;
          controls.routes({ ...value, ...(measured ? { layerSpan: measured } : {}) });
        },
        routing: {
          shouldStop: controls.budget.stopped,
          workBudget: new SchematicWorkBudget(Number.MAX_SAFE_INTEGER, controls.budget.stopped),
          allowNative: false,
          edgeOrder: controls.edgeOrder,
          crossingPenalty: controls.crossingPenalty,
          reuseRoutes: false,
        },
      },
    );
    if (routed.stats.failedEdges > 0)
      throw new DomainError(
        "TYPED_LAYOUT_ROUTING",
        `Could not route ${routed.stats.failedEdges} connection(s) around this arrangement. Nothing was applied. Increase spacing, release fixed routes, or turn off Route connections and preview again.`,
      );
    for (const operation of routed.operations)
      if (operation.kind === "updateViewLayout") Object.assign(edges, operation.edges);
    // Route-only planning observes the temporary, already-moved nodes. A route
    // equal to the saved geometry is absent from that diff, but must still be
    // explicit in the combined move so bounds-edit normalization cannot replace
    // it with a route derived from the old node positions.
    for (const edge of ctx.edges)
      if (nodes[edge.source] || nodes[edge.target])
        edges[edge.id] ??= { routingPoints: edge.occurrence.routingPoints ?? [] };
    warnings.push(...routed.warnings);
    Object.assign(stats, routed.stats, {
      selectedNodes: scope?.size ?? ctx.nodes.length,
      movedNodes: Object.keys(nodes).length,
    });
  } else {
    for (const edge of ctx.edges)
      if (nodes[edge.source] || nodes[edge.target]) {
        edges[edge.id] = { routingPoints: [], routeMode: "auto", labelPlacement: null };
      }
  }
  controls.budget.check();
  onProgress?.({ stage: "finalizing" });
  const changedSettings = settingsSignature(presentation.layout) !== settingsSignature(settings);
  const operations: Operation[] =
    Object.keys(nodes).length || Object.keys(edges).length || changedSettings
      ? [
          {
            kind: "updateViewLayout",
            viewId,
            ...(Object.keys(nodes).length ? { nodes } : {}),
            ...(Object.keys(edges).length ? { edges } : {}),
            ...(changedSettings ? { settings } : {}),
          },
        ]
      : [];
  return {
    plan: {
      operations,
      nodeCount: Object.keys(nodes).length,
      edgeCount: Object.keys(edges).length,
      warnings: [...new Set(warnings)],
      stats,
    },
    ...(options.routeEdges === false || !ctx.edges.length
      ? { placement: placementQuality(ctx, nodes, edges, layerSpan, controls.budget) }
      : {}),
  };
}

function refinedPlan(
  plan: SchematicLayoutPlan,
  patches: Record<string, EdgeGeometryPatch>,
  document: ModelDocument,
  viewId: string,
): SchematicLayoutPlan {
  const operations = plan.operations.flatMap((operation): Operation[] => {
    if (operation.kind !== "updateViewLayout") return [operation];
    const edges = Object.fromEntries(
      Object.entries({ ...operation.edges, ...patches }).filter(([id, patch]) => {
        const previous = document.views[viewId].edges[id];
        if (
          Object.hasOwn(operation.nodes ?? {}, previous.sourceOccurrenceId) ||
          Object.hasOwn(operation.nodes ?? {}, previous.targetOccurrenceId)
        )
          return true;
        return Object.entries(patch).some(
          ([key, value]) =>
            JSON.stringify(value ?? null) !==
            JSON.stringify(previous[key as keyof typeof previous] ?? null),
        );
      }),
    );
    const { edges: _edges, ...base } = operation;
    return Object.keys(edges).length || Object.keys(base.nodes ?? {}).length || base.settings
      ? [{ ...base, ...(Object.keys(edges).length ? { edges } : {}) }]
      : [];
  });
  const edgeCount = operations.reduce(
    (count, operation) =>
      count +
      (operation.kind === "updateViewLayout" ? Object.keys(operation.edges ?? {}).length : 0),
    0,
  );
  return { ...plan, operations, edgeCount };
}

/** Initial semantic placement → route → verify/post-process → accept/continue, within five seconds. */
export async function planTypedViewLayout(
  document: ModelDocument,
  profile: Profile,
  viewId: string,
  options: TypedLayoutOptions,
  onProgress?: LayoutProgressReporter,
  runtime: TypedLayoutRuntime = {},
): Promise<SchematicLayoutPlan> {
  const anchored = edgeLabelLayoutInput(document, profile, viewId);
  if (anchored) {
    const finish = (plan: SchematicLayoutPlan) =>
      finishEdgeLabelLayout(document, profile, anchored, plan, options);
    return finish(
      await planTypedViewLayout(
        anchored.document,
        profile,
        viewId,
        edgeLabelLayoutOptions(anchored, options),
        onProgress,
        runtime.checkpoint
          ? { ...runtime, checkpoint: (plan) => runtime.checkpoint!(finish(plan)) }
          : runtime,
      ),
    );
  }
  const budget = new TypedLayoutBudget(runtime);
  checkedOptions(options);
  const view = projectView(document, profile, viewId);
  const connections = resolveConnectionPreferences(document.views[viewId]?.layout, options);
  const definition = typedLayoutsForView(profile, view.viewTypeId).find(
    (layout) => layout.id === options.layoutId,
  );
  const wrapping = !!definition?.layerAxis && options.layerWrapping !== false;
  const expectedEdges = new Set(Object.keys(view.edges));
  const lengthPriority = options.edgeLengthPriority ?? "longest-first";
  let best: SchematicLayoutPlan | undefined,
    bestQuality: RouteQuality | undefined,
    initialQuality: RouteQuality | undefined;
  let bestPlacement: TypedPlacementQuality | undefined,
    initialPlacement: TypedPlacementQuality | undefined;
  let iterations = 0,
    improvements = 0;
  let stopReason: TypedLayoutStopReason = "converged";
  let routingFailure: unknown;
  const stamp = (plan: SchematicLayoutPlan): SchematicLayoutPlan => ({
    ...plan,
    stats: {
      ...plan.stats,
      typedRefinement: {
        budgetMs: budget.duration,
        elapsedMs: Math.round(budget.elapsed),
        iterations,
        improvements,
        stopReason,
        ...(initialQuality ? { qualityBefore: initialQuality } : {}),
        ...(bestQuality ? { qualityAfter: bestQuality } : {}),
        ...(initialPlacement ? { placementBefore: initialPlacement } : {}),
        ...(bestPlacement ? { placementAfter: bestPlacement } : {}),
      },
    },
  });
  const accept = (plan: SchematicLayoutPlan, quality: RouteQuality): boolean => {
    if (
      !quality.complete ||
      quality.invalidRoutes ||
      quality.obstacleViolations ||
      quality.selfIntersections ||
      quality.edgeLengths.edgeCount !== expectedEdges.size
    )
      return false;
    initialQuality ??= quality;
    if (bestQuality && compareRouteQuality(quality, bestQuality, lengthPriority) >= 0) return false;
    bestQuality = quality;
    improvements += best ? 1 : 0;
    best = stamp(plan);
    runtime.checkpoint?.(best);
    return true;
  };
  const acceptPlacement = (plan: SchematicLayoutPlan, quality: TypedPlacementQuality): boolean => {
    if (quality.edgeLengths.edgeCount !== expectedEdges.size) return false;
    initialPlacement ??= quality;
    if (bestPlacement) {
      const span =
        Math.round((quality.layerSpan?.overflow ?? 0) * 1000) -
        Math.round((bestPlacement.layerSpan?.overflow ?? 0) * 1000);
      if (
        span > 0 ||
        (span === 0 &&
          compareEdgeLengthSummaries(
            quality.edgeLengths,
            bestPlacement.edgeLengths,
            lengthPriority,
          ) >= 0)
      )
        return false;
    }
    bestPlacement = quality;
    improvements += best ? 1 : 0;
    best = stamp(plan);
    runtime.checkpoint?.(best);
    return true;
  };
  // Establish a compact checkpoint early for a wide layer. A clear first route
  // set still competes with shorter/other-span placements before early stopping.
  const candidates: ReadonlyArray<
    [number, CandidateControls["edgeOrder"], number, CandidateControls["wrapScale"]]
  > = wrapping
    ? [
        [1, "id", 0, "auto"],
        [0.85, "short-first", 80, 1],
        [1, "long-first", 160, 0],
        [1, "short-first", 120, 0.75],
        [0.85, "long-first", 160, 0.5],
        [1, "reverse", 160, 1],
        [1.25, "short-first", 120, 1],
        [1.5, "long-first", 240, 1],
      ]
    : [
        [1, "id", 0, 0],
        [0.85, "short-first", 80, 0],
        [1, "short-first", 80, 0],
        [1, "long-first", 160, 0],
        [1.25, "short-first", 120, 0],
        [1, "reverse", 160, 0],
        [1.5, "long-first", 240, 0],
        [2, "short-first", 240, 0],
      ];
  const minimumTrials = wrapping ? 4 : 2;
  for (const [spacingFactor, edgeOrder, crossingPenalty, wrapScale] of candidates) {
    try {
      if (iterations) {
        onProgress?.({ stage: "improving", completed: iterations, total: candidates.length });
        await budget.yield();
      }
      iterations++;
      let geometry: RoutedGeometry | undefined;
      const { plan: candidate, placement } = await planTypedLayoutCandidate(
        document,
        profile,
        viewId,
        options,
        {
          budget,
          spacingFactor,
          edgeOrder,
          crossingPenalty,
          wrapScale,
          routes: (value) => {
            geometry = value;
          },
        },
        onProgress,
      );
      if (placement) {
        stopReason = "positions-only";
        acceptPlacement(candidate, placement);
        continue;
      }
      budget.check();
      if (
        !geometry?.complete ||
        geometry.routes.length !== expectedEdges.size ||
        new Set(geometry.routes.map((route) => route.edge.occurrence.id)).size !==
          expectedEdges.size ||
        geometry.routes.some((route) => !expectedEdges.has(route.edge.occurrence.id))
      )
        continue;
      onProgress?.({ stage: "verifying" });
      if (!clearNodeEnvelopes(geometry, budget, candidate, connections.minimumNodeDistance)) {
        routingFailure = new DomainError(
          "TYPED_LAYOUT_ROUTING",
          "Node or port envelopes overlap in this arrangement. Nothing was applied. Increase spacing or release pinned nodes.",
        );
        continue;
      }
      const input = {
        ...geometry,
        minimumNodeEdgeDistance: connections.minimumNodeEdgeDistance,
        minimumEdgeDistance: connections.minimumEdgeDistance,
        edgeOverlap: connections.edgeOverlap,
        protectManual: options.preserveManualRoutes === true,
      };
      const quality = scoreTypedRoutes(input, {
        deadline: budget.deadline,
        now: budget.now,
        signal: runtime.signal,
      });
      budget.check();
      accept(candidate, quality);
      if (iterations >= minimumTrials && bestQuality && routeQualityGoodEnough(bestQuality)) {
        stopReason = budget.stopped() ? "budget" : "quality";
        break;
      }
      // Geometry breadth gets a bounded first pass before deeper local reroutes.
      if (routeQualityGoodEnough(quality)) continue;
      onProgress?.({ stage: "improving" });
      const refined = await refineTypedRoutes(input, {
        deadline: budget.deadline,
        now: budget.now,
        signal: runtime.signal,
        checkpoint: runtime.yield ?? (() => new Promise<void>((resolve) => setTimeout(resolve, 0))),
        maxCandidates: iterations < minimumTrials ? 32 : 160,
        edgeLengthPriority: lengthPriority,
        trackGap: connections.minimumEdgeDistance,
        onImprovement: (value) => {
          accept(refinedPlan(candidate, value.edges, document, viewId), value.quality);
        },
      });
      onProgress?.({ stage: "verifying" });
      accept(refinedPlan(candidate, refined.edges, document, viewId), refined.after);
      if (budget.stopped()) {
        stopReason = "budget";
        break;
      }
      if (iterations >= minimumTrials && bestQuality && routeQualityGoodEnough(bestQuality)) {
        stopReason = "quality";
        break;
      }
    } catch (error) {
      if (error instanceof TypedLayoutDeadline) {
        stopReason = "budget";
        break;
      }
      if (error instanceof DomainError && error.code === "TYPED_LAYOUT_ROUTING") {
        routingFailure = error;
        continue;
      }
      throw error;
    }
  }
  onProgress?.({ stage: "finalizing" });
  if (stopReason === "budget")
    return typedLayoutAtDeadline(best ? stamp(best) : undefined, budget.duration);
  if (!best) {
    if (routingFailure) throw routingFailure;
    throw new DomainError(
      "TYPED_LAYOUT_ROUTING",
      "No fully verified arrangement was found. Nothing was applied. Increase spacing or release fixed routes.",
    );
  }
  return stamp(best);
}
