import type { Point } from "./contracts.js";
/**
 * Exact non-overlap alone would permit visibly coincident long runs separated
 * by a fraction of a pixel. Constructed channels additionally keep middle runs
 * apart; short terminal fans and exact semantically shared trunks stay valid.
 */
export declare class SchematicChannelClearance {
    private readonly index;
    add(id: string, points: readonly Point[]): void;
    blocks(points: readonly Point[]): boolean;
}
