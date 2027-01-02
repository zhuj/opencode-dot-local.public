/** Expansion belongs to the editor, never to a shared view definition. */
export interface ViewTreeRow {
    view: {
        id: string;
    };
    depth: number;
    parentId?: string;
    hasChildren: boolean;
}
interface PreferenceStore {
    getItem(key: string): string | null;
    setItem(key: string, value: string): void;
}
export declare class ViewTreeState {
    private readonly key;
    private readonly storage?;
    private readonly collapsed;
    constructor(key: string, storage?: PreferenceStore | undefined);
    get collapsedIds(): ReadonlySet<string>;
    isExpanded(id: string): boolean;
    setExpanded(id: string, expanded: boolean): void;
    expandAll(): void;
    collapseAll(rows: readonly ViewTreeRow[]): void;
    reveal(rows: readonly ViewTreeRow[], id: string): void;
    private save;
}
interface ViewTreeAddress {
    readonly modelId: string;
    readonly viewId: string;
}
/** Observe actual opens, not deferred redraws, which can skip intermediate views. */
export declare class ViewTreeNavigation {
    private current?;
    private revealPending;
    open(address: ViewTreeAddress): void;
    reveal(rows: readonly ViewTreeRow[], expansion: ViewTreeState, locate?: boolean): string | undefined;
}
export declare function viewTreeState(modelId: string, surface: "sidebar" | "manager"): ViewTreeState;
/** Scroll offset to restore after a re-render: keep the position, clamped to the new content size. */
export declare function clampScrollPosition(requested: number, scrollSize: number, clientSize: number): number;
/** Reveal one row without scrolling ancestors of the Views pane. Bounds are relative to the viewport. */
export declare function viewTreeScrollOffset({ position, scrollSize, clientSize, targetStart, targetEnd, }: {
    readonly position: number;
    readonly scrollSize: number;
    readonly clientSize: number;
    readonly targetStart: number;
    readonly targetEnd: number;
}): number;
/** Rows already have normalized parentage, including orphan/cycle fallback roots. */
export declare function viewTreeAncestors(rows: readonly ViewTreeRow[], id: string): string[];
export declare function viewTreeFocusId(rows: readonly ViewTreeRow[], visible: ReadonlySet<string>, { currentId, focusedId }: {
    readonly currentId: string;
    readonly focusedId?: string;
}): string | undefined;
export declare function visibleViewTreeRows<T extends ViewTreeRow>(rows: readonly T[], collapsed: ReadonlySet<string>): T[];
/** Standard tree navigation; opening a view remains an explicit Enter/Space action. */
export declare function navigateViewTree(rows: readonly ViewTreeRow[], collapsed: ReadonlySet<string>, id: string, key: string, searching?: boolean): {
    focusId?: string;
    expanded?: boolean;
} | undefined;
export {};
