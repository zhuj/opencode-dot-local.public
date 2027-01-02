import type { Bounds, DiagramDisplayOptions, DiagramView, EdgeRouting, ModelDocument, NodeOccurrence, Point, Profile } from "./contracts.js";
import { type CaptionRouteOptions, type EdgeLabelAttachment } from "./edge-labels.js";
/** A relation card only follows an edge when that exact appearance opts in. */
export declare function edgeLabelBindings(document: ModelDocument, view: DiagramView): Map<string, string>;
/** The axis-aligned envelope can be used for extents, not for a rotated attachment. */
export declare function edgeLabelBounds(label: unknown, points: readonly Point[], routes: EdgeRouting | CaptionRouteOptions, placement?: CaptionRouteOptions["placement"]): Bounds;
export declare function edgeLabelAttachment(label: unknown, points: readonly Point[], options: CaptionRouteOptions): EdgeLabelAttachment;
export declare function edgeLabelAttachmentPoint({ bounds, orientation }: EdgeLabelAttachment, toward: Point): Point;
export declare function translateEdgeLabelAttachment({ bounds, orientation }: EdgeLabelAttachment, { x, y }: Point): EdgeLabelAttachment;
export interface EdgeLabelGeometry {
    /** Derived bounds only. The saved layout and semantic entities are untouched. */
    nodes: Record<string, NodeOccurrence>;
    routes: Map<string, Point[]>;
    anchors: Map<string, Bounds>;
    bindings: Map<string, string>;
    captions: Map<string, string>;
}
/** Shared geometry for projection, layout repair, and standalone SVG output. */
export declare function resolveEdgeLabelGeometry(document: ModelDocument, profile: Profile, view: DiagramView, display?: DiagramDisplayOptions): EdgeLabelGeometry;
