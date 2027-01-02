import type { Bounds } from "./contracts.js";
type DistributionNode = Readonly<Bounds & {
    id: string;
    pinned?: boolean;
}>;
type DistributionResult = {
    readonly kind: "distributed";
    readonly bounds: Map<string, Bounds>;
} | {
    readonly kind: "pinned-conflict";
};
export declare function distributeSelection(selection: readonly DistributionNode[], axis: "x" | "y", minimumGap: number): DistributionResult;
export {};
