import type { GEdge } from "@eclipse-glsp/client";
import type { Point } from "../contracts.js";
import type { SnapshotVersion } from "../snapshot-order.js";
import { type WorkspaceEdgeRouter } from "./edge-router.js";
import { type GridSettings } from "./grid.js";
export type DisplayedVersion = SnapshotVersion;
export declare const guardedArgs: ({ revision, checksum }: DisplayedVersion) => {
    expectedRevision: number;
    expectedChecksum: string;
};
export declare function edgeBends(edge: GEdge, router: WorkspaceEdgeRouter): Point[];
export interface BendDrag {
    points: Point[];
    point: Point;
    index: number;
    existing: boolean;
    segment?: {
        route: Point[];
        index: number;
        coordinate?: number;
    };
    orthogonalRoute?: Point[];
}
export declare function orthogonalPoints(points: readonly Point[]): Point[];
export declare function beginBendDrag(edge: GEdge, router: WorkspaceEdgeRouter, position: Point, bendIndex?: number, orthogonal?: boolean): BendDrag | undefined;
export declare function innerCoordinate(from: number, to: number, fraction: number, grid?: GridSettings): number;
export declare function moveBend(drag: BendDrag, dx: number, dy: number, grid?: GridSettings): Point[];
interface BendMoveFrame {
    readonly points: Point[];
    readonly movingIndex?: number;
}
/** The moving index refers to the bends after snapping and orthogonal cleanup. */
export declare function moveBendFrame(drag: BendDrag, delta: Point, grid?: GridSettings): BendMoveFrame;
export {};
