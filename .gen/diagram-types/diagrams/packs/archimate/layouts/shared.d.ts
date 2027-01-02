import type { DocumentationLink } from "../../../contracts.js";
import type { TypedLayoutCell, TypedLayoutContext, TypedLayoutEdge, TypedLayoutNode } from "../../../typed-layout/contracts.js";
import { type LayoutArc } from "../../../typed-layout/graph.js";
export declare const archimateLayoutSources: readonly DocumentationLink[];
export declare const archimateKind: (node: TypedLayoutNode | undefined) => string | undefined;
export declare const archimateEdge: (edge: TypedLayoutEdge, ...types: string[]) => boolean;
export declare const behaviorKinds: Set<string>;
export declare const informationKinds: Set<string>;
export declare const activeKinds: Set<string>;
export declare function median(values: readonly number[], fallback: number): number;
interface TrackPreferences {
    seed?: ReadonlyMap<string, number>;
    flexible?: readonly LayoutArc[];
}
export declare const flexibleLinks: (edges: readonly TypedLayoutEdge[]) => readonly LayoutArc[];
/** Four bounded sweeps preserve meaningful ranks while aligning continuations across unequal bands.
 * Weak components cannot collide in a shared rank; disjoint categorical bands reuse free tracks.
 * Only occurrence IDs participate: repeated references remain independent placements.
 */
export declare function alignedTracks(nodeIds: readonly string[], bands: ReadonlyMap<string, number>, arcs: readonly LayoutArc[], { seed, flexible }?: TrackPreferences): Map<string, number>;
/** Categorical bands remain fixed; topology only chooses peer order and shared alignment slots. */
export declare function alignedBandCells(context: TypedLayoutContext, band: (node: TypedLayoutNode) => number, axis?: "right" | "down", arcs?: readonly LayoutArc[]): TypedLayoutCell[];
export declare function alignedMatrixCells(context: TypedLayoutContext, column: (node: TypedLayoutNode) => number, row: (node: TypedLayoutNode) => number, arcs?: readonly LayoutArc[]): TypedLayoutCell[];
/** Attach context through actual visible relationships in linear graph passes, never by title or proximity. */
export declare function attachedColumns(context: TypedLayoutContext, anchors: ReadonlyMap<string, number>, accepts: (edge: TypedLayoutEdge) => boolean, fallback: number): Map<string, number>;
/** Common v4 behavior has a domain only when visible allocation/realization records support it. */
export declare function explicitDomains(context: TypedLayoutContext): Map<string, Set<string>>;
export {};
