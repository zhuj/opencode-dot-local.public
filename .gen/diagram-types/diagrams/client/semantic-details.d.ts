export type DiagramLabelMode = "auto" | "all";
export declare const DIAGRAM_LABEL_MODE_KEY = "object-mcp:diagram-labels";
type LabelStorage = Pick<Storage, "getItem" | "setItem">;
export declare function readDiagramLabelMode(storage?: LabelStorage | undefined): DiagramLabelMode;
export declare function diagramLabelMode(): DiagramLabelMode;
/** A browser preference, independent of the shared model and its revision. */
export declare function setDiagramLabelMode(mode: DiagramLabelMode, storage?: LabelStorage | undefined): void;
/** Hysteresis prevents tiny wheel/fit changes from repeatedly toggling labels. */
export declare function simplifyDiagramLabels(zoom: number, simplified: boolean, mode: DiagramLabelMode): boolean;
/**
 * Keep unreadable text out of SVG layout without recreating it when zooming in.
 * The parent may itself be retained by viewport culling, so a live placeholder
 * in that parent (not global isConnected) establishes ownership. Always restore
 * before the complete renderer patches the original VDOM child sequence.
 */
export declare class RetainedSvgLabel {
    readonly element: Element;
    private placeholder?;
    constructor(element: Element);
    contains(element: Element): boolean;
    show(visible: boolean): void;
}
export {};
