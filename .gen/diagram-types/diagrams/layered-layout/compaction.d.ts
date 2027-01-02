export interface MeasuredLayerItem {
    id: string;
    /** Extent along the direction in which semantic ranks advance. */
    primarySize: number;
    /** Extent across a semantic rank, including displayed ports. */
    crossSize: number;
}
export interface PackedLayer {
    items: {
        id: string;
        primary: number;
        cross: number;
        band: number;
    }[];
    primarySpan: number;
    crossSpan: number;
    bands: number;
    /** Unavoidable excess when an individual measured envelope exceeds the cap. */
    overflow: number;
}
export interface PackLayerOptions {
    spacing: number;
    maxSpan: number;
    alignment?: "start" | "center" | "end";
    /** The caller's existing deadline; this helper never starts a new budget. */
    check?(): void;
}
/** Measured-area heuristic, bounded for readability; it is not an optimal aspect ratio. */
export declare function automaticLayerSpan(items: readonly MeasuredLayerItem[], spacing: number): number;
/**
 * Wrap consecutive members of ONE semantic rank into consecutive sublayers.
 * Reading a band across, then advancing to the next band, preserves input order.
 * No graph direction, rank, edge or ownership fact is changed.
 */
export declare function packLayer(items: readonly MeasuredLayerItem[], options: PackLayerOptions): PackedLayer;
