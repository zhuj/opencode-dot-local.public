import type { Bounds, LayoutDirection, Point } from "./contracts.js";
import type { SchematicEndpointWork } from "./schematic-endpoints.js";
import type { SchematicEdge, SchematicNode } from "./schematic-types.js";
import type { SchematicWorkBudget } from "./schematic-work-budget.js";
type Direction = LayoutDirection;
/**
 * Dense, fully movable views can reserve a separate routing band for each node.
 * Keep the semantic rank axis exactly as placed; expand only the cross axis.
 * Rank peers (including hierarchy cycles) therefore retain the same depth.
 */
export declare function spreadSchematicChannels(nodes: readonly SchematicNode[], edges: readonly SchematicEdge[], spacing: number, direction: Direction, minimumEdgeDistance?: number, clearance?: number): Record<string, Bounds> | undefined;
/**
 * Share a clear cross-axis row across ranks while preserving every primary
 * coordinate. Canonical peer order makes the result stable after Apply.
 */
export declare function packSchematicChannels(nodes: readonly SchematicNode[], edges: readonly SchematicEdge[], spacing: number, direction: Direction, minimumEdgeDistance?: number, clearance?: number): Record<string, Bounds> | undefined;
interface ChannelPaths {
    paths: Map<string, Point[]>;
    groups: number;
    tracks: number;
}
export interface SchematicChannelOptions {
    minimumNodeEdgeDistance?: number;
    minimumEdgeDistance?: number;
    packedRows?: boolean;
    compactTracks?: boolean;
    workBudget?: SchematicWorkBudget;
}
/** Candidate construction only: every path still passes the authoritative validators. */
export declare function channelSchematicPaths(work: readonly SchematicEndpointWork[], nodes: ReadonlyMap<string, SchematicNode>, direction: Direction, options?: SchematicChannelOptions): ChannelPaths | undefined;
export {};
