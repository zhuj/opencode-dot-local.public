import type { Bounds } from "./contracts.js";
/** Shortest distance between the complete node/port envelopes, including diagonal gaps. */
export declare function nodeEnvelopeDistance(a: Bounds, b: Bounds): number;
/** A single actionable limitation; fixed geometry cannot be silently moved to satisfy a minimum. */
export declare function nodeDistanceWarning(nodes: Iterable<Bounds & {
    id: string;
}>, minimum: number, enclosingPair?: (a: Bounds & {
    id: string;
}, b: Bounds & {
    id: string;
}) => boolean): string | undefined;
