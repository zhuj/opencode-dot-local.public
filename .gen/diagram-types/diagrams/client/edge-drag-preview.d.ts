import type { GEdge } from "@eclipse-glsp/client";
import type { EdgePositionGeometry } from "./edge-layout-geometry.js";
/** An inert copy of the complete edge, using the canvas's geometry and appearance. */
export declare class EdgeDragPreview {
    private readonly kind;
    readonly element: SVGGElement;
    private readonly route;
    private readonly markers;
    private readonly labels;
    private readonly handles;
    private handleLayer?;
    private captionGroup?;
    private captionBox?;
    private readonly captionStroke;
    private readonly fixedStroke;
    constructor(edge: GEdge, kind?: "edge" | "bend");
    update(geometry: EdgePositionGeometry, movingIndex?: number): void;
    private updateCaptionGroup;
    private updateHandles;
}
