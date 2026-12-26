import type { Bounds, GGraph } from "@eclipse-glsp/client";
type Viewport = Pick<GGraph, "zoom" | "scroll" | "canvasBounds">;
/** Generous screen overscan also covers non-scaling hit strokes and feedback. */
export declare function intersectsViewport(bounds: Bounds | undefined, viewport: Viewport, x?: number, y?: number): boolean;
/** Read once after the complete render: includes external captions, tabs, markers and curves. */
export declare function renderedBounds(element: Element): Bounds | undefined;
/**
 * SVG display:none still lays out descendants in Chromium. Keep the complete
 * VDOM/DOM subtree but detach it behind a comment while wholly offscreen.
 * Restore before every ordinary VDOM patch, bounds/export request or release.
 */
export declare class ViewportCullEntry {
    readonly element: Element;
    private placeholder?;
    constructor(element: Element);
    contains(element: Element): boolean;
    show(visible: boolean): void;
}
/** No model/view references are retained by these document-lifetime listeners. */
export declare function sceneFontEpoch(): number | undefined;
export {};
