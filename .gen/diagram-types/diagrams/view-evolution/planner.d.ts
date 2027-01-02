import { type ModelDocument, type ModelSnapshot, type Operation, type Profile, type ViewSourceObservation } from "../contracts.js";
import { type ViewQueryRunner } from "../view-source-evaluation.js";
import type { PlannedViewReconciliation, ViewReconciliationRequest } from "./contracts.js";
/** Query evaluation and geometric planning operate on one captured immutable observation. */
export declare function planOneView(observation: ViewSourceObservation, profile: Profile, viewId: string, request: ViewReconciliationRequest, runner: ViewQueryRunner, context: {
    now: number;
}, signal?: AbortSignal): Promise<PlannedViewReconciliation>;
export declare function plannedDocument(snapshot: ModelSnapshot, profile: Profile, operations: Operation[]): ModelDocument;
