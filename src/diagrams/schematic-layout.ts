import {
  BALANCED_ROUTING_DEFAULTS,
  type BalancedRoutingMetrics,
  balancedRouteProblems,
  coincidentCrossingPoints,
  measureBalancedPair,
  measureBalancedRoutes,
  prepareBalancedRoute,
} from "./balanced-route-geometry.js";
import { bpmnAppearance, bpmnCaptionLines } from "./bpmn-appearance.js";
import { effectiveEdgeRouting, resolveConnectionPreferences } from "./connection-preferences.js";
import { containerRelationOwner } from "./container-membership.js";
import {
  ContainerOccurrenceIndex,
  isContainedMembershipEdge,
  viewGroupFrames,
  visibleViewEdges,
} from "./container-presentation.js";
import {
  type Bounds,
  type ConnectionLayoutPreferences,
  type DiagramDisplayOptions,
  type EdgeGeometry,
  LAYOUT_DIRECTIONS,
  type LayoutDirection,
  type LayoutEdgeRole,
  type ModelDocument,
  type Point,
  type Profile,
  type ViewLayoutSettings,
} from "./contracts.js";
import { centerBodyAnchor, orthogonalBodyAnchor } from "./edge-anchors.js";
import {
  edgeLabelLayoutInput,
  edgeLabelLayoutOptions,
  finishEdgeLabelLayout,
} from "./edge-label-layout.js";
import { effectiveLabelAppearance } from "./edge-labels.js";
import { EdgeSpacingIndex } from "./edge-spacing.js";
import { MAX_GEOMETRY_EDGES, MAX_GEOMETRY_NODES } from "./geometry-operations.js";
import { isFlexibleHierarchyEdge } from "./hierarchy-flexible-edges.js";
import type { LayoutPlan } from "./layout.js";
import { nodeDistanceWarning } from "./layout-distances.js";
import type { LayoutProgressReporter } from "./layout-progress.js";
import { nodePortLayoutBounds, portTabs } from "./port-geometry.js";
import { placePorts, portsForView, schemaOrderedPorts } from "./port-placement.js";
import { ALL_VIEW_ID, entityCaption, projectView, viewRelationshipCaption } from "./projections.js";
import { packSchematicChannels, spreadSchematicChannels } from "./schematic-channels.js";
import { refineSchematicChannels, schematicPlanExtent } from "./schematic-compaction.js";
import { segmentBounds } from "./schematic-geometry.js";
import { schematicGroupEndpoints } from "./schematic-groups.js";
import { arrangeSchematicNodes } from "./schematic-placement.js";
import { schematicBand, schematicEdgeRole } from "./schematic-policy.js";
import type { SchematicRoutingOptions } from "./schematic-routing.js";
import { routeSchematicEdges, type SchematicRoutingResult } from "./schematic-routing.js";
import type { SchematicRoutedEdge } from "./schematic-sharing.js";
import {
  MAX_SCHEMATIC_SPACING,
  MIN_SCHEMATIC_SPACING,
  type SchematicEdge,
  type SchematicNode,
} from "./schematic-types.js";
import { effectiveSlotDisplay } from "./slot-presentation.js";
import type { TypedLayoutRefinementStats } from "./typed-layout/execution.js";
import { edgeTypeForView, nodeTypeForView } from "./view-representation.js";

export { schematicBand, schematicEdgeRole } from "./schematic-policy.js";
export { configureSchematicRuntime, type SchematicRuntimeOptions } from "./schematic-runtime.js";

export { MAX_SCHEMATIC_SPACING, MIN_SCHEMATIC_SPACING } from "./schematic-types.js";

export interface SchematicLayoutOptions extends ConnectionLayoutPreferences {
  /** View-default changes keep explicit styles fixed; changed spacing also repairs explicit automatic perpendicular paths. */
  inheritedOnly?: boolean;
  includeExplicitPerpendicular?: boolean;
  operation: "arrange-route" | "route-only";
  /** Request-only route selection. Omission retains the existing schematic policy. */
  crossingPolicy?: "avoid" | "balanced";
  arrangement: "staggered" | "banded";
  direction: LayoutDirection;
  spacing: number;
  /** Auto reserves extra routing space for dense movable views; compact keeps the original search. */
  routingSpace?: "auto" | "compact";
  nodeIds?: string[];
  /** Rank rooted components by undirected relationship distance, then route; semantic roles do not reverse these presentation ranks. */
  rootIds?: string[];
  respectPins?: boolean;
  preserveManualRoutes?: boolean;
  caption: "label" | "type" | "both" | "hidden";
  edgeRoles?: Record<string, { role: LayoutEdgeRole; direction?: "forward" | "reverse" }>;
  /** Global editor presentation used only for this calculation; never saved in the view. */
  display?: DiagramDisplayOptions;
}

export interface SchematicLayoutPlan extends LayoutPlan {
  stats: {
    selectedNodes: number;
    movedNodes: number;
    routedEdges: number;
    preservedManualEdges: number;
    failedEdges: number;
    elkUsed: boolean;
    libavoidUsed: boolean;
    typedRefinement?: TypedLayoutRefinementStats;
    /** Work across all attempts; routedEdges/failedEdges describe only the final result. */
    routingAttempts?: number;
    fastPathCandidates?: number;
    nativeFallbackEdges?: number;
    repairAttempts?: number;
    /** Final-result route counts; all reusable paths passed fresh geometry and semantic validation. */
    reusedRoutes?: number;
    invalidatedRoutes?: number;
    compactionAttempts?: number;
    compactionMode?: "none" | "packed" | "tracks";
    compactionWorkUnits?: number;
    compactionWorkLimit?: number;
    compactionBudgetExhausted?: boolean;
    expandedLayoutWidth?: number;
    expandedLayoutHeight?: number;
    channelRouting?: boolean;
    channelRoutingAttempts?: number;
    channelRoutedEdges?: number;
    channelFailedEdges?: number;
    channelGroups?: number;
    channelTracks?: number;
    layoutWidth?: number;
    layoutHeight?: number;
    balancedRouting?: NonNullable<SchematicRoutingResult["balanced"]> & {
      /** Complete visible geometry, including protected and unresolved retained routes. */
      before: BalancedRoutingMetrics;
      after: BalancedRoutingMetrics;
      validProposalEdges: string[];
      runtimeMs: number;
      renderAuditWorkUnits: number;
      renderAuditWorkLimit: number;
      /** Automatic layout measures routing against its newly placed nodes. */
      beforeStage?: "after-layout";
    };
  };
}

