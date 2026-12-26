import {
  DEFAULT_CONNECTION_PREFERENCES,
  resolveConnectionPreferences,
} from "./connection-preferences.js";
import type {
  ConnectionLayoutPreferences,
  DiagramDisplayOptions,
  LayoutDirection,
  ModelDocument,
  Profile,
} from "./contracts.js";
import type { FiniteLayoutOptions } from "./finite-layout.js";
import {
  isBalancedRouting,
  normalizeRoutingStrategy,
  type RoutingStrategy,
} from "./layout-routing-strategy.js";
import { projectView } from "./projections.js";
import type { SchematicLayoutOptions } from "./schematic-layout.js";
import { schematicEdgeRole } from "./schematic-policy.js";
import {
  archimateDefaults,
  preferredLayout,
  typedLayoutsForView,
} from "./typed-layout/availability.js";

/** Shared defaults for API calls and the editor's first layout preview. */
export const SCHEMATIC_LAYOUT_DEFAULTS = Object.freeze({
  ...DEFAULT_CONNECTION_PREFERENCES,
  operation: "arrange-route",
  arrangement: "staggered",
  direction: "down",
  spacing: 72,
  routingSpace: "auto",
  respectPins: false,
  preserveManualRoutes: false,
  caption: "type",
} satisfies SchematicLayoutOptions);

export type LayoutActionPreset = "hierarchy" | "flow" | "route";
export interface LayoutActionOptions extends ConnectionLayoutPreferences {
  preset: LayoutActionPreset;
  routingStrategy?: RoutingStrategy;
  /** Request-only route selection; never persisted as a view preference. */
  crossingPolicy?: "avoid" | "balanced";
  direction?: LayoutDirection;
  spacing?: number;
  nodeIds?: string[];
  /** Presentation roots; omitted scope still means the whole view. */
  rootIds?: string[];
  respectPins?: boolean;
  preserveManualRoutes?: boolean;
  /** Keep explicit group and swimlane frames fixed while arranging their members. */
  preserveGroups?: boolean;
  display?: DiagramDisplayOptions;
}

/** Resolve intent into the existing shared planners. No semantic data is edited. */
export function layoutActionOptions(
  document: ModelDocument,
  profile: Profile,
  viewId: string,
  action: LayoutActionOptions,
): FiniteLayoutOptions {
  action = normalizeRoutingStrategy(action);
  if (action.crossingPolicy !== undefined && action.preset !== "route")
    throw new Error("Crossing policy is available only for the route preset.");
  const view = projectView(document, profile, viewId),
    saved = view.layout;
  const roots = action.rootIds?.length ? [...new Set(action.rootIds)] : undefined;
  const compatible = view.all ? [] : typedLayoutsForView(profile, view.viewTypeId);
  const specialized = preferredLayout(compatible, saved);
  const architectural =
    !view.all &&
    (profile.id === "archimate4" || compatible.some((item) => item.systemId === "archimate4"));
  if (architectural) {
    const defaults = archimateDefaults(saved);
    action = {
      ...action,
      relationDirection: action.relationDirection ?? defaults.relationDirection,
      respectPins: action.respectPins ?? defaults.respectPins,
      preserveManualRoutes: action.preserveManualRoutes ?? defaults.preserveManualRoutes,
      preserveGroups:
        action.preserveGroups ?? (action.preset !== "route" && defaults.preserveGroups),
    };
  }
  const common = {
    ...resolveConnectionPreferences(saved, action),
    spacing: action.spacing ?? saved?.spacing ?? SCHEMATIC_LAYOUT_DEFAULTS.spacing,
    respectPins: action.respectPins === true,
    preserveManualRoutes: action.preserveManualRoutes ?? isBalancedRouting(action),
    ...(action.preserveGroups === undefined ? {} : { preserveGroups: action.preserveGroups }),
    ...(action.routingStrategy === undefined ? {} : { routingStrategy: action.routingStrategy }),
    ...(action.nodeIds ? { nodeIds: [...new Set(action.nodeIds)] } : {}),
    ...(action.display ? { display: action.display } : {}),
  };
  if (
    action.crossingPolicy === "balanced" &&
    (common.connectionRouting !== "perpendicular" || common.edgeOverlap !== "none")
  )
    throw new Error(
      "Balanced routing requires connectionRouting: perpendicular and edgeOverlap: none.",
    );
  if (action.preset === "hierarchy" && specialized && !roots)
    return {
      ...common,
      algorithm: "typed",
      layoutId: specialized.id,
      direction: action.direction ?? saved?.direction ?? specialized.defaultDirection,
      routeEdges: true,
      layerWrapping: saved?.layerWrapping !== false,
      ...(saved?.maxLayerSpan === undefined ? {} : { maxLayerSpan: saved.maxLayerSpan }),
      edgeLengthPriority: saved?.edgeLengthPriority ?? "longest-first",
    };
  let edgeRoles = saved?.edgeRoles;
  if (action.preset === "flow") {
    edgeRoles = { ...edgeRoles };
    const used = new Set(
      Object.values(view.edges).map((edge) => document.relationships[edge.relationshipId]?.type),
    );
    for (const type of profile.edgeTypes)
      if (used.has(type.id)) {
        const role = schematicEdgeRole(profile, type, saved?.edgeRoles);
        // Flow follows the selected relationship order without rewriting endpoints.
        // Notes and identity links do not become parent/child relationships.
        if (role.role !== "annotation" && type.universalKind !== "is-the-same")
          edgeRoles[type.id] = { role: "hierarchy", direction: common.relationDirection };
      }
  }
  return {
    ...SCHEMATIC_LAYOUT_DEFAULTS,
    ...common,
    algorithm: "schematic",
    ...(action.crossingPolicy === undefined ? {} : { crossingPolicy: action.crossingPolicy }),
    operation: action.preset === "route" ? "route-only" : "arrange-route",
    arrangement: action.preset === "route" ? (saved?.arrangement ?? "staggered") : "banded",
    direction:
      action.direction ?? saved?.direction ?? (action.preset === "flow" ? "right" : "down"),
    caption: saved?.caption ?? SCHEMATIC_LAYOUT_DEFAULTS.caption,
    routingSpace: saved?.routingSpace ?? SCHEMATIC_LAYOUT_DEFAULTS.routingSpace,
    ...(edgeRoles ? { edgeRoles } : {}),
    ...(roots && action.preset !== "route" ? { rootIds: roots } : {}),
  };
}

