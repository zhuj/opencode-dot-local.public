import type { EdgeMarker, EdgeType, Point, Properties, Relationship } from "./contracts.js";
export declare const EDGE_STROKE_WIDTH = 1.75;
export declare const MARKER_STROKE_WIDTH = 1.55;
export declare function edgeAppearance(type: EdgeType, properties?: Properties): {
    sourceMarker: EdgeMarker;
    targetMarker: EdgeMarker;
    lineStyle: "dashed" | "dotted" | "solid";
    color: string;
    directedAssociation: boolean;
};
export declare function relationshipStyle(type: EdgeType, relationship: Relationship): {
    sourceMarker: EdgeMarker;
    targetMarker: EdgeMarker;
    lineStyle: "dashed" | "dotted" | "solid";
};
export declare function edgeDash(lineStyle: unknown): string | undefined;
export declare function markerShape(marker: EdgeMarker, color: string, tip: Point, direction: Point, halfArrow?: boolean): {
    transform: string;
    tag: "circle";
    attributes: {
        cx: number;
        cy: number;
        r: number;
        fill: string;
        d?: undefined;
    };
} | {
    transform: string;
    tag: "path";
    attributes: {
        cx?: undefined;
        cy?: undefined;
        r?: undefined;
        d: string;
        fill: string;
    };
} | undefined;
