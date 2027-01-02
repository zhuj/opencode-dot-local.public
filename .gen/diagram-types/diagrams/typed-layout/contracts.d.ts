import type { ConnectionLayoutPreferences, DiagramDisplayOptions, DocumentationLink, EdgeOccurrence, EdgeType, Entity, LayerLayoutPreferences, LayoutDirection, ModelDocument, NodeOccurrence, NodeType, Profile, Relationship, ViewProjection } from "../contracts.js";
/** An occurrence and its declared vocabulary origin; no inference from names or colors. */
export interface TypedLayoutNode {
    id: string;
    occurrence: NodeOccurrence;
    entity: Entity;
    type: NodeType;
    systemId: string;
    typeId: string;
}
export interface TypedLayoutEdge {
    id: string;
    occurrence: EdgeOccurrence;
    relationship: Relationship;
    type: EdgeType;
    systemId: string;
    typeId: string;
    source: string;
    target: string;
}
export interface TypedLayoutContext {
    document: ModelDocument;
    profile: Profile;
    view: ViewProjection;
    /** Physical reading direction for tie-breaking among otherwise interchangeable peers. */
    visibleDirection?: LayoutDirection;
    nodes: readonly TypedLayoutNode[];
    edges: readonly TypedLayoutEdge[];
}
/** Logical cells are packed with measured node/port envelopes by the common planner. */
export interface TypedLayoutCell {
    id: string;
    column: number;
    row: number;
    order?: number;
}
export interface TypedLayoutArrangement {
    cells: TypedLayoutCell[];
    /** Preserve matching order slots across columns inside a semantic row/lane. */
    alignOrderSlots?: boolean;
    warnings?: string[];
}
/** Subsystems own each algorithm in a separate file and expose this common contract. */
export interface TypedViewLayout {
    id: string;
    version: number;
    systemId: "safe" | "archimate4";
    label: string;
    description: string;
    /** Local view-type identifiers. Namespace resolution belongs to catalog discovery. */
    viewTypes: readonly string[];
    /** Alternative reading patterns must not change the automatic hierarchy choice. */
    explicitOnly?: boolean;
    /** Natural presentation axis; user direction rotates or reflects the complete arrangement. */
    defaultDirection: LayoutDirection;
    /** Explicit natural rank/band axis. Omitted for semantic matrices whose coordinates must not fold. */
    layerAxis?: "row" | "column";
    documentation: readonly DocumentationLink[];
    arrange(context: TypedLayoutContext): TypedLayoutArrangement;
}
export interface TypedLayoutOptions extends LayerLayoutPreferences, ConnectionLayoutPreferences {
    algorithm: "typed";
    layoutId: string;
    direction: LayoutDirection;
    spacing: number;
    readabilityFirst?: boolean;
    nodeIds?: string[];
    respectPins?: boolean;
    preserveManualRoutes?: boolean;
    routeEdges?: boolean;
    display?: DiagramDisplayOptions;
}
