import type { ConnectionLayoutPreferences, DiagramDisplayOptions, LayoutDirection, ModelDocument, Profile } from "./contracts.js";
import type { FiniteLayoutOptions } from "./finite-layout.js";
import { type RoutingStrategy } from "./layout-routing-strategy.js";
/** Shared defaults for API calls and the editor's first layout preview. */
export declare const SCHEMATIC_LAYOUT_DEFAULTS: Readonly<{
    minimumNodeDistance: number;
    minimumNodeEdgeDistance: number;
    relationDirection: import("./contracts.js").RelationDirection;
    connectionRouting: import("./contracts.js").ConnectionRouting;
    edgeOverlap: import("./contracts.js").EdgeOverlap;
    minimumEdgeDistance: number;
    operation: "arrange-route";
    arrangement: "staggered";
    direction: "down";
    spacing: number;
    routingSpace: "auto";
    respectPins: false;
    preserveManualRoutes: false;
    caption: "type";
}>;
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
export declare function layoutActionOptions(document: ModelDocument, profile: Profile, viewId: string, action: LayoutActionOptions): FiniteLayoutOptions;
/** Saved layout choices remain defaults; a new view matches MCP. */
export declare function defaultLayoutOptions(document: ModelDocument, profile: Profile, viewId: string): FiniteLayoutOptions;
