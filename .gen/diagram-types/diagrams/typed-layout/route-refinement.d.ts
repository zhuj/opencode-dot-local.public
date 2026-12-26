import type { EdgeGeometryPatch, EdgeLengthPriority } from "../contracts.js";
import type { SchematicRoutedEdge } from "../schematic-sharing.js";
import { type RouteQuality, type RouteQualityBudget, type RouteQualityInput } from "./route-quality.js";
export interface RouteRefinementProgress {
    routes: readonly SchematicRoutedEdge[];
    /** Only changed automatic routes; source occurrences themselves are never modified. */
    edges: Record<string, EdgeGeometryPatch>;
    quality: RouteQuality;
    attempts: number;
    accepted: number;
}
export interface RouteRefinementOptions extends RouteQualityBudget {
    trackGap?: number;
    maxCandidates?: number;
    maxPasses?: number;
    edgeLengthPriority?: EdgeLengthPriority;
    checkpoint?: () => Promise<void>;
    onImprovement?: (progress: RouteRefinementProgress) => void | Promise<void>;
}
export interface RouteRefinementResult {
    routes: readonly SchematicRoutedEdge[];
    edges: Record<string, EdgeGeometryPatch>;
    before: RouteQuality;
    after: RouteQuality;
    attempts: number;
    accepted: number;
    stopped?: "deadline" | "aborted" | "candidate-limit" | "work-budget";
}
/**
 * Geometry-only local search. A candidate must pass the authoritative route guard,
 * never worsen protected-track conflicts, and strictly improve a complete score.
 * Deadline/cancellation returns only the last completely verified result.
 */
export declare function refineTypedRoutes(input: RouteQualityInput, options?: RouteRefinementOptions): Promise<RouteRefinementResult>;
