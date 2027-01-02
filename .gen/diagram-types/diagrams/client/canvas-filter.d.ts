import type { ViewProjection } from "../contracts.js";
export interface SemanticQuerySelection {
    nodeIds: string[];
    edgeIds: string[];
    contextNodeIds: string[];
}
export interface OccurrenceQuerySelection {
    nodeIds: string[];
    edgeIds: string[];
    contextNodeIds: string[];
    /** Backing relationships required to display label endpoints, not query matches. */
    contextEdgeIds?: string[];
}
/** Use the same visible occurrences in Info and in exports, including filter context. */
export declare function filteredProjection(view: ViewProjection, viewFilter: OccurrenceQuerySelection): ViewProjection;
/** Preserve repeated occurrences and the exact endpoints of each visible edge. */
export declare function querySelectionOccurrences(view: ViewProjection, selection: SemanticQuerySelection): OccurrenceQuerySelection;
interface FilterElement {
    id: string;
    args?: Record<string, unknown>;
}
interface FilterRoot<T> {
    readonly children: readonly T[];
    add(child: T, index?: number): void;
    removeAll(): void;
}
/** Remove hidden objects from the interaction index as well as the rendered tree. */
export declare class CanvasVisibility<T extends FilterElement> {
    private visible?;
    private readonly original;
    set(ids: readonly string[] | undefined): void;
    allows(id: string): boolean;
    /** A compact publication must patch the complete view, including filtered children. */
    children(root: FilterRoot<T>): readonly T[];
    apply(root: FilterRoot<T>, replace?: boolean): void;
}
export {};
