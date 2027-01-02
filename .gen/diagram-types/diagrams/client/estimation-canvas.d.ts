import "./estimation.css";
import type { ModelSnapshot, Operation, Profile } from "../contracts.js";
import type { CanvasCallbacks, DiagramCanvas } from "./canvas.js";
import type { IdleWorkScope } from "./idle-work.js";
interface EstimationCanvasContext {
    snapshot: ModelSnapshot;
    /** Resolves when the edit is accepted locally; synchronization continues in the shared queue. */
    submit(operations: Operation[], base: ModelSnapshot): Promise<ModelSnapshot | undefined>;
    openGraph(entityId?: string): void;
    report(error: unknown): void;
    idle: IdleWorkScope;
    refresh(): Promise<ModelSnapshot | undefined>;
}
export interface EstimationCanvas extends DiagramCanvas {
    readonly estimation: true;
    update(snapshot: ModelSnapshot, profile: Profile): void;
    createNode(typeId?: string): void;
    createRelationship(typeId: string): void;
    editSelected(): void;
    /** Navigation may finish a draft; persistence itself must not call this recursively. */
    finishEditing(): Promise<boolean>;
}
export declare function isEstimationCanvas(canvas: DiagramCanvas | undefined): canvas is EstimationCanvas;
/** Presentation of the existing model, using the same guarded changes and undo history as the graph. */
export declare function createEstimationCanvas(baseDiv: string, modelId: string, viewId: string, initialProfile: Profile, callbacks: CanvasCallbacks, context: EstimationCanvasContext): EstimationCanvas;
export {};
