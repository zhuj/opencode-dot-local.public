import { type GNode } from "@eclipse-glsp/client";
export interface CircleGeometry {
    cx: number;
    cy: number;
    r: number;
}
export interface ResizeControlGeometry extends CircleGeometry {
    kind: string;
}
export declare function connectionCandidateGeometry(width: number, height: number, zoom: number): CircleGeometry;
/** The SVG renderer and viewport shortcut must keep controls the same screen size. */
export declare function resizeControlGeometry(node: GNode, zoom: number): ResizeControlGeometry[];
