import { type EdgeGeometryPatch, type Operation } from "./contracts.js";
/**
 * Operational per-layout computation caps (layout engines and layout-planning
 * option schemas). These are not model/document capacities; see
 * MAX_MODEL_ENTITIES/MAX_MODEL_RELATIONSHIPS in model-limits.ts.
 */
export declare const MAX_GEOMETRY_NODES = 2000;
export declare const MAX_GEOMETRY_EDGES = 4000;
export type GeometryOperation = Extract<Operation, {
    kind: "updateNodeOccurrence" | "updateEdgeOccurrence" | "updateViewLayout";
}>;
export declare function isGeometryOperation(operation: Operation): operation is GeometryOperation;
/** Configuration and label styling flush outstanding movement before acknowledgement. */
export declare function isDeferredGeometryOperation(operation: Operation): operation is GeometryOperation;
export declare function labelPlacementFromArgs(args: Record<string, unknown> | undefined): Pick<EdgeGeometryPatch, "labelPlacement">;
/** Compact one caller's large layout; never merge independently guarded writes. */
export declare function compactGeometryOperations(operations: Operation[]): Operation[];
