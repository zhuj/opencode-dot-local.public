import type { Bounds, Point } from "./contracts.js";
import { SchematicSpatialIndex } from "./schematic-geometry.js";
/** The original detailed visibility grid, retained for native-route repairs and difficult corridors. */
export declare function distinctSchematicPath(source: Point, target: Point, rectangles: readonly Bounds[], obstacles: SchematicSpatialIndex<Bounds>, occupied: readonly (readonly Point[])[], seed?: readonly Point[], shouldStop?: () => boolean, crossingPenalty?: number, minimumDistance?: number, spacingPaths?: readonly (readonly Point[])[]): Point[] | undefined;
/**
 * Search simple corridors and then obstacle corners before adding every other
 * edge's bend coordinates. All occupied lines and obstacles still participate
 * in collision tests; a failed compact search is not proof that no route exists.
 */
export declare function quickSchematicPath(source: Point, target: Point, rectangles: readonly Bounds[], obstacles: SchematicSpatialIndex<Bounds>, occupied: readonly (readonly Point[])[], shouldStop?: () => boolean, crossingPenalty?: number, minimumDistance?: number, spacingPaths?: readonly (readonly Point[])[]): Point[] | undefined;
