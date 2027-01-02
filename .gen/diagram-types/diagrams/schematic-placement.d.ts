import type { Bounds } from "./contracts.js";
import type { SchematicLayoutOptions } from "./schematic-layout.js";
import type { SchematicEdge, SchematicNode } from "./schematic-types.js";
export interface SchematicPlacementResult {
    nodes: Record<string, Bounds>;
    warnings: string[];
    elkUsed: boolean;
}
export declare function arrangeSchematicNodes(nodes: readonly SchematicNode[], edges: readonly SchematicEdge[], selected: ReadonlySet<string>, protectedIds: ReadonlySet<string>, options: SchematicLayoutOptions, protectedCorridors?: readonly Bounds[]): Promise<SchematicPlacementResult>;
