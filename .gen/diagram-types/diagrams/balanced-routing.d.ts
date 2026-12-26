import { type PreparedBalancedRoute } from "./balanced-route-geometry.js";
import type { EdgeLabelPlacement } from "./contracts.js";
import { type SchematicRoutingOptions, type SchematicRoutingResult } from "./schematic-routing.js";
import type { SchematicRoutedEdge } from "./schematic-sharing.js";
import type { SchematicEdge, SchematicNode } from "./schematic-types.js";
export interface BalancedRoutingDiagnostics {
    unresolved: {
        edgeId: string;
        reason: string;
    }[];
    refinements: number;
    workUnits: number;
    workLimit: number;
    budgetExhausted: boolean;
    candidateEvaluations: number;
}
/** Same attachment rules as the SVG renderer; no synthetic center-to-center obstacle paths. */
export declare function originalBalancedRoute(edge: SchematicEdge, nodes: ReadonlyMap<string, SchematicNode>): SchematicRoutedEdge | undefined;
/** Label candidates stay on the same route; a collision is never accepted at a finite penalty. */
export declare function balancedCaptionPlacement(route: SchematicRoutedEdge, nodes: readonly SchematicNode[], others: readonly PreparedBalancedRoute[], preferred?: EdgeLabelPlacement | null): EdgeLabelPlacement | null | undefined;
/** Deterministic bounded route-only search; all candidates pass rendered hard geometry checks. */
export declare function routeBalancedEdges(nodes: readonly SchematicNode[], edges: readonly SchematicEdge[], options?: SchematicRoutingOptions): SchematicRoutingResult;
