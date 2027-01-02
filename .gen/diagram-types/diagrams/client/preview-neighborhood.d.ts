import type { EdgeOccurrence, NodeOccurrence, ObjectUsage, ViewProjection } from "../contracts.js";
export type PreviewFocus = Pick<ObjectUsage, "kind" | "objectId">;
/** Compare the whole neighborhood, not the capped thumbnails or counts of repeated occurrences. */
export declare function infoUsage(usage: ObjectUsage, current: ViewProjection): ObjectUsage;
export declare function previewNeighborhood(view: ViewProjection, focus: PreviewFocus, visibleEdges?: EdgeOccurrence[]): {
    nodes: NodeOccurrence[];
    edges: EdgeOccurrence[];
    nodeCount: number;
    edgeCount: number;
};
export declare function wholeViewPreview(view: ViewProjection, limits?: {
    nodeLimit?: number;
    edgeLimit?: number;
}, edges?: EdgeOccurrence[]): {
    nodes: NodeOccurrence[];
    edges: EdgeOccurrence[];
    nodeCount: number;
    edgeCount: number;
};
