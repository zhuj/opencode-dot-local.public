import { type BalancedRoutingMetrics } from "./balanced-route-geometry.js";
import { type ConnectionLayoutPreferences, type DiagramDisplayOptions, type LayoutDirection, type LayoutEdgeRole, type ModelDocument, type Point, type Profile } from "./contracts.js";
import type { LayoutPlan } from "./layout.js";
import type { LayoutProgressReporter } from "./layout-progress.js";
import type { SchematicRoutingOptions } from "./schematic-routing.js";
import { type SchematicRoutingResult } from "./schematic-routing.js";
import type { SchematicRoutedEdge } from "./schematic-sharing.js";
import { type SchematicEdge, type SchematicNode } from "./schematic-types.js";
import type { TypedLayoutRefinementStats } from "./typed-layout/execution.js";
export { schematicBand, schematicEdgeRole } from "./schematic-policy.js";
export { configureSchematicRuntime, type SchematicRuntimeOptions } from "./schematic-runtime.js";
export { MAX_SCHEMATIC_SPACING, MIN_SCHEMATIC_SPACING } from "./schematic-types.js";
export interface SchematicLayoutOptions extends ConnectionLayoutPreferences {
    /** View-default changes keep explicit styles fixed; changed spacing also repairs explicit automatic perpendicular paths. */
    inheritedOnly?: boolean;
    includeExplicitPerpendicular?: boolean;
    operation: "arrange-route" | "route-only";
    /** Request-only route selection. Omission retains the existing schematic policy. */
    crossingPolicy?: "avoid" | "balanced";
    arrangement: "staggered" | "banded";
    direction: LayoutDirection;
    spacing: number;
    /** Auto reserves extra routing space for dense movable views; compact keeps the original search. */
    routingSpace?: "auto" | "compact";
    nodeIds?: string[];
    /** Rank rooted components by undirected relationship distance, then route; semantic roles do not reverse these presentation ranks. */
    rootIds?: string[];
    respectPins?: boolean;
    preserveManualRoutes?: boolean;
    caption: "label" | "type" | "both" | "hidden";
    edgeRoles?: Record<string, {
        role: LayoutEdgeRole;
        direction?: "forward" | "reverse";
    }>;
    /** Global editor presentation used only for this calculation; never saved in the view. */
    display?: DiagramDisplayOptions;
}
export interface SchematicLayoutPlan extends LayoutPlan {
    stats: {
        selectedNodes: number;
        movedNodes: number;
        routedEdges: number;
        preservedManualEdges: number;
        failedEdges: number;
        elkUsed: boolean;
        libavoidUsed: boolean;
        typedRefinement?: TypedLayoutRefinementStats;
        /** Work across all attempts; routedEdges/failedEdges describe only the final result. */
        routingAttempts?: number;
        fastPathCandidates?: number;
        nativeFallbackEdges?: number;
        repairAttempts?: number;
        /** Final-result route counts; all reusable paths passed fresh geometry and semantic validation. */
        reusedRoutes?: number;
        invalidatedRoutes?: number;
        compactionAttempts?: number;
        compactionMode?: "none" | "packed" | "tracks";
        compactionWorkUnits?: number;
        compactionWorkLimit?: number;
        compactionBudgetExhausted?: boolean;
        expandedLayoutWidth?: number;
        expandedLayoutHeight?: number;
        channelRouting?: boolean;
        channelRoutingAttempts?: number;
        channelRoutedEdges?: number;
        channelFailedEdges?: number;
        channelGroups?: number;
        channelTracks?: number;
        layoutWidth?: number;
        layoutHeight?: number;
        balancedRouting?: NonNullable<SchematicRoutingResult["balanced"]> & {
            /** Complete visible geometry, including protected and unresolved retained routes. */
            before: BalancedRoutingMetrics;
            after: BalancedRoutingMetrics;
            validProposalEdges: string[];
            runtimeMs: number;
            renderAuditWorkUnits: number;
            renderAuditWorkLimit: number;
            /** Automatic layout measures routing against its newly placed nodes. */
            beforeStage?: "after-layout";
        };
    };
}
/** Internal preview hooks; none of these controls are persisted in the model. */
export interface SchematicLayoutRuntime {
    /** Internal first stage of a balanced automatic layout; routing is audited separately. */
    placementOnly?: boolean;
    /** A composed postpass keeps the chosen placement algorithm and its settings. */
    preserveSettings?: boolean;
    routing?: Pick<SchematicRoutingOptions, "workBudget" | "shouldStop" | "allowNative" | "edgeOrder" | "reuseRoutes" | "crossingPenalty">;
    check?(): void;
    routes?(value: {
        nodes: readonly SchematicNode[];
        routes: readonly SchematicRoutedEdge[];
        protectedEdgeIds: ReadonlySet<string>;
        spacingEdgeIds?: ReadonlySet<string>;
        complete: boolean;
    }): void;
}
/** Reconstruct retained routes with the same port/body anchors used by previews. */
export declare function retainedSchematicRoute(edge: SchematicEdge, byId: ReadonlyMap<string, SchematicNode>, connections: ConnectionLayoutPreferences): Point[] | undefined;
/**
 * A pure preview shared by Bun/MCP and the browser worker. Applying its one
 * updateViewLayout command is the only persistence step. Semantic entities,
 * bindings, ports, source files and other view occurrences remain untouched.
 */
export declare function planSchematicLayout(document: ModelDocument, profile: Profile, viewId: string, options: SchematicLayoutOptions, onProgress?: LayoutProgressReporter, runtime?: SchematicLayoutRuntime): Promise<SchematicLayoutPlan>;
