/** Local presentation preferences. These never change a model or source file. */
export declare const WORKSPACE_LAYOUT_KEY = "model-studio.workspace-layout.v1";
export declare const COLLAPSED_PANEL_WIDTH = 36;
export declare const SPLITTER_WIDTH = 6;
export declare const COMPACT_WORKSPACE_WIDTH = 760;
export declare const PANEL_LIMITS: {
    readonly sidebar: {
        readonly min: 180;
        readonly max: 480;
        readonly initial: 240;
    };
    readonly inspector: {
        readonly min: 220;
        readonly max: 560;
        readonly initial: 280;
    };
    readonly palette: {
        readonly min: 100;
        readonly max: 1000;
        readonly initial: 320;
    };
};
/**
 * Persisted heights for the left-panel sections that can be sized by the
 * separator at their end. Defaults are the former navigation nominal
 * heights (models 100, views 80 from the old `navigationHeight` maths);
 * floors are the former CSS minima (models 96px, views 80px). Maximums are
 * widened to the available panel height at render time (see
 * renderedSectionHeights); these caps only bound the saved preference.
 */
export declare const SECTION_HEIGHT_LIMITS: {
    readonly models: {
        readonly min: 96;
        readonly max: 1000;
        readonly initial: 100;
    };
    readonly views: {
        readonly min: 80;
        readonly max: 1000;
        readonly initial: 80;
    };
};
/** Sections whose height is persisted and sized by their end separator. */
export type SizedSidebarSection = keyof typeof SECTION_HEIGHT_LIMITS;
/** Hard floor for the canvas between the panel tracks (rendered widths only). */
export declare const CANVAS_MIN_WIDTH = 320;
export declare const AGENT_PANEL_LIMITS: {
    readonly min: 340;
    readonly max: 680;
    readonly initial: 420;
};
export interface WorkspaceLayoutState {
    version: 1;
    sidebarWidth: number;
    inspectorWidth: number;
    /**
     * Persisted heights (px) of the Models and Views sections. A section's
     * saved height only renders while a later section is open below it (its
     * end separator is then shown); as the last visible section it flexes
     * instead. The palette section never appears here: it is always last in
     * stack order, so when open it always flexes.
     */
    sectionHeights: {
        models: number;
        views: number;
    };
    inspectorCollapsed: boolean;
    sections: {
        models: boolean;
        views: boolean;
        palette: boolean;
        tools: boolean;
    };
}
export declare function defaultWorkspaceLayout(): WorkspaceLayoutState;
/**
 * The left panel has no whole-panel collapse of its own: it is collapsed
 * exactly when every rendered section is collapsed (no section open). The
 * very-left rail is a separate zone shown whenever at least one rendered
 * section is collapsed (see hasCollapsedSidebarSection).
 */
export declare function isSidebarCollapsed(sections: WorkspaceLayoutState["sections"]): boolean;
/** Whether the very-left 36px rail has any section name to list. */
export declare function hasCollapsedSidebarSection(sections: WorkspaceLayoutState["sections"]): boolean;
/** Rendered left-sidebar sections; `tools` is persisted but not rendered. */
export type SidebarSection = "models" | "views" | "palette";
/**
 * Toggle one rendered section independently: expanding or collapsing flips
 * only that section, so any number of sections may be open at once. The
 * unrendered `tools` flag is carried through untouched.
 */
