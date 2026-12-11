import type { SchematicRoutedEdge } from "../../schematic-sharing.js";
import type { SchematicEdge, SchematicNode } from "../../schematic-types.js";
/** Valid geometry on both sides: finite crossing cost can replace a long perimeter detour. */
export declare function crossingDetourFixture(): {
    nodes: SchematicNode[];
    moving: SchematicEdge;
    fixed: SchematicRoutedEdge;
};
/** A similar-length route without a crossing should win instead. */
export declare function comparableCrossingFixture(): {
    nodes: SchematicNode[];
    moving: SchematicEdge;
    fixed: SchematicRoutedEdge;
};
