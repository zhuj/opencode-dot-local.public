import type { EdgeLabelPlacement, EdgeRouting, Point } from "../contracts.js";
import { type CaptionRouteOptions } from "../edge-labels.js";
export declare function captionDragMode({ altKey, ctrlKey, metaKey }: Pick<MouseEvent, "altKey" | "ctrlKey" | "metaKey">, isMac: boolean): "connect" | "slide" | "free";
type RunPosition = Pick<EdgeLabelPlacement, "segment" | "ratio">;
export interface CaptionSlide {
    readonly points: readonly Point[];
    readonly routing: EdgeRouting;
    readonly anchor: Point;
    readonly offset: number;
    previous: RunPosition;
}
/** The pointer may start on any letter or padding; project the translated caption anchor instead. */
export declare function beginCaptionSlide(points: readonly Point[], { routing, placement }: CaptionRouteOptions, origin: Point): CaptionSlide | undefined;
export declare function slideCaption(slide: CaptionSlide, delta: Point, tieDistance?: number): EdgeLabelPlacement | undefined;
/** Smooth captions store a visual center in curve coordinates; other routes keep their chord placement. */
export declare function draggedLabelPlacement(points: readonly Point[], target: Point, routing?: EdgeRouting): EdgeLabelPlacement | undefined;
export {};