export declare function toggleSectionState(sections: WorkspaceLayoutState["sections"], section: SidebarSection): WorkspaceLayoutState["sections"];
export declare function clampSize(value: number, min: number, max: number): number;
export declare function readWorkspaceLayout(value: string | null): WorkspaceLayoutState;
/** Preferred widths of the panels sharing the horizontal track budget. */
export interface JointPanelWidthsInput {
    readonly availableWidth: number;
    /** Preferred width of the opened sidebar content (the resizable part). */
    readonly sidebarWidth: number;
    /** True when no rendered sidebar section is open (content width 0). */
    readonly sidebarCollapsed: boolean;
    /**
     * True when at least one rendered section is collapsed, so the very-left
     * 36px rail is shown beside the content. Defaults to `sidebarCollapsed`
     * for legacy callers, where collapsed meant the whole 36px track.
     */
    readonly sidebarRail?: boolean;
    readonly inspectorWidth: number;
    readonly inspectorCollapsed: boolean;
    /** Preferred right-dock agent width; 0 keeps the agent out of the row budget. */
    readonly agentWidth: number;
    readonly agentMinimized: boolean;
}
export interface JointPanelWidths {
    /** Total left footprint: `sidebarRail + sidebarContent`. */
    readonly sidebar: number;
    /** Very-left rail width (36 when any section is collapsed, else 0). */
    readonly sidebarRail: number;
    /** Opened-content width; 0 when every section is collapsed. */
    readonly sidebarContent: number;
    readonly inspector: number;
    /** Rendered agent track width in the row; 0 when not docked right. */
    readonly agent: number;
    /**
     * One common rail at the right edge hosting the collapsed controls of every
     * right-aligned panel in the row (36px when any is collapsed/minimized).
     */
    readonly rightRail: number;
    readonly canvas: number;
    readonly splitters: number;
    /** Maximum opened-content width inside the same budget (rail excluded). */
    readonly sidebarMax: number;
    readonly inspectorMax: number;
    readonly agentMax: number;
}
/**
 * Fit sidebar, inspector, and a right-docked agent into one budget while
 * reserving CANVAS_MIN_WIDTH for the canvas. Excess over the budget is taken
 * proportionally from each panel's flexible amount (preferred minus minimum).
 * Saved preferences are never rewritten here; widening restores them.
 */
export declare function jointPanelWidths(input: JointPanelWidthsInput): JointPanelWidths;
/**
 * Whether a right-docked agent must fall back to bottom placement: the live
 * sidebar track, the inspector minimum (0px collapsed in the row), the agent
 * minimum (0px minimized in the row), the one common rail (36px when either
 * is collapsed/minimized), every visible splitter, and the canvas floor
 * together exceed the workspace width.
 */
export declare function rightDockOverflows(input: {
    readonly availableWidth: number;
    /**
     * Sidebar width to budget. The agent layout passes the rendered sidebar
     * track, which already includes the very-left rail when shown; callers
     * passing a content-only width set `sidebarRail` instead.
     */
    readonly sidebarWidth: number;
    readonly sidebarRail?: boolean;
    readonly sidebarCollapsed: boolean;
    readonly inspectorCollapsed: boolean;
    readonly agentMinimized: boolean;
}): boolean;
/** Fit both preferred widths while reserving a useful canvas. Do not rewrite preferences. */
export declare function workspaceWidths(state: WorkspaceLayoutState, availableWidth: number): {
    sidebar: number;
    inspector: number;
};
/** Rendered heights and separator maxima for the left-panel section stack. */
export interface RenderedSectionHeights {
    /** Rendered height per section; 0 for a collapsed (absent) section. */
    readonly heights: Readonly<Record<SidebarSection, number>>;
    /**
     * Maximum height each section's end separator may move it to: what
     * remains after every earlier section's rendered height, every later
     * section's minimum, and every separator from this section on fits.
     * For the last visible section (which has no separator) this is simply
     * its rendered flex height.
     */
    readonly maxes: Readonly<Record<SidebarSection, number>>;
}
/**
 * Fit the visible Models/Views/Objects stack into `availableHeight`.
 *
 * Every visible section except the last is rendered at its persisted
 * height (Models/Views only; the palette is last whenever it is open),
 * clamped so each later section keeps at least its minimum and the 6px
 * separators at the ends of the non-last sections fit. The last visible
 * section flexes into the remainder. Clamping is render-only: the saved
 * preferences are never rewritten here, so widening the panel restores
 * them. When the available height cannot cover every floor, each section
 * still renders at its minimum and the stack overflows its scroll area.
 */
export declare function renderedSectionHeights(input: {
    readonly availableHeight: number;
    readonly sections: WorkspaceLayoutState["sections"];
    readonly sectionHeights: WorkspaceLayoutState["sectionHeights"];
}): RenderedSectionHeights;
