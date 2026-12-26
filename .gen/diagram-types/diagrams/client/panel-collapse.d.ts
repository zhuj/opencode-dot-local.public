/**
 * Shared collapse/expand chrome for a collapsible panel.
 *
 * The inspector, the agent panel, and each left-sidebar section render the
 * same affordance: a chevron header toggle at the very left of the panel
 * header (before the title) and, while collapsed in a rail, a clickable
 * rail toggle made of the same chevron plus the panel's vertical text
 * label. This class owns only that button chrome and its aria sync; layout
 * state, persistence, sizing, and rail relocation stay with the panel
 * owners.
 */
/** Which of the two toggles a click came from. */
export type PanelToggleSource = "header" | "rail";
export interface PanelCollapseControlOptions {
    /** Display name shown in the rail, e.g. "Inspector" or "Agent". */
    readonly label: string;
    /** Id of the controlled body element (`aria-controls`). */
    readonly controlsId: string;
    /** Invoked exactly once per click on either toggle, with its source. */
    readonly onToggle: (source: PanelToggleSource) => void;
    /**
     * `data-right-rail-toggle` key for the rail toggle. Defaults to the
     * lowercased label; sections pass their stable section key so a dynamic
     * display label does not change the rail identity.
     */
    readonly railKey?: string;
    /** Adopt an existing header toggle element instead of creating one. */
    readonly headerToggle?: HTMLButtonElement;
    /** Adopt an existing rail toggle element instead of creating one. */
    readonly railToggle?: HTMLButtonElement;
}
export declare class PanelCollapseControl {
    #private;
    readonly headerToggle: HTMLButtonElement;
    readonly railToggle: HTMLButtonElement;
    constructor(options: PanelCollapseControlOptions);
    /** Sync `aria-expanded`, label, and title on both toggles for a collapsed panel. */
    sync(collapsed: boolean): void;
    /**
     * Replace the display label (rail text and the name used by `sync`) for
     * panels whose title is dynamic, e.g. Models/Storages. The rail key set
     * at construction is intentionally left unchanged.
     */
    setLabel(label: string): void;
    /** Detach the click handlers owned by this control. */
    dispose(): void;
}
