import type { Bounds, Point } from "./contracts.js";
import { type PortSide } from "./port-geometry.js";
import { type SchematicSpatialIndex } from "./schematic-geometry.js";
import { type SchematicRoutedEdge } from "./schematic-sharing.js";
import type { SchematicEdge, SchematicNode } from "./schematic-types.js";
export interface SchematicEndpoint {
    anchor: Point;
    stub: Point;
    side: PortSide;
    nodeId: string;
    portId?: string;
    lead: Point[];
}
export interface SchematicEndpointWork {
    edge: SchematicEdge;
    source: SchematicEndpoint;
    target: SchematicEndpoint;
}
type Obstacle = Bounds & {
    id: string;
};
/**
 * Keep exact named anchors. Different semantic groups leave them on different
 * tiny rays; matching groups retain a common lead and fork only outside tabs.
 * Body endpoints instead occupy separate normal attachment slots.
 */
export declare function assignSchematicEndpointLanes(work: readonly SchematicEndpointWork[], nodes: ReadonlyMap<string, SchematicNode>, obstacles: SchematicSpatialIndex<Obstacle>, fixed: readonly SchematicRoutedEdge[], sharedTrunks?: boolean, shouldStop?: () => boolean, minimumDistance?: number, separateInitialLeads?: boolean, fullBodySearch?: boolean): Set<string>;
export {};
