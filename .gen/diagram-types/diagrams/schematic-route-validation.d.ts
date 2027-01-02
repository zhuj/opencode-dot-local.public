import type { Bounds, Point } from "./contracts.js";
import type { SchematicEndpoint } from "./schematic-endpoints.js";
import { type SchematicSpatialIndex } from "./schematic-geometry.js";
import type { SchematicEdge, SchematicNode } from "./schematic-types.js";
type Obstacle = Bounds & {
    id: string;
};
/** The authoritative full-path guard, shared by fresh candidates and reused routes. */
export declare function schematicPathProblem(points: readonly Point[], source: SchematicEndpoint, target: SchematicEndpoint, obstacles: SchematicSpatialIndex<Obstacle>, clearance?: number): string | undefined;
/**
 * Existing automatic geometry is only a candidate. Its anchors, port sides,
 * terminal fans and every obstacle are checked again against the fresh graph.
 * Pairwise semantic sharing is checked by the caller against retained routes.
 */
export declare function reusableSchematicPath(edge: SchematicEdge, nodes: ReadonlyMap<string, SchematicNode>, obstacles: SchematicSpatialIndex<Obstacle>, minimumEdgeDistance?: number, clearance?: number): Point[] | undefined;
export {};
