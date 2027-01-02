import type { TypedLayoutCell, TypedLayoutContext, TypedLayoutNode } from "../../../typed-layout/contracts.js";
import { type LayoutArc } from "../../../typed-layout/graph.js";
/** Weight expresses reading emphasis only; it never changes an authored relationship. */
export interface ReadingArc extends LayoutArc {
    weight?: number;
}
/**
 * Independent components retain disjoint tracks across every band. Within a component,
 * bounded sweeps minimize crossings first, then needless bends and perpendicular span.
 * Only visible occurrence links affect ordering; no ancestry, ownership or dates are inferred.
 */
export declare function alignedTracks(nodeIds: readonly string[], bands: ReadonlyMap<string, number>, readingArcs: readonly ReadingArc[]): Map<string, number>;
export declare function alignedBandCells(context: TypedLayoutContext, band: (node: TypedLayoutNode) => number, axis?: "right" | "down", arcs?: readonly ReadingArc[]): TypedLayoutCell[];
/** Use with alignOrderSlots so missing cards do not collapse a neighboring column's tracks. */
export declare function alignedMatrixCells(context: TypedLayoutContext, column: (node: TypedLayoutNode) => number, row: (node: TypedLayoutNode) => number, arcs?: readonly ReadingArc[]): TypedLayoutCell[];
