export type LayoutScope = "all" | "visible" | "selection";
export declare function initialLayoutScope(filtered: boolean, requested?: "all" | "selection"): LayoutScope;
/** Resolve occurrence scope without ever widening a missing or empty visible set. */
export declare function resolveLayoutScope(input: {
    scope: LayoutScope;
    viewNodeIds: readonly string[];
    visibleNodeIds?: readonly string[];
    selectedNodeIds: readonly string[];
    minimumNodes: 1 | 2;
    rootIds?: readonly string[];
}): {
    nodeIds?: string[];
    error?: string;
};
