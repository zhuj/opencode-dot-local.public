import type { SchematicRoutingOptions, SchematicRoutingResult } from "./schematic-routing.js";
import type { SchematicEdge, SchematicNode } from "./schematic-types.js";
export interface GroupRoutingRequest {
    nodes: SchematicNode[];
    edges: SchematicEdge[];
    options: SchematicRoutingOptions;
}
/** Each connection sees its own legal group interiors. The established router
 * still decides standard vs shared endpoint paths; only its obstacles differ. */
export declare function schematicGroupRoutingSteps(nodes: readonly SchematicNode[], edges: readonly SchematicEdge[], options: SchematicRoutingOptions): Generator<GroupRoutingRequest, SchematicRoutingResult, SchematicRoutingResult>;
