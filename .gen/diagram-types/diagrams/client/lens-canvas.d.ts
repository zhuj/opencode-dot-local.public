import "./lens.css";
import type { ModelSnapshot, Profile } from "../contracts.js";
import type { SourceObject } from "../dot-local/storage-contracts.js";
import type { CanvasCallbacks, DiagramCanvas } from "./canvas.js";
export declare const isLensView: (profile: Profile, id: string | undefined) => boolean;
export interface LensCanvasContext {
    snapshot: ModelSnapshot;
    openGraph(id?: string): void;
    edit(id: string): void;
    createNode(type?: string): void;
    createRelationship(type?: string): void;
    report(error: unknown): void;
    readSource?(entityId: string): Promise<SourceObject | undefined>;
}
export interface LensCanvas extends DiagramCanvas {
    readonly lens: true;
    createNode(type?: string): void;
    createRelationship(type: string): void;
    editSelected(): void;
    finishEditing(): Promise<boolean>;
}
export declare const isLensCanvas: (canvas: DiagramCanvas | undefined) => canvas is LensCanvas;
/** Shared canonical selection and owner editing across tables, matrices and lane projections. */
export declare function createLensCanvas(baseDiv: string, modelId: string, viewId: string, initialProfile: Profile, callbacks: CanvasCallbacks, context: LensCanvasContext): LensCanvas;
