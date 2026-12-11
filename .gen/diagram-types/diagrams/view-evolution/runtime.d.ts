import { type ChangeSet, type ModelDocument, type ModelRepository, type ModelSnapshot, type PreparedChangePreview, type PreparedChangeResult, type PreviewResult, type Profile, type ViewSourceObservation } from "../contracts.js";
import type { ViewQueryRunner } from "../view-source-evaluation.js";
import type { ViewEvolutionStatus, ViewReconciliationActivity, ViewReconciliationApplied, ViewReconciliationApplyRequest, ViewReconciliationPlan, ViewReconciliationReceipt, ViewReconciliationRequest } from "./contracts.js";
interface Hooks {
    repository: ModelRepository;
    runner: ViewQueryRunner;
    observe(id: string): Promise<ViewSourceObservation>;
    profile(document: ModelDocument): Profile;
    apply(id: string, change: ChangeSet, reviewProfileDigest: string): Promise<ModelSnapshot>;
    preview(id: string, change: ChangeSet): Promise<PreviewResult>;
    prepare(id: string, change: ChangeSet, reviewProfileDigest: string): Promise<PreparedChangePreview>;
    applyPrepared(id: string, request: {
        changeSetId: string;
        requestId: string;
    }): Promise<PreparedChangeResult>;
}
/** One shared execution path for HTTP/MCP review, opt-in updates, idempotency, and exact reversal. */
export declare class ViewEvolutionRuntime {
    private readonly hooks;
    private readonly journal;
    private readonly plans;
    private readonly receipts;
    private readonly flights;
    private readonly checks;
    private readonly observed;
    private readonly timers;
    private readonly editors;
    private readonly automatic;
    private readonly automaticControllers;
    private readonly automaticApplying;
    private readonly background;
    private readonly retries;
    private readonly lifetime;
    constructor(hooks: Hooks);
    private token;
    plan(modelId: string, input: ViewReconciliationRequest, options?: {
        signal?: AbortSignal;
    }): Promise<ViewReconciliationPlan>;
    private rememberPlan;
    apply(modelId: string, input: ViewReconciliationApplyRequest, automatic?: boolean): Promise<ViewReconciliationApplied>;
    private applyOnce;
    private commitIntent;
    private createReceipt;
    private complete;
    private recover;
    private assertGuards;
    getReceipt(modelId: string, requestId: string): Promise<ViewReconciliationReceipt | null>;
    history(modelId: string, limit?: number): Promise<ViewReconciliationActivity[]>;
    revert(modelId: string, input: {
        receiptId: string;
        requestId: string;
    }): Promise<ViewReconciliationApplied>;
    status(modelId: string, viewIds?: readonly string[]): Promise<ViewEvolutionStatus[]>;
    private automaticSignature;
    observe(snapshot: ModelSnapshot): void;
    noteEditorActivity(modelId: string, clientId: string, active: boolean): void;
    private schedule;
    private refreshAutomatic;
    close(): Promise<void>;
}
export {};
