import { type BalancedRoutingDiagnostics } from "./balanced-routing.js";
import type { Bounds, EdgeGeometry, EdgeOverlap, LayoutDirection, Point } from "./contracts.js";
import type { LayoutProgressReporter } from "./layout-progress.js";
import { type PortSide } from "./port-geometry.js";
import { type SchematicEndpoint as Endpoint } from "./schematic-endpoints.js";
import { SchematicSpatialIndex } from "./schematic-geometry.js";
import { type SchematicRoutedEdge } from "./schematic-sharing.js";
import type { SchematicEdge, SchematicNode } from "./schematic-types.js";
import type { SchematicWorkBudget } from "./schematic-work-budget.js";
type Obstacle = Bounds & {
    id: string;
};
export interface SchematicRoutingOptions {
    /** Request-only readable crossings policy; omitted/avoid retain the established router. */
    crossingPolicy?: "avoid" | "balanced";
    minimumNodeEdgeDistance?: number;
    minimumEdgeDistance?: number;
    edgeOverlap?: EdgeOverlap;
    fixedRoutes?: readonly SchematicRoutedEdge[];
    onProgress?: LayoutProgressReporter;
    /** Internal strategy, only after the planner has reserved complete-view routing bands. */
    channelDirection?: LayoutDirection;
    channelCompaction?: "packed" | "tracks";
    workBudget?: SchematicWorkBudget;
    /** Revalidate persisted auto geometry against this fresh graph before routing local changes. */
    reuseRoutes?: boolean;
    /** Typed refinement uses interruptible searches under one shared wall-clock budget. */
    shouldStop?: () => boolean;
    allowNative?: boolean;
    edgeOrder?: "id" | "reverse" | "short-first" | "long-first";
    crossingPenalty?: number;
}
export interface SchematicRoutingResult {
    balanced?: BalancedRoutingDiagnostics;
    edges: Record<string, EdgeGeometry>;
    paths: Record<string, Point[]>;
    warnings: string[];
    failed: string[];
    libavoidUsed: boolean;
    fastPathCandidates: number;
    nativeFallbackEdges: number;
    repairAttempts: number;
    channelRoutedEdges: number;
    channelGroups: number;
    channelTracks: number;
    reusedRoutes: number;
    invalidatedRoutes: number;
    refinementAborted: boolean;
}
declare function preferences(node: SchematicNode, other: SchematicNode, self: boolean, end: "source" | "target", sourceSide?: PortSide): PortSide[];
declare function endpoint(node: SchematicNode, portId: string | undefined, sides: PortSide[], obstacles: SchematicSpatialIndex<Obstacle>, clearance: number): Endpoint | undefined;
/**
 * Native routing is optional by mode/workload (grouped/balanced paths may
 * never load it), but once this async path is selected a native failure
 * fails closed rather than publishing unvalidated geometry (DIA-13).
 * Both paths use exactly the same final guards.
 */
export declare function routeSchematicEdges(nodes: readonly SchematicNode[], edges: readonly SchematicEdge[], options?: SchematicRoutingOptions): Promise<SchematicRoutingResult>;
/** Deterministic bounded search for atomic geometry edits; never initializes WASM. */
export declare function routeSchematicEdgesSync(nodes: readonly SchematicNode[], edges: readonly SchematicEdge[], options?: SchematicRoutingOptions): SchematicRoutingResult;
/** Shared endpoint construction; balanced routing retains the established port/shape contract. */
export { endpoint as schematicEndpoint, preferences as schematicEndpointPreferences };