/** Internal preview hooks; none of these controls are persisted in the model. */
export interface SchematicLayoutRuntime {
  /** Internal first stage of a balanced automatic layout; routing is audited separately. */
  placementOnly?: boolean;
  /** A composed postpass keeps the chosen placement algorithm and its settings. */
  preserveSettings?: boolean;
  routing?: Pick<
    SchematicRoutingOptions,
    "workBudget" | "shouldStop" | "allowNative" | "edgeOrder" | "reuseRoutes" | "crossingPenalty"
  >;
  check?(): void;
  routes?(value: {
    nodes: readonly SchematicNode[];
    routes: readonly SchematicRoutedEdge[];
    protectedEdgeIds: ReadonlySet<string>;
    spacingEdgeIds?: ReadonlySet<string>;
    complete: boolean;
  }): void;
}

const compare = (a: { id: string }, b: { id: string }) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
const manualRoute = (edge: SchematicEdge) =>
  edge.occurrence.routeMode === "manual" ||
  (edge.occurrence.routeMode !== "auto" && !!edge.occurrence.routingPoints?.length);
const sameGeometry = (a: EdgeGeometry, b: EdgeGeometry) =>
  a.routing === b.routing &&
  a.routeMode === b.routeMode &&
  JSON.stringify(a.routingPoints ?? []) === JSON.stringify(b.routingPoints ?? []) &&
  JSON.stringify(a.labelPlacement ?? null) === JSON.stringify(b.labelPlacement ?? null);
