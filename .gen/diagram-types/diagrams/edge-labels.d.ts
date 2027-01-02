import { type RouteSegment } from "./client/routing.js";
import type { Bounds, EdgeLabelAppearance, EdgeLabelPlacement, EdgeRouting, Point, ViewLayoutSettings } from "./contracts.js";
export interface EdgeLabelPosition {
    x: number;
    y: number;
    lines: string[];
}
export declare function routeLabelPosition(label: unknown, segment: RouteSegment | undefined, t: number, caption?: boolean): EdgeLabelPosition | undefined;
/** Placement refers to persisted segments, independent of rounded subdivisions. */
export declare function placedRouteLabel(label: unknown, points: readonly Point[], placement: EdgeLabelPlacement): EdgeLabelPosition | undefined;
export interface CaptionRouteOptions {
    routing: EdgeRouting;
    placement?: EdgeLabelPlacement | null | undefined;
    appearance?: EdgeLabelAppearance | undefined;
}
export interface EdgeLabelAttachment {
    /** World-space envelope for layout, viewport bounds and hit targets. */
    readonly bounds: Bounds;
    readonly orientation?: {
        /** Painted rectangle in coordinates centered on the SVG rotation pivot. */
        readonly localRect: Bounds;
        readonly pivot: Point;
        readonly angle: number;
    };
}
export interface EdgeCaption extends EdgeLabelPosition, EdgeLabelAttachment {
    center: Point;
    angle: number;
    transform?: string;
    box?: Bounds;
}
export declare function captionPositionFromArgs(args: {
    [key: string]: unknown;
}): EdgeLabelPlacement | undefined;
export declare const captionPositionNames: {
    auto: string;
    "auto-horizontal": string;
    "auto-follow": string;
    "auto-follow-background": string;
};
export declare function captionPreset(value: string | undefined): {
    readonly alignment: "horizontal";
    readonly background: "none";
} | {
    readonly alignment: "tangent";
    readonly background: "none";
} | {
    readonly alignment: "tangent";
    readonly background: "box";
} | undefined;
export declare function isCaptionPosition(value: unknown): value is keyof typeof captionPositionNames;
/** Resolve for drawing only. An occurrence must never store its inherited values. */
export declare function effectiveLabelAppearance(appearance?: EdgeLabelAppearance, layout?: ViewLayoutSettings): EdgeLabelAppearance;
export declare function captionAppearanceFromArgs(args: {
    [key: string]: unknown;
}): EdgeLabelAppearance;
export declare function captionBoxAttributes(box: Bounds, color: string): {
    x: number;
    y: number;
    width: number;
    height: number;
    fill: string;
    stroke: string;
    "stroke-width": number;
    "data-edge-caption-box": string;
};
/** Only the authored run may provide the visible tangent at a legacy chord anchor. */
export declare function captionAnchorNearRun(segments: readonly RouteSegment[], index: number, anchor: Point): {
    point: Point;
    tangent: Point;
} | undefined;
export declare function presentEdgeCaption(position: EdgeLabelPosition, appearance?: EdgeLabelAppearance, tangent?: Point): EdgeCaption;
export declare function pointAtCaptionOffset({ point, tangent }: {
    point: Point;
    tangent: Point;
}, offset: number): Point;
/** An explicit Smooth curve placement is centered on its normal; legacy placement keeps its baseline. */
export declare function routeCaption(label: unknown, points: readonly Point[], { routing, placement, appearance }: CaptionRouteOptions, segments?: RouteSegment[]): EdgeCaption | undefined;
