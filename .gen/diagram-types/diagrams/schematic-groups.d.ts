import type { Bounds, Point } from "./contracts.js";
import { SchematicSpatialIndex } from "./schematic-geometry.js";
import type { SchematicEdge, SchematicNode } from "./schematic-types.js";
export type RoutingObstacle = Bounds & {
    id: string;
};
export declare const schematicFrameOpen: (node: SchematicNode, edge: SchematicEdge) => boolean;
export declare const withinBounds: (inner: Bounds, outer: Bounds, tolerance?: number) => boolean;
/** Internal owner links use the same header attachment as the canvas and SVG.
 * Explicit named ports remain on the original native shell. */
export declare function schematicGroupEndpoint(node: SchematicNode, otherId: string, portId?: string): SchematicNode;
export declare function schematicGroupEndpoints(nodes: ReadonlyMap<string, SchematicNode>, edge: SchematicEdge): {
    source?: SchematicNode;
    target?: SchematicNode;
};
/** A frame is open to a connection only when it actually encloses an endpoint.
 * Headers, native rails, lower symbols and named port tabs still reserve ink. */
export declare function schematicNodeObstacles(node: SchematicNode, edge: SchematicEdge): Bounds[];
/** Both members stay inside every shared enclosing content region. */
export declare function schematicCommonGroupBounds(nodes: readonly SchematicNode[], edge: SchematicEdge): Bounds[];
export declare function schematicGroupPathProblem(points: readonly Point[], nodes: readonly SchematicNode[], edge: SchematicEdge, captions?: readonly Bounds[]): string | undefined;
export declare function schematicGroupObstacles(nodes: readonly SchematicNode[], edge: SchematicEdge, clearance: number): RoutingObstacle[];
export declare function schematicObstacleIndex(rectangles: readonly RoutingObstacle[]): SchematicSpatialIndex<RoutingObstacle>;
/** Adapt one legacy route search without changing its requested sharing policy.
 * Virtual obstacles are request-local; they never become model occurrences. */
export declare function schematicNodesForGroupRoute(nodes: readonly SchematicNode[], edge: SchematicEdge, cornerReserve?: number): SchematicNode[];