const settingsSignature = (value: ViewLayoutSettings | undefined) =>
  JSON.stringify(value, (_key, entry: unknown) =>
    entry !== null && typeof entry === "object" && !Array.isArray(entry)
      ? Object.fromEntries(Object.entries(entry).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : entry,
  );

/** Reconstruct retained routes with the same port/body anchors used by previews. */
export function retainedSchematicRoute(
  edge: SchematicEdge,
  byId: ReadonlyMap<string, SchematicNode>,
  connections: ConnectionLayoutPreferences,
): Point[] | undefined {
  const { source, target } = schematicGroupEndpoints(byId, edge);
  if (!source || !target) return;
  const center = (node: SchematicNode): Point => ({
    x: node.occurrence.x + node.occurrence.width / 2,
    y: node.occurrence.y + node.occurrence.height / 2,
  });
  const portAnchor = (node: SchematicNode, portId: string | undefined): Point | undefined => {
    const bounds = node.occurrence;
    const port =
      portId === undefined
        ? undefined
        : portTabs(node.ports, bounds).find((tab) => tab.id === portId);
    return port ? { x: bounds.x + port.anchor.x, y: bounds.y + port.anchor.y } : undefined;
  };
  const anchor = (node: SchematicNode, toward: Point): Point => {
    const bounds = node.occurrence;
    if (
      effectiveEdgeRouting(edge.occurrence, connections) === "orthogonal-rounded" &&
      edge.occurrence.routeMode === "auto" &&
      bends.length
    )
      return orthogonalBodyAnchor(bounds, node.type.shape, toward);
    return centerBodyAnchor(bounds, node.type.shape, toward);
  };
  const bends = edge.occurrence.routingPoints?.length
    ? edge.occurrence.routingPoints
    : source === target
      ? [
          {
            x: source.occurrence.x + source.occurrence.width + 36,
            y: source.occurrence.y + source.occurrence.height / 3,
          },
          { x: source.occurrence.x + source.occurrence.width + 36, y: source.occurrence.y - 36 },
          { x: source.occurrence.x + source.occurrence.width / 2, y: source.occurrence.y - 36 },
        ]
      : [];
  const sourcePort = portAnchor(source, edge.relationship.sourcePortId),
    targetPort = portAnchor(target, edge.relationship.targetPortId);
  return [
    sourcePort ?? anchor(source, bends[0] ?? targetPort ?? center(target)),
    ...bends,
    targetPort ?? anchor(target, bends.at(-1) ?? sourcePort ?? center(source)),
  ];
}

/**
 * A pure preview shared by Bun/MCP and the browser worker. Applying its one
 * updateViewLayout command is the only persistence step. Semantic entities,
 * bindings, ports, source files and other view occurrences remain untouched.
 */
export async function planSchematicLayout(
  document: ModelDocument,
  profile: Profile,
  viewId: string,
  options: SchematicLayoutOptions,
  onProgress?: LayoutProgressReporter,
  runtime: SchematicLayoutRuntime = {},
): Promise<SchematicLayoutPlan> {
  const anchored = edgeLabelLayoutInput(document, profile, viewId);
  if (anchored) {
    const resolved = {
      ...options,
      preserveManualRoutes: options.preserveManualRoutes ?? options.crossingPolicy === "balanced",
    };
    return finishEdgeLabelLayout(
      document,
      profile,
      anchored,
      await planSchematicLayout(
        anchored.document,
        profile,
        viewId,
        edgeLabelLayoutOptions(anchored, resolved),
        onProgress,
        runtime,
      ),
      resolved,
    );
  }
  const started = performance.now();
  const balanced = options.crossingPolicy === "balanced";
  runtime.check?.();
  onProgress?.({ stage: "preparing" });
  if (!["arrange-route", "route-only"].includes(options.operation))
    throw new Error("Unknown Schematic operation.");
  if (
    options.crossingPolicy !== undefined &&
    !["avoid", "balanced"].includes(options.crossingPolicy)
  )
    throw new Error("Unknown Schematic crossing policy.");
  if (options.crossingPolicy !== undefined && options.operation !== "route-only")
    throw new Error("Crossing policy requires route-only layout.");
  if (!["staggered", "banded"].includes(options.arrangement))
    throw new Error("Unknown Schematic arrangement.");
  if (!LAYOUT_DIRECTIONS.includes(options.direction))
    throw new Error("Unknown Schematic direction.");
  if (!["label", "type", "both", "hidden"].includes(options.caption))
    throw new Error("Unknown Schematic caption policy.");
  if (options.routingSpace !== undefined && !["auto", "compact"].includes(options.routingSpace))
    throw new Error("Unknown Schematic routing-space policy.");
  if (
    !Number.isFinite(options.spacing) ||
    options.spacing < MIN_SCHEMATIC_SPACING ||
    options.spacing > MAX_SCHEMATIC_SPACING
  )
    throw new Error(
      `Schematic spacing must be between ${MIN_SCHEMATIC_SPACING} and ${MAX_SCHEMATIC_SPACING}.`,
    );
  const projection = projectView(document, profile, viewId);
  const nodeValues = Object.values(projection.nodes).sort(compare),
    edgeValues = Object.values(projection.edges).sort(compare);
  if (nodeValues.length > MAX_GEOMETRY_NODES || edgeValues.length > MAX_GEOMETRY_EDGES)
    throw new Error(
      `Schematic layout supports at most ${MAX_GEOMETRY_NODES} visible nodes and ${MAX_GEOMETRY_EDGES} visible edges.`,
    );
  const warnings: string[] = [];
  const presentation = viewId === ALL_VIEW_ID ? document.allLayout : document.views[viewId];
  const connections = resolveConnectionPreferences(presentation?.layout, options);
  const savedConnections = resolveConnectionPreferences(presentation?.layout);
  const keepSettings = balanced || runtime.preserveSettings === true;
  const renderedConnections = keepSettings ? savedConnections : connections;
  if (
    balanced &&
    (connections.connectionRouting !== "perpendicular" || connections.edgeOverlap !== "none")
  )
    throw new Error(
      'Balanced crossing policy requires connectionRouting: "perpendicular" and edgeOverlap: "none". Crossing policy and segment sharing are separate choices.',
    );
  const hints = presentation?.nodeHints ?? {};
  const edgeRoles = options.edgeRoles ?? presentation?.layout?.edgeRoles;
  const nodeTypes = new Map(profile.nodeTypes.map((type) => [type.id, type]));
  const edgeTypes = new Map(profile.edgeTypes.map((type) => [type.id, type]));
  const displayedPorts = portsForView(document, profile, projection, options.display);
  const containerIndex = new ContainerOccurrenceIndex(document, profile, projection);
  const groupFrames = viewGroupFrames(document, profile, projection, options.display, undefined, {
    index: containerIndex,
  });
  const initiallyVisible = new Set(
    visibleViewEdges(document, profile, projection, groupFrames).map((edge) => edge.id),
  );
  const exteriorFor = (
    occurrence: SchematicNode["occurrence"],
    type: SchematicNode["type"],
    frames = groupFrames,
  ): Bounds[] => {
    // Active frames move their title into the header. Other BPMN captions
    // remain outside the body in both balanced and standard grouped routing.
    if ((!balanced && !frames.size) || frames.has(occurrence.id)) return [];
    const entity = document.entities[occurrence.entityId];
    const caption = bpmnAppearance(
      type.systemId ? type : { ...type, systemId: profile.id },
      occurrence.width,
      occurrence.height,
      entity?.properties,
    )?.caption;
    if (caption?.placement !== "outside" || !entity) return [];
    const text = entityCaption(entity, type, document);
    if (!text.trim()) return [];
    const lines = bpmnCaptionLines(text, caption);
    if (!lines.length) return [];
    const left =
      occurrence.x + caption.x - (caption.anchor === "middle" ? caption.width / 2 : 0) - 3;
    const top = occurrence.y + lines[0].y - caption.fontSize - 3;
    const right = left + caption.width + 6,
      bottom = occurrence.y + lines.at(-1)!.y + 5;
    return [{ x: left, y: top, width: right - left, height: bottom - top }];
  };
  const envelopeFor = (
    occurrence: SchematicNode["occurrence"],
    ports: SchematicNode["ports"],
    type: SchematicNode["type"],
    frames = groupFrames,
  ): Bounds => {
    let bounds = nodePortLayoutBounds(occurrence, ports);
    for (const exterior of exteriorFor(occurrence, type, frames)) {
      const x = Math.min(bounds.x, exterior.x),
        y = Math.min(bounds.y, exterior.y);
      bounds = {
        x,
        y,
        width: Math.max(bounds.x + bounds.width, exterior.x + exterior.width) - x,
        height: Math.max(bounds.y + bounds.height, exterior.y + exterior.height) - y,
      };
    }
    return bounds;
  };
  const nodes: SchematicNode[] = nodeValues.flatMap((occurrence) => {
    const entity = document.entities[occurrence.entityId],
      type = entity && nodeTypes.get(entity.type);
    if (!entity || !type) {
      warnings.push(`Node ${occurrence.id} has an unavailable type and was left unchanged.`);
      return [];
    }
    // Type defaults are copied when an object is created. Use only the saved
    // instance ports here, matching the renderer and explicit port removal.
    const ports = displayedPorts.get(occurrence.id) ?? schemaOrderedPorts(entity.ports, type);
    return [
      {
        occurrence,
        type: nodeTypeForView(type, options.display, entity),
        ports,
        slotDisplay: effectiveSlotDisplay(options.display ?? {}, entity.id),
        groupFrame: groupFrames.get(occurrence.id),
        envelope: envelopeFor(occurrence, ports, nodeTypeForView(type, options.display, entity)),
        exteriorObstacles: exteriorFor(occurrence, nodeTypeForView(type, options.display, entity)),
        hint: hints[occurrence.id],
        band: schematicBand(profile, type, hints[occurrence.id]),
      },
    ];
  });
  const allEdges: SchematicEdge[] = edgeValues.flatMap((occurrence) => {
    const relationship = document.relationships[occurrence.relationshipId],
      type = relationship && edgeTypes.get(relationship.type);
    if (!relationship || !type) {
      warnings.push(`Edge ${occurrence.id} has an unavailable type and was left unchanged.`);
      return [];
    }
    const appearance = edgeTypeForView(type, options.display, relationship);
    return [
      {
        occurrence: {
          ...occurrence,
          labelAppearance: effectiveLabelAppearance(
            occurrence.labelAppearance,
            presentation?.layout,
          ),
        },
        relationship,
        type: appearance,
        role: {
          ...schematicEdgeRole(profile, type, edgeRoles),
          direction: edgeRoles?.[type.id]?.direction ?? connections.relationDirection,
        },
        flexibleHierarchy:
          !edgeRoles?.[type.id] && isFlexibleHierarchyEdge(type, relationship.properties),
        caption: viewRelationshipCaption(
          relationship,
          appearance,
          profile.id,
          occurrence.labelAppearance?.mode ??
            (balanced ? presentation?.layout?.caption : options.caption),
        ),
        groupingTitle: viewRelationshipCaption(relationship, appearance, profile.id, "label"),
      },
    ];
  });
  const membershipOwners = new Map(
    allEdges.map(({ occurrence, relationship }) => [
      occurrence.id,
      containerRelationOwner(
        edgeTypes.get(relationship.type),
        relationship,
        profile.id,
        containerIndex.facts.containers.has(relationship.sourceId),
      ),
    ]),
  );
  const renderedEdges = (values: readonly SchematicNode[]): SchematicEdge[] => {
    const frames = new Map(
      values
        .filter((node) => node.groupFrame)
        .map((node) => [node.occurrence.id, node.groupFrame!]),
    );
    if (!frames.size) return allEdges;
    const hasMember = (ownerId: string, memberId: string) =>
      frames.get(ownerId)?.directMembers.includes(memberId) === true;
    return allEdges.filter(
      ({ occurrence }) =>
        !isContainedMembershipEdge(
          occurrence.sourceOccurrenceId,
          occurrence.targetOccurrenceId,
          membershipOwners.get(occurrence.id),
          hasMember,
        ),
    );
  };
  const resolvedPorts = (
    values: readonly SchematicNode[],
    geometry: Readonly<Record<string, EdgeGeometry>> = {},
  ): SchematicNode[] => {
    const frames = viewGroupFrames(
      document,
      profile,
      {
        ...projection,
        nodes: Object.fromEntries(values.map((node) => [node.occurrence.id, node.occurrence])),
      },
      options.display,
    );
    const placed = placePorts(
      values.map((node) => ({
        ...node.occurrence,
        ports: node.ports,
        portHints: node.hint?.ports,
      })),
      allEdges.map(({ occurrence, relationship }) => ({
        sourceId: occurrence.sourceOccurrenceId,
        targetId: occurrence.targetOccurrenceId,
        sourcePortId: relationship.sourcePortId,
        targetPortId: relationship.targetPortId,
        routingPoints: geometry[occurrence.id]?.routingPoints ?? occurrence.routingPoints,
      })),
    );
    return values.map((node) => ({
      ...node,
      ports: placed.get(node.occurrence.id),
      groupFrame: frames.get(node.occurrence.id),
      envelope: envelopeFor(node.occurrence, placed.get(node.occurrence.id), node.type, frames),
      exteriorObstacles: exteriorFor(node.occurrence, node.type, frames),
    }));
  };
  const nodeIds = new Set(nodes.map((node) => node.occurrence.id));
  const selected =
    options.nodeIds === undefined
      ? nodeIds
      : new Set(options.nodeIds.filter((id) => nodeIds.has(id)));
  if (options.nodeIds?.some((id) => !nodeIds.has(id)))
    warnings.push("Some selected occurrences are not visible in this projection and were ignored.");
  const scopedEdges = allEdges.filter(
    (edge) =>
      selected.has(edge.occurrence.sourceOccurrenceId) ||
      selected.has(edge.occurrence.targetOccurrenceId),
  );
  const preserved =
    (options.preserveManualRoutes ?? balanced) ? scopedEdges.filter(manualRoute) : [];
  const visiblePreserved = preserved.filter((edge) => initiallyVisible.has(edge.occurrence.id));
  const preservedIds = new Set(preserved.map((edge) => edge.occurrence.id));
  if (options.inheritedOnly) {
    for (const edge of scopedEdges)
      if (
        edge.occurrence.routing !== undefined &&
        !(
          options.includeExplicitPerpendicular &&
          edge.occurrence.routing === "orthogonal-rounded" &&
          !manualRoute(edge)
        )
      )
        preservedIds.add(edge.occurrence.id);
  }
  const routeEdges = scopedEdges.filter((edge) => !preservedIds.has(edge.occurrence.id));
  const perpendicularEdges = routeEdges.filter(
    (edge) => effectiveEdgeRouting(edge.occurrence, connections) === "orthogonal-rounded",
  );
  const protectedIds = new Set(
    nodes
      .filter((node) => options.respectPins === true && node.hint?.pinned)
      .map((node) => node.occurrence.id),
  );
  if (options.operation === "arrange-route" && visiblePreserved.length) {
    for (const edge of visiblePreserved) {
      protectedIds.add(edge.occurrence.sourceOccurrenceId);
      protectedIds.add(edge.occurrence.targetOccurrenceId);
    }
    warnings.push(
      `${visiblePreserved.length} manual route${visiblePreserved.length === 1 ? "" : "s"} preserved; their endpoints stay fixed while other selected nodes are arranged.`,
    );
  }
  let positions: Record<string, Bounds> = {};
  let elkUsed = false;
  if (options.operation === "arrange-route" && selected.size) {
    onProgress?.({ stage: "arranging" });
    const routedIds = new Set(routeEdges.map((edge) => edge.occurrence.id));
    const protectedCorridors = allEdges
      .filter(
        (edge) => initiallyVisible.has(edge.occurrence.id) && !routedIds.has(edge.occurrence.id),
      )
      .flatMap((edge) => {
        const source = projection.nodes[edge.occurrence.sourceOccurrenceId],
          target = projection.nodes[edge.occurrence.targetOccurrenceId];
        if (!source || !target) return [];
        const points = [
          { x: source.x + source.width / 2, y: source.y + source.height / 2 },
          ...(edge.occurrence.routingPoints ?? []),
          { x: target.x + target.width / 2, y: target.y + target.height / 2 },
        ];
        return points
          .slice(1)
          .map((point, index) =>
            segmentBounds(points[index], point, connections.minimumNodeEdgeDistance),
          );
      });
    if (options.rootIds?.length) {
      if (options.rootIds.some((id) => !selected.has(id)))
        throw new Error("Choose hierarchy roots within the layout scope.");
      const { planViewLayout } = await import("./layout.js");
      const rooted = planViewLayout(
        document,
        profile,
        viewId,
        {
          algorithm: "layered-enhanced",
          ...connections,
          direction: options.direction,
          spacing: options.spacing,
          nodeIds: [...selected],
          rootIds: [...new Set(options.rootIds)],
          respectPins: options.respectPins,
          preserveManualRoutes: options.preserveManualRoutes,
          layerWrapping: presentation?.layout?.layerWrapping !== false,
          maxLayerSpan: presentation?.layout?.maxLayerSpan,
          edgeLengthPriority: presentation?.layout?.edgeLengthPriority ?? "longest-first",
          display: options.display,
        },
        onProgress,
      );
      for (const operation of rooted.operations) {
        if (operation.kind === "updateNodeOccurrence" && operation.viewId === viewId)
          positions[operation.occurrenceId] = operation.bounds;
        if (operation.kind === "updateViewLayout" && operation.viewId === viewId)
          Object.assign(positions, operation.nodes);
      }
      warnings.push(...rooted.warnings);
      runtime.check?.();
    } else {
      const arrangement = await arrangeSchematicNodes(
        nodes,
        allEdges,
        selected,
        protectedIds,
        { ...options, ...connections },
        protectedCorridors,
      );
      positions = arrangement.nodes;
      elkUsed = arrangement.elkUsed;
      warnings.push(...arrangement.warnings);
    }
  }
  const relocate = (boundsById: Readonly<Record<string, Bounds>>) =>
    resolvedPorts(
      nodes.map((node) => {
        const bounds = boundsById[node.occurrence.id];
        if (!bounds) return node;
        const occurrence = { ...node.occurrence, ...bounds };
        return { ...node, occurrence, envelope: envelopeFor(occurrence, node.ports, node.type) };
      }),
    );
  const changedPositions = (boundsById: Readonly<Record<string, Bounds>>) =>
    Object.fromEntries(
      nodes.flatMap((node) => {
        const bounds = boundsById[node.occurrence.id];
        return bounds && (bounds.x !== node.occurrence.x || bounds.y !== node.occurrence.y)
          ? [[node.occurrence.id, bounds]]
          : [];
      }),
    );
  const compactPositions = positions;
  let channelDirection: LayoutDirection | undefined;
  // A complete dense view can trade space for bounded routing work. Partial,
  // pinned, manual, or unsupported projections retain conservative routing.
  if (
    !runtime.placementOnly &&
    connections.connectionRouting === "perpendicular" &&
    options.operation === "arrange-route" &&
    options.routingSpace !== "compact" &&
    nodes.length >= 128 &&
    allEdges.length >= nodes.length &&
    nodes.length === nodeValues.length &&
    allEdges.length === edgeValues.length &&
    initiallyVisible.size === allEdges.length &&
    selected.size === nodes.length &&
    protectedIds.size === 0 &&
    preserved.length === 0 &&
    perpendicularEdges.length === allEdges.length
  ) {
    const spaced = spreadSchematicChannels(
      relocate(compactPositions),
      allEdges,
      Math.max(options.spacing, connections.minimumNodeDistance),
      options.direction,
      connections.minimumEdgeDistance,
      connections.minimumNodeEdgeDistance,
    );
    if (spaced) {
      positions = changedPositions(spaced);
      channelDirection = options.direction;
    }
  }
  let relocated = relocate(positions);
  const visibleRoutes = (
    values: readonly SchematicNode[],
    geometry: Readonly<Record<string, EdgeGeometry>> = {},
  ): SchematicRoutedEdge[] => {
    const byId = new Map(values.map((node) => [node.occurrence.id, node]));
    return renderedEdges(values).flatMap((edge) => {
      const occurrence = { ...edge.occurrence },
        patch = geometry[edge.occurrence.id];
      if (patch)
        for (const key of ["routing", "routeMode", "routingPoints", "labelPlacement"] as const) {
          if (patch[key] === undefined) continue;
          if (patch[key] === null) delete occurrence[key];
          else Object.assign(occurrence, { [key]: patch[key] });
        }
      const rendered = {
        ...edge,
        occurrence: {
          ...occurrence,
          routing: effectiveEdgeRouting(occurrence, renderedConnections),
        },
      };
      const points = retainedSchematicRoute(rendered, byId, renderedConnections);
      return points ? [{ edge: rendered, points }] : [];
    });
  };
  const balancedBefore = balanced
    ? measureBalancedRoutes(relocated, visibleRoutes(relocated), connections)
    : undefined;
  const groupRouteAudit = !runtime.placementOnly && relocated.some((node) => node.groupFrame);
  const renderPortLayout =
    balanced || groupRouteAudit
      ? new Map(
          relocated.map((node) => [
            node.occurrence.id,
            JSON.stringify(portTabs(node.ports, node.occurrence)),
          ]),
        )
      : undefined;
  const routedIds = new Set(perpendicularEdges.map((edge) => edge.occurrence.id));
  const route = async (
    values: readonly SchematicNode[],
    channels?: LayoutDirection,
  ): Promise<SchematicRoutingResult> => {
    const visible = renderedEdges(values),
      visibleIds = new Set(visible.map((edge) => edge.occurrence.id));
    const visiblePerpendicular = perpendicularEdges.filter((edge) =>
      visibleIds.has(edge.occurrence.id),
    );
    if (runtime.placementOnly) {
      const edges: Record<string, EdgeGeometry> = {};
      for (const edge of routeEdges)
        if (
          visibleIds.has(edge.occurrence.id) &&
          (Object.hasOwn(positions, edge.occurrence.sourceOccurrenceId) ||
            Object.hasOwn(positions, edge.occurrence.targetOccurrenceId))
        ) {
          edges[edge.occurrence.id] = {
            ...(edge.occurrence.routing === undefined ? {} : { routing: edge.occurrence.routing }),
            routeMode: "auto",
            routingPoints: [],
            labelPlacement: null,
          };
        }
      return {
        edges,
        paths: {},
        warnings: [],
        failed: [],
        libavoidUsed: false,
        fastPathCandidates: 0,
        nativeFallbackEdges: 0,
        repairAttempts: 0,
        channelRoutedEdges: 0,
        channelGroups: 0,
        channelTracks: 0,
        reusedRoutes: 0,
        invalidatedRoutes: 0,
        refinementAborted: false,
      };
    }
    const byId = new Map(values.map((node) => [node.occurrence.id, node]));
    const directGeometry = new Map(
      (balanced
        ? []
        : routeEdges.filter(
            (edge) => visibleIds.has(edge.occurrence.id) && !routedIds.has(edge.occurrence.id),
          )
      ).map((edge) => [
        edge.occurrence.id,
        {
          ...(edge.occurrence.routing === undefined ? {} : { routing: edge.occurrence.routing }),
          routeMode: "auto" as const,
          routingPoints: [],
          labelPlacement: null,
        },
      ]),
    );
    const fixedRoutes = visible
      .filter((edge) => !routedIds.has(edge.occurrence.id))
      .flatMap((edge) => {
        const geometry = directGeometry.get(edge.occurrence.id);
        const retained = keepSettings
          ? {
              ...edge,
              occurrence: {
                ...edge.occurrence,
                routing: effectiveEdgeRouting(edge.occurrence, savedConnections),
              },
            }
          : edge;
        const points = retainedSchematicRoute(
          geometry
            ? { ...retained, occurrence: { ...retained.occurrence, ...geometry } }
            : retained,
          byId,
          renderedConnections,
        );
        return points ? [{ edge: retained, points }] : [];
      });
    const fixedSpacing = new EdgeSpacingIndex(
      connections.minimumEdgeDistance,
      byId,
      connections.edgeOverlap,
    );
    for (const fixed of fixedRoutes) {
      if (!balanced && visiblePerpendicular.length && fixedSpacing.problem(fixed))
        warnings.push(
          `Protected connections remain closer than the requested ${connections.minimumEdgeDistance}-unit gap. Release manual routes or adjust their endpoints to separate them.`,
        );
      fixedSpacing.add(fixed);
    }
    const result = await routeSchematicEdges(values, visiblePerpendicular, {
      fixedRoutes,
      onProgress,
      channelDirection: channels,
      minimumNodeEdgeDistance: connections.minimumNodeEdgeDistance,
      minimumEdgeDistance: connections.minimumEdgeDistance,
      edgeOverlap: connections.edgeOverlap,
      // A short detour is preferable to a feasible crossing in the readable
      // hierarchy preset. The caller can still tune this bounded search cost.
      crossingPenalty: 1000,
      reuseRoutes:
        !channels && (options.operation === "route-only" || Object.keys(positions).length === 0),
      ...runtime.routing,
      ...(balanced ? { crossingPolicy: "balanced" as const } : {}),
    });
    if (keepSettings)
      for (const edge of visiblePerpendicular) {
        const id = edge.occurrence.id,
          geometry = result.edges[id];
        if (!geometry) continue;
        // Preserve the planned shape even for reused bends. A style-only change
        // must survive the unchanged-geometry filter when view defaults stay fixed.
        result.edges[id] = {
          ...geometry,
          routing:
            edge.occurrence.routing === undefined &&
            savedConnections.connectionRouting === "perpendicular"
              ? undefined
              : "orthogonal-rounded",
        };
      }
    for (const [id, geometry] of directGeometry) {
      const points = fixedRoutes.find((route) => route.edge.occurrence.id === id)?.points;
      if (!points) {
        result.failed.push(id);
        result.warnings.push(`Edge ${id}: a visible endpoint is unavailable; existing route kept.`);
        continue;
      }
      result.edges[id] = geometry;
      result.paths[id] = [...points];
    }
    return result;
  };
  let routed = await route(relocated, channelDirection);
  runtime.check?.();
  const routingWork = {
    routingAttempts: 0,
    libavoidUsed: false,
    fastPathCandidates: 0,
    nativeFallbackEdges: 0,
    repairAttempts: 0,
  };
  const recordWork = (result: SchematicRoutingResult) => {
    routingWork.routingAttempts++;
    routingWork.libavoidUsed ||= result.libavoidUsed;
    routingWork.fastPathCandidates += result.fastPathCandidates;
    routingWork.nativeFallbackEdges += result.nativeFallbackEdges;
    routingWork.repairAttempts += result.repairAttempts;
  };
  recordWork(routed);
  const channelWork = channelDirection
    ? {
        channelRoutingAttempts: 1,
        channelRoutedEdges: routed.channelRoutedEdges,
        channelFailedEdges: routed.failed.length,
        channelGroups: routed.channelGroups,
      }
    : undefined;
  if (channelDirection && routed.failed.length) {
    // Construction is a candidate, never permission to accept invalid geometry.
    // Discard its entire placement before trying the existing compact strategy.
    positions = compactPositions;
    channelDirection = undefined;
    relocated = relocate(positions);
    routed = await route(relocated);
    recordWork(routed);
  }
  let compaction:
    | {
        compactionAttempts: number;
        compactionMode: "none" | "packed" | "tracks";
        compactionWorkUnits: number;
        compactionWorkLimit: number;
        compactionBudgetExhausted: boolean;
        expandedLayoutWidth: number;
        expandedLayoutHeight: number;
      }
    | undefined;
  if (
    channelDirection &&
    !routed.failed.length &&
    renderedEdges(relocated).length === allEdges.length
  ) {
    const packedBounds = packSchematicChannels(
      relocate(compactPositions),
      allEdges,
      Math.max(options.spacing, connections.minimumNodeDistance),
      options.direction,
      connections.minimumEdgeDistance,
      connections.minimumNodeEdgeDistance,
    );
    const packedPositions = packedBounds ? changedPositions(packedBounds) : undefined;
    const refined = await refineSchematicChannels(
      { nodes: relocated, positions, routing: routed },
      packedPositions
        ? { nodes: relocate(packedPositions), positions: packedPositions }
        : undefined,
      perpendicularEdges,
      channelDirection,
      onProgress,
      undefined,
      connections.minimumEdgeDistance,
      connections.edgeOverlap,
      connections.minimumNodeEdgeDistance,
      connections.minimumNodeDistance,
    );
    for (const attempt of refined.attempts) {
      recordWork(attempt);
      if (channelWork) {
        channelWork.channelRoutingAttempts++;
        channelWork.channelRoutedEdges += attempt.channelRoutedEdges;
        channelWork.channelFailedEdges += attempt.failed.length;
      }
    }
    positions = refined.plan.positions;
    relocated = [...refined.plan.nodes];
    routed = refined.plan.routing;
    if (channelWork) channelWork.channelGroups = routed.channelGroups;
    compaction = {
      compactionAttempts: refined.attempts.length,
      compactionMode: refined.mode,
      compactionWorkUnits: refined.workUnits,
      compactionWorkLimit: refined.workLimit,
      compactionBudgetExhausted: refined.budgetExhausted,
      expandedLayoutWidth: refined.expandedWidth,
      expandedLayoutHeight: refined.expandedHeight,
    };
  }
  if (routed.failed.length && Object.keys(positions).length) {
    // A failed path cannot be safely left attached to newly moved nodes. Revert
    // the proposed positions and make a useful route-only plan at their old ones.
    warnings.push(
      `Arrangement left ${routed.failed.length} connection${routed.failed.length === 1 ? "" : "s"} without a clear corridor. Node positions were kept and routing was retried at their current positions.`,
    );
    positions = {};
    relocated = resolvedPorts(nodes);
    routed = await route(relocated);
    recordWork(routed);
  }
  warnings.push(...routed.warnings);
  const frames = new Map(relocated.map((node) => [node.occurrence.id, node.groupFrame]));
  const nodeGapWarning = nodeDistanceWarning(
    relocated.map((node) => ({ ...node.envelope, id: node.occurrence.id })),
    connections.minimumNodeDistance,
    (a, b) =>
      !!frames.get(a.id)?.effectiveMembers.includes(b.id) ||
      !!frames.get(b.id)?.effectiveMembers.includes(a.id),
  );
  if (nodeGapWarning) warnings.push(nodeGapWarning);
  if (runtime.routes && !balanced && !groupRouteAudit) {
    const byId = new Map(relocated.map((node) => [node.occurrence.id, node]));
    runtime.routes({
      nodes: relocated,
      routes: allEdges.flatMap((edge) => {
        const points =
          routed.paths[edge.occurrence.id] ?? retainedSchematicRoute(edge, byId, connections);
        return points ? [{ edge, points }] : [];
      }),
      protectedEdgeIds: new Set(
        allEdges
          .filter((edge) => !routedIds.has(edge.occurrence.id))
          .map((edge) => edge.occurrence.id),
      ),
      spacingEdgeIds: new Set(
        allEdges
          .filter(
            (edge) => effectiveEdgeRouting(edge.occurrence, connections) === "orthogonal-rounded",
          )
          .map((edge) => edge.occurrence.id),
      ),
      complete: !routed.refinementAborted && routed.failed.length === 0,
    });
  }
  onProgress?.({ stage: "finalizing" });
  const edgeGeometry: Record<string, EdgeGeometry> = {};
  for (const edge of routeEdges) {
    const geometry = routed.edges[edge.occurrence.id];
    // A planner owns the complete route when it moves either endpoint. Even an
    // unchanged bend array is explicit: omitting it would let bounds-edit
    // normalization reconstruct the previous route at the new node positions.
    const endpointMoved =
      Object.hasOwn(positions, edge.occurrence.sourceOccurrenceId) ||
      Object.hasOwn(positions, edge.occurrence.targetOccurrenceId);
    if (geometry && (endpointMoved || !sameGeometry(edge.occurrence, geometry)))
      edgeGeometry[edge.occurrence.id] = geometry;
  }
  // Port sides and body anchors are derived again by the renderer after saving
  // bends. Audit that final geometry, including routes kept after a failure.
  // Removing an invalid proposal can expose its old route to another proposal;
  // therefore prune until stable, never call a colliding partial update valid.
  let renderAuditWorkUnits = 0;
  const renderAuditWorkLimit = BALANCED_ROUTING_DEFAULTS.workLimit;
  let balancedAfter: BalancedRoutingMetrics | undefined;
  if ((balanced && routed.balanced) || groupRouteAudit) {
    let remainingChecks = renderAuditWorkLimit;
    for (let pass = 0; pass <= routeEdges.length; pass++) {
      const finalNodes = resolvedPorts(relocated, edgeGeometry);
      const finalRoutes = visibleRoutes(finalNodes, edgeGeometry).map((route) =>
        prepareBalancedRoute(route, finalNodes),
      );
      const rejected = new Map<string, string>();
      // Automatic port sides are derived from incident bends. A route-only
      // proposal must not move a named attachment or re-anchor a protected
      // route as a side effect of that derivation. Remove contributing changes
      // and recompute the displayed ports before accepting a partial proposal.
      const movedPortOwners = new Set(
        finalNodes
          .filter(
            (node) =>
              JSON.stringify(portTabs(node.ports, node.occurrence)) !==
              renderPortLayout?.get(node.occurrence.id),
          )
          .map((node) => node.occurrence.id),
      );
      for (const edge of allEdges)
        if (Object.hasOwn(edgeGeometry, edge.occurrence.id)) {
          const moved = [
            edge.occurrence.sourceOccurrenceId,
            edge.occurrence.targetOccurrenceId,
          ].filter((id) => movedPortOwners.has(id));
          if (moved.length)
            rejected.set(
              edge.occurrence.id,
              `saved bends would move named ports on ${[...new Set(moved)].join(", ")}`,
            );
        }
      for (const candidate of finalRoutes) {
        const id = candidate.route.edge.occurrence.id;
        if (!Object.hasOwn(edgeGeometry, id) || rejected.has(id)) continue;
        const units = candidate.pieces.length * finalNodes.length + candidate.pieces.length ** 2;
        if (units > remainingChecks) {
          rejected.set(id, "final rendered-geometry audit budget exhausted");
          continue;
        }
        remainingChecks -= units;
        const own = balancedRouteProblems(candidate, finalNodes, connections);
        if (own.problem) {
          rejected.set(id, own.problem);
          continue;
        }
        const crossings: Point[] = [];
        for (const other of finalRoutes) {
          if (other.route.edge.occurrence.id === id) continue;
          if (!other.valid) {
            rejected.set(
              id,
              `cannot validate against retained edge ${other.route.edge.occurrence.id}: ${other.problem}`,
            );
            break;
          }
          const units = candidate.pieces.length * other.pieces.length;
          if (units > remainingChecks) {
            rejected.set(id, "final rendered-geometry audit budget exhausted");
            break;
          }
          remainingChecks -= units;
          const pair = measureBalancedPair(candidate, other, connections.minimumEdgeDistance);
          const pairProblem = balanced
            ? pair.problem
            : pair.captionCollisions
              ? "a route or caption obscures another caption"
              : undefined;
          if (pairProblem) {
            rejected.set(id, `${pairProblem} with ${other.route.edge.occurrence.id}`);
            break;
          }
          crossings.push(...pair.crossings);
        }
        if (balanced && !rejected.has(id) && coincidentCrossingPoints(crossings).length)
          rejected.set(id, "multiple routes meet at the same crossing");
      }
      relocated = finalNodes;
      if (!rejected.size) break;
      for (const [edgeId, reason] of rejected) {
        delete edgeGeometry[edgeId];
        delete routed.edges[edgeId];
        delete routed.paths[edgeId];
        if (!routed.failed.includes(edgeId)) routed.failed.push(edgeId);
        if (routed.balanced && !routed.balanced.unresolved.some((item) => item.edgeId === edgeId))
          routed.balanced.unresolved.push({ edgeId, reason });
        if (routed.balanced && reason.includes("budget exhausted"))
          routed.balanced.budgetExhausted = true;
        warnings.push(
          `Edge ${edgeId}: ${reason}; existing route kept and excluded from the valid partial proposal.`,
        );
      }
    }
    renderAuditWorkUnits = renderAuditWorkLimit - remainingChecks;
    routed.failed.sort();
    routed.balanced?.unresolved.sort((a, b) =>
      a.edgeId < b.edgeId ? -1 : a.edgeId > b.edgeId ? 1 : 0,
    );
    if (balanced)
      balancedAfter = measureBalancedRoutes(relocated, visibleRoutes(relocated, edgeGeometry), {
        ...connections,
        unresolvedRoutes: routed.failed.length,
      });
    const retainedConflicts = balancedAfter
      ? balancedAfter.overlaps +
        balancedAfter.nodeCollisions +
        balancedAfter.captionCollisions +
        balancedAfter.invalidRoutes +
        balancedAfter.invalidCrossings +
        balancedAfter.selfIntersections +
        balancedAfter.spacingViolations
      : 0;
    if (retainedConflicts)
      warnings.push(
        "Retained visible routes still contain routing conflicts; review the after metrics. Only audited route changes are included in this proposal.",
      );
    runtime.routes?.({
      nodes: relocated,
      routes: visibleRoutes(relocated, edgeGeometry),
      protectedEdgeIds: new Set(
        allEdges
          .filter((edge) => !routedIds.has(edge.occurrence.id))
          .map((edge) => edge.occurrence.id),
      ),
      spacingEdgeIds: routedIds,
      complete: !routed.refinementAborted && routed.failed.length === 0 && !retainedConflicts,
    });
  }
  // Routing can change the connection defaults, not the next placement algorithm or its inputs.
  const settings: ViewLayoutSettings =
    options.operation === "route-only"
      ? {
          ...presentation?.layout,
          connectionRouting: connections.connectionRouting,
          edgeOverlap: connections.edgeOverlap,
          minimumNodeEdgeDistance: connections.minimumNodeEdgeDistance,
          minimumEdgeDistance: connections.minimumEdgeDistance,
          caption: options.caption,
        }
      : {
          ...connections,
          preset: "schematic",
          arrangement: options.arrangement,
          direction: options.direction,
          spacing: options.spacing,
          caption: options.caption,
          ...(presentation?.layout?.labelPosition && {
            labelPosition: presentation.layout.labelPosition,
          }),
          ...(presentation?.layout?.labelAlignment && {
            labelAlignment: presentation.layout.labelAlignment,
          }),
          ...(presentation?.layout?.labelBackground && {
            labelBackground: presentation.layout.labelBackground,
          }),
          routingSpace: options.routingSpace ?? "auto",
          ...(presentation?.layout?.slotDisplay === undefined
            ? {}
            : { slotDisplay: presentation.layout.slotDisplay }),
          ...(presentation?.layout?.representation === undefined
            ? {}
            : { representation: presentation.layout.representation }),
          ...(presentation?.layout?.structreeMarkdown && {
            structreeMarkdown: presentation.layout.structreeMarkdown,
          }),
          ...(edgeRoles
            ? {
                edgeRoles: Object.fromEntries(
                  Object.entries(edgeRoles)
                    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
                    .map(([id, role]) => [id, { ...role }]),
                ),
              }
            : {}),
        };
  // Persisted schema parsing can reorder keys without changing any preference.
  const settingsChanged =
    !keepSettings && settingsSignature(presentation?.layout) !== settingsSignature(settings);
  const nodeCount = Object.keys(positions).length,
    edgeCount = Object.keys(edgeGeometry).length;
  const extent = channelDirection ? schematicPlanExtent(relocated, routed.paths) : undefined;
  const channelExtent = extent
    ? { layoutWidth: extent.width, layoutHeight: extent.height }
    : undefined;
  const balancedRouting =
    balanced && routed.balanced && balancedBefore && balancedAfter
      ? {
          ...routed.balanced,
          before: balancedBefore,
          after: balancedAfter,
          validProposalEdges: Object.keys(edgeGeometry).sort(),
          runtimeMs: performance.now() - started,
          renderAuditWorkUnits,
          renderAuditWorkLimit,
        }
      : undefined;
  return {
    operations:
      nodeCount || edgeCount || settingsChanged
        ? [
            {
              kind: "updateViewLayout",
              viewId,
              ...(nodeCount ? { nodes: positions } : {}),
              ...(edgeCount ? { edges: edgeGeometry } : {}),
              ...(settingsChanged ? { settings } : {}),
            },
          ]
        : [],
    nodeCount,
    edgeCount,
    warnings,
    stats: {
      selectedNodes: selected.size,
      movedNodes: nodeCount,
      routedEdges: Object.keys(routed.edges).length,
      preservedManualEdges: visiblePreserved.length,
      failedEdges: routed.failed.length,
      reusedRoutes: routed.reusedRoutes,
      invalidatedRoutes: routed.invalidatedRoutes,
      elkUsed,
      ...routingWork,
      ...compaction,
      ...(balancedRouting ? { balancedRouting } : {}),
      ...(channelWork
        ? {
            ...channelWork,
            channelRouting: !!channelDirection,
            channelTracks: routed.channelTracks,
            ...channelExtent,
          }
        : {}),
    },
  };
}
