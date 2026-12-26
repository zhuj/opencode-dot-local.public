import { type GEdge, type Point } from "@eclipse-glsp/client";
import { type EdgeCaption, type EdgeLabelAttachment, type EdgeLabelPosition } from "../edge-labels.js";
export interface EdgeMarkerPosition {
    transform: string;
}
export { type EdgeLabelPosition, placedRouteLabel, routeLabelPosition } from "../edge-labels.js";
export type EdgeLabelSide = "source" | "target" | "influence" | "caption";
export type EdgeHandleKey = "source" | "target" | `bend:${number}`;
export interface EdgeHandlePosition {
    key: EdgeHandleKey;
    attrs: Record<string, number>;
}
export interface EdgePositionGeometry {
    path: string;
    sourceMarker?: EdgeMarkerPosition;
    targetMarker?: EdgeMarkerPosition;
    labels: Partial<Record<EdgeLabelSide, EdgeLabelPosition>>;
    caption?: EdgeCaption;
    labelAttachment: EdgeLabelAttachment;
    handles: EdgeHandlePosition[];
    labelJoin: {
        cx: number;
        cy: number;
        r: number;
    };
}
/** Shared by complete SVG rendering, geometry updates and hit testing. Treat the result as read-only. */
export declare function edgePositionGeometry(edge: GEdge, points: readonly Point[], handles?: "selection" | "bend"): EdgePositionGeometry;
