import { type Args, ChangeRoutingPointsOperation, GEdge, type IActionDispatcher, type Operation, type Viewport } from "@eclipse-glsp/client";
import type { EdgeRouting, EdgeType, ModelSnapshot, Point, Profile } from "../contracts.js";
import { type DisplayedVersion } from "./bend-gesture.js";
import { type AutoConnectionRequest } from "./connection-gesture.js";
import { type WorkspaceEdgeRouter } from "./edge-router.js";
import { type GridSettings } from "./grid.js";
import { WorkspaceNode } from "./profile-views.js";
export type CanvasGestureState = "idle" | "auto-source" | "edge-draft" | "auto-choice" | "reconnect" | "marquee" | "pan" | "move" | "bend" | "resize" | "label";
export interface CanvasContextTarget {
    id?: string;
    position: Point;
    bend?: boolean;
}
export interface ConnectedNodeRequest {
    sourceId: string;
    edgeType: string;
    position: Point;
    routingPoints: Point[];
    routingAnchor?: Point;
    waypoints?: Point[];
    version: DisplayedVersion;
    cloneSourceType: boolean;
    args?: Args;
}
export interface GestureOptions {
    mount: HTMLElement;
    modelId: string;
    viewId: string;
    profile: Profile;
    getSnapshot?(): ModelSnapshot | undefined;
    router: WorkspaceEdgeRouter;
    dispatch: IActionDispatcher["dispatch"];
    /** Resolves after the local geometry is rendered, independently of persistence. */
    dispatchGeometry(operation: Operation): Promise<void>;
    model(): readonly (WorkspaceNode | GEdge)[];
    get(id: string): unknown;
    selected(): string[];
    version(): DisplayedVersion | undefined;
    viewType(): string | undefined;
    viewport(): (Viewport & {
        id: string;
    }) | undefined;
    paletteActive(): boolean;
    readOnly(): boolean;
    contextMenu?(event: MouseEvent, target: CanvasContextTarget): void;
    openReference?(key: string): void;
    connectionType?(): string | undefined;
    connectionProperties?(type: EdgeType): Promise<Args | undefined>;
    createConnectedNode?(request: ConnectedNodeRequest): Promise<boolean>;
    autoConnection?(request: AutoConnectionRequest): Promise<boolean>;
    grid?(): GridSettings;
    orthogonal?(): boolean;
    connectionShape?(): EdgeRouting;
    gestureChanged?(state: CanvasGestureState): void;
    report(message: string, severity?: string): void;
}
export declare function canvasPosition(mount: HTMLElement, event: Pick<MouseEvent, "clientX" | "clientY">): Point | undefined;
export declare function bendDragOperation(edge: GEdge, points: Point[], version: DisplayedVersion): ChangeRoutingPointsOperation;
export declare function installCanvasGestures(options: GestureOptions): {
    gestureState: () => CanvasGestureState;
    cancelGesture: () => boolean;
    startAutoConnect: () => boolean;
    startEdgeConnect: (type: EdgeType, args?: Args) => boolean;
    refreshGrid: () => void;
    selectionChanged(ids: string[]): void;
    rendered(version: DisplayedVersion): void;
    deleteSelectedBend(): boolean;
    dispose(): void;
};
