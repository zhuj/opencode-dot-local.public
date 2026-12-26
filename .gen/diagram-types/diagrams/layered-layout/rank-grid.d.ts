import type { EdgeLengthPriority } from "../contracts.js";
export interface RankItem {
    readonly index: number;
    readonly type: string;
    readonly primarySize: number;
    readonly crossSize: number;
    readonly primaryInset: number;
    readonly crossInset: number;
}
export interface RankPoint {
    readonly primary: number;
    readonly cross: number;
}
interface RankGridOptions {
    readonly spacing: number;
    readonly maxSpan: number;
    readonly primary: number;
    readonly priority?: EdgeLengthPriority;
    readonly parents: ReadonlyMap<number, readonly RankPoint[]>;
    readonly check: () => void;
}
/** Each rank commits independently. Child or skip-rank edges cannot choose an earlier grid. */
export declare function arrangeRankGrid(items: readonly RankItem[], options: RankGridOptions): {
    members: {
        item: RankItem;
        primary: number;
        cross: number;
    }[];
    primarySpan: number;
    wrapped: boolean;
    iterations: number;
    improvements: number;
};
export {};
