import type { ViewGroupFrame } from "./container-presentation.js";
import type { Bounds, EdgeOccurrence, EdgeType, NodeLayoutHint, NodeOccurrence, NodeType, PortDefinition, Relationship, SlotDisplay } from "./contracts.js";
import type { SchematicBand, SchematicEdgeRole } from "./schematic-policy.js";
export declare const MIN_SCHEMATIC_SPACING = 24;
export declare const MAX_SCHEMATIC_SPACING = 400;
export interface SchematicNode {
    occurrence: NodeOccurrence;
    type: NodeType;
    ports?: readonly PortDefinition[];
    slotDisplay?: SlotDisplay;
    envelope: Bounds;
    /** Rendered content outside the body, e.g. a BPMN event's caption. */
    exteriorObstacles?: readonly Bounds[];
    /** An enclosing frame is permeable only to its own member connections. */
    groupFrame?: ViewGroupFrame;
    /** Request-local endpoint envelope for a permeable group with native ports. */
    endpointEnvelope?: Bounds;
    /** Request-local reserved region belonging to another endpoint's frame. */
    obstacleOwnerId?: string;
    band: SchematicBand;
    hint?: NodeLayoutHint;
}
export interface SchematicEdge {
    occurrence: EdgeOccurrence;
    relationship: Relationship;
    type: EdgeType;
    role: SchematicEdgeRole;
    /** May influence rank placement in either direction; never changes routing endpoints. */
    flexibleHierarchy?: boolean;
    caption: string;
    /** Authored title used for grouping, independent of hidden/type-only captions. */
    groupingTitle?: string;
}
