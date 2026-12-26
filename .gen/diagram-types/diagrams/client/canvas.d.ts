import "./routing.css";
import "./sync-state.css";
import "./slot-presentation.css";
import "./embedded-memory.css";
import { type Args, EnableDefaultToolsAction, type IActionDispatcher, Operation, type Point, TriggerEdgeCreationAction, TriggerNodeCreationAction } from "@eclipse-glsp/client";
import type { Operation as DomainOperation, EdgeRouting, EdgeType, ModelSnapshot, Profile, SlotDisplay } from "../contracts.js";
import { type DisplayedVersion } from "./bend-gesture.js";
import { type CanvasContextTarget, type CanvasGestureState, type ConnectedNodeRequest } from "./canvas-gesture.js";
import { type AutoConnectionRequest } from "./connection-gesture.js";
import { type CreationCounts, type CreationPreviewHandle } from "./creation-preview.js";
import { type EmbeddedContentReader, type MemoryMarkdownReader } from "./embedded-memory.js";
import { type GridSettings } from "./grid.js";
import type { OptimisticWorkingState } from "./optimistic-edits.js";
import type { RenderedSvgScope } from "./rendered-svg-export.js";
import { type RouteSegment } from "./routing.js";
export interface CanvasCallbacks {
    selection(ids: string[]): void;
    rendered(revision: number, checksum: string, projectionGeneration?: number, projectionEpoch?: string): void;
    message(text: string, severity: string): void;
    zoom(value: number): void;
    disconnected(): void;
    toolReset(): void;
    contextMenu?(event: MouseEvent, target: CanvasContextTarget): void;
    openReference?(key: string): void;
    readMarkdownBody?: MemoryMarkdownReader;
    readEmbeddedContent?: EmbeddedContentReader;
    connectionType?(): string | undefined;
    connectionProperties?(type: EdgeType): Promise<Args | undefined>;
    createConnectedNode?(request: ConnectedNodeRequest): Promise<boolean>;
    autoConnection?(request: AutoConnectionRequest): Promise<boolean>;
    grid?(): GridSettings;
    orthogonal?(): boolean;
    connectionShape?(): EdgeRouting;
    gestureChanged?(state: CanvasGestureState): void;
    operationStarted?(requestId: string, version: DisplayedVersion): void;
    operationApplied?(requestId: string, beforeChecksum: string, snapshot: ModelSnapshot): void;
    operationRejected?(requestId: string): void;
    geometryPending?(count: number): void;
    geometryEdited?(operation: Operation): void;
    geometryRejected?(): void;
    creationChanged?(counts: CreationCounts): void;
    deletionChanged?(counts: CreationCounts): void;
    getSnapshot?(): ModelSnapshot | undefined;
    submit?(operations: DomainOperation[], base: ModelSnapshot): Promise<ModelSnapshot | undefined>;
    remoteChanged?(checksum: string): void;
    beforeMutation?(): Promise<boolean>;
    refreshRequested?(): Promise<void>;
    toggleSlots?(occurrenceId: string, display: SlotDisplay): void;
}
export { AUTO_CONNECTION_TYPE } from "./connection-gesture.js";
export { snapPoint } from "./grid.js";
export type { AutoConnectionRequest, CanvasContextTarget, CanvasGestureState, ConnectedNodeRequest, DisplayedVersion, GridSettings, };
export interface LayoutPosition {
    occurrenceId: string;
    x: number;
    y: number;
}
export interface DiagramCanvas {
    update?(snapshot: ModelSnapshot, profile: Profile): void;
    setPendingEdits?(state: Pick<OptimisticWorkingState, "generation" | "marks" | "pending">): void;
    load(): Promise<void>;
    dispatch: IActionDispatcher["dispatch"];
    select(ids: string[], options?: {
        center?: boolean;
        animate?: boolean;
        highlightIds?: string[];
    }): Promise<void>;
    /** Includes visible nested group members in a rigid move without changing the selection. */
    movementSelection?(ids: readonly string[]): string[];
    setHighlights(ids: string[]): void;
    setVisibility(ids: readonly string[] | undefined): Promise<void>;
    zoom(multiplier: number): void;
    fit(animate?: boolean): void;
    center(): Point | undefined;
    position(event: Pick<MouseEvent, "clientX" | "clientY">): Point | undefined;
    /** Camera in saved occurrence coordinates; derived table/timeline renderers omit this. */
    viewport?(): {
        bounds: {
            x: number;
            y: number;
            width: number;
            height: number;
        };
        zoom: number;
    } | undefined;
    previewLink(sourceEndpointId: string, targetEndpointId: string, checksum: string): RouteSegment[];
    gestureState(): CanvasGestureState;
    cancelGesture(): boolean;
    startAutoConnect(): boolean;
    refreshGrid(): void;
    refreshDetails(): Promise<void>;
    refreshPresentation?(): Promise<void>;
    deleteSelectedBend(): boolean;
    previewLayout(positions: readonly LayoutPosition[]): Promise<void>;
    bufferLayout(positions: readonly LayoutPosition[]): Promise<void>;
    clearLayoutPreview(): Promise<void>;
    flushGeometry(): Promise<boolean>;
    /** A detached, styled copy of the logical graph, independent of viewport culling. */
    captureSvg?(scope: RenderedSvgScope): Promise<SVGSVGElement>;
    geometryVersion(version: DisplayedVersion): DisplayedVersion;
    beginCreation?(operations: readonly DomainOperation[], base: ModelSnapshot): CreationPreviewHandle | undefined;
    observeCreations?(snapshot: ModelSnapshot): void;
    beginDeletion?(operations: readonly DomainOperation[], base: ModelSnapshot): CreationPreviewHandle | undefined;
    observeDeletions?(snapshot: ModelSnapshot): void;
    dispose(): Promise<void>;
}
export declare function createCanvas(baseDiv: string, modelId: string, viewId: string, profile: Profile, callbacks: CanvasCallbacks): DiagramCanvas;
export declare const canvasActions: {
    select: () => EnableDefaultToolsAction;
    node: (type: string, args?: Args) => TriggerNodeCreationAction;
    edge: (type: string, args?: Args) => TriggerEdgeCreationAction;
};
