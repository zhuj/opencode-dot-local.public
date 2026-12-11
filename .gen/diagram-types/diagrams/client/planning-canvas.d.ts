import "./planning.css";
import type { GatePolicy } from "../../subsystems/progress/planning/contracts.ts";
import { type PlanningNodeKind } from "../../subsystems/progress/planning/vocabulary.ts";
import type { ModelSnapshot, Operation, Profile } from "../contracts.js";
import { type PlanningRelationsWrite } from "../planning-operations.js";
import type { CanvasCallbacks, DiagramCanvas } from "./canvas.js";
import type { IdleWorkScope } from "./idle-work.js";
export interface PlanningCanvasNodeCreateInput {
    kind: PlanningNodeKind;
    requestId: string;
    slug: string;
    title: string;
    owner?: string;
    description?: string;
    horizonStart?: string;
    horizonFinish?: string;
    statusDate?: string;
    date?: string;
    evidence?: string;
    policy?: GatePolicy;
    quorum?: number;
    parentId?: string;
}
export interface PlanningCanvasContext {
    snapshot: ModelSnapshot;
    /** Resolves after local acceptance; the shared queue owns backend synchronization. */
    submit(operations: Operation[], base: ModelSnapshot): Promise<ModelSnapshot | undefined>;
    /** Native filesystem storages create planning records as progress sources. */
    nativePlanningCreation?: boolean;
    createPlanningNode?(input: PlanningCanvasNodeCreateInput): Promise<void>;
    /**
     * Native relations write (dependencies/readinessInputs) on a dot-local
     * source. Absent in source-free models, where precedes/requires editing is
     * unavailable rather than falling back to diagram edges.
     */
    updatePlanningRelations?(write: PlanningRelationsWrite): Promise<void>;
    editNative?(entityId: string): void;
    /** Called after explicit confirmation; source-owned tasks retain their source lifecycle guards. */
    deleteEverywhere?(entityIds: string[], relationshipIds: string[], base: ModelSnapshot): Promise<ModelSnapshot | undefined>;
    editTask(entityId: string): void;
    createTask(parentId?: string): void;
    openGraph(entityId?: string): void;
    report(error: unknown): void;
    idle: IdleWorkScope;
}
export interface PlanningCanvas extends DiagramCanvas {
    readonly planning: true;
    update(snapshot: ModelSnapshot, profile: Profile): void;
    createNode(typeId?: string): void;
    createRelationship(typeId: string): void;
    editSelected(): void;
    finishEditing(): Promise<boolean>;
}
export declare function isPlanningCanvas(canvas: DiagramCanvas | undefined): canvas is PlanningCanvas;
/** Calendar presentation over existing graph objects and native task sources. */
export declare function createPlanningCanvas(baseDiv: string, modelId: string, viewId: string, initialProfile: Profile, callbacks: CanvasCallbacks, context: PlanningCanvasContext): PlanningCanvas;
