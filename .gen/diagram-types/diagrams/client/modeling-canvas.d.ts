import "./modeling.css";
import type { ModelSnapshot, Operation, Profile } from "../contracts.js";
import type { CanvasCallbacks, DiagramCanvas } from "./canvas.js";
import type { IdleWorkScope } from "./idle-work.js";
export interface ModelingCanvasContext {
    snapshot: ModelSnapshot;
    submit(operations: Operation[], base: ModelSnapshot): Promise<ModelSnapshot | undefined>;
    deleteEverywhere?(entityIds: string[], relationshipIds: string[], base: ModelSnapshot): Promise<ModelSnapshot | undefined>;
    openGraph(entityId?: string): void;
    report(error: unknown): void;
    idle?: IdleWorkScope;
}
export interface ModelingCanvas extends DiagramCanvas {
    readonly modeling: true;
    update(snapshot: ModelSnapshot, profile: Profile): void;
    createNode(typeId?: string): void;
    createRelationship(typeId?: string): void;
    editSelected(): void;
    finishEditing(): Promise<boolean>;
}
export declare function isModelingCanvas(canvas: DiagramCanvas | undefined): canvas is ModelingCanvas;
/** A source editor over the same graph identities. Layout is computed and never writes semantic order. */
export declare function createModelingCanvas(baseDiv: string, modelId: string, viewId: string, initialProfile: Profile, callbacks: CanvasCallbacks, context: ModelingCanvasContext): ModelingCanvas;
