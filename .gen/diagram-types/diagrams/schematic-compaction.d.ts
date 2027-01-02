import type { Bounds, EdgeOverlap, LayoutDirection, Point } from "./contracts.js";
import type { LayoutProgressReporter } from "./layout-progress.js";
import { type SchematicRoutingResult } from "./schematic-routing.js";
import type { SchematicEdge, SchematicNode } from "./schematic-types.js";
import { SchematicWorkBudget } from "./schematic-work-budget.js";
export interface SchematicChannelPlan {
    nodes: readonly SchematicNode[];
    positions: Record<string, Bounds>;
    routing: SchematicRoutingResult;
}
export interface SchematicCompactionResult {
    plan: SchematicChannelPlan;
    mode: "none" | "packed" | "tracks";
    attempts: SchematicRoutingResult[];
    workUnits: number;
    workLimit: number;
    budgetExhausted: boolean;
    expandedWidth: number;
    expandedHeight: number;
}
/** Node envelopes and all path vertices; captions do not change routing space. */
export declare function schematicPlanExtent(nodes: readonly SchematicNode[], paths: Readonly<Record<string, readonly Point[]>>): {
    width: number;
    height: number;
};
/**
 * Refinement is transactional in memory: a complete validated expanded plan is
 * retained until an entire smaller candidate passes. Work limits never expose
 * a partial candidate, and wall-clock speed cannot change the chosen geometry.
 */
export declare function refineSchematicChannels(expanded: SchematicChannelPlan, packed: Omit<SchematicChannelPlan, "routing"> | undefined, edges: readonly SchematicEdge[], direction: LayoutDirection, onProgress?: LayoutProgressReporter, budget?: SchematicWorkBudget, minimumEdgeDistance?: number, edgeOverlap?: EdgeOverlap, minimumNodeEdgeDistance?: number, minimumNodeDistance?: number): Promise<SchematicCompactionResult>;