/** Saved layout choices remain defaults; a new view matches MCP. */
export function defaultLayoutOptions(
  document: ModelDocument,
  profile: Profile,
  viewId: string,
): FiniteLayoutOptions {
  const view = projectView(document, profile, viewId),
    saved = view.layout;
  const preferences = resolveConnectionPreferences(saved);
  if (saved?.preset === "typed") {
    const compatible = view.all ? [] : typedLayoutsForView(profile, view.viewTypeId);
    if (compatible.some((layout) => layout.id === saved.typedLayout?.id))
      return layoutActionOptions(document, profile, viewId, { preset: "hierarchy" });
  }
  if (saved?.preset === "layered-enhanced")
    return {
      ...preferences,
      algorithm: "layered-enhanced",
      direction: saved.direction ?? "right",
      spacing: saved.spacing ?? 72,
      respectPins: false,
      preserveManualRoutes: false,
      layerWrapping: saved.layerWrapping !== false,
      ...(saved.maxLayerSpan === undefined ? {} : { maxLayerSpan: saved.maxLayerSpan }),
      edgeLengthPriority: saved.edgeLengthPriority ?? "longest-first",
    };
  // Classic Layered records direction and spacing without a preset. Preserve
  // that explicit choice; display-only settings do not opt a new view into it.
  if (saved?.preset === undefined && saved?.direction !== undefined && saved.spacing !== undefined)
    return {
      ...preferences,
      algorithm: "layered",
      direction: saved.direction,
      spacing: saved.spacing,
      respectPins: false,
      preserveManualRoutes: false,
    };
  return {
    ...SCHEMATIC_LAYOUT_DEFAULTS,
    ...preferences,
    algorithm: "schematic",
    ...(saved?.direction ? { direction: saved.direction } : {}),
    ...(saved?.spacing ? { spacing: saved.spacing } : {}),
    ...(saved?.arrangement ? { arrangement: saved.arrangement } : {}),
    ...(saved?.routingSpace ? { routingSpace: saved.routingSpace } : {}),
    ...(saved?.caption ? { caption: saved.caption } : {}),
    ...(saved?.edgeRoles ? { edgeRoles: saved.edgeRoles } : {}),
  };
}
