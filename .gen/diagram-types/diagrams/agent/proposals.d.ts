import type { ModelSnapshot, PreparedChange, PreparedChangeDetails, PreparedChangeReadOptions, PreparedChangeReceipt, PreparedChangeResult } from "../contracts.js";
import { type AgentContext, type AgentProposal, type AgentProposalController, type AgentProposalStore, type AgentToolInput } from "./contracts.js";
import { type AgentOverlaySource } from "./proposal-overlay.js";
import type { AgentProposalOverlay } from "./proposal-overlay-contracts.js";
/** The source service owns preparation, validation, write guards, recovery and receipts. */
export interface AgentProposalSource extends AgentOverlaySource {
    getPreparedChange(modelId: string, changeSetId: string, options?: PreparedChangeReadOptions): Promise<PreparedChangeDetails>;
    applyPreparedChanges(modelId: string, input: {
        changeSetId: string;
        requestId: string;
    }): Promise<PreparedChangeResult>;
    getChangeReceipt(modelId: string, requestId: string): Promise<PreparedChangeReceipt | null>;
    getModel(modelId: string): Promise<ModelSnapshot>;
}
/** Only the host's authoritative dot-local connection may supply these observations. */
export interface AgentProposalObservation {
    input: AgentToolInput;
    result: unknown;
    sessionId?: string;
    runId?: string;
    invocationId?: string;
    context?: AgentContext;
}
export interface AgentProposalFailureObservation extends Omit<AgentProposalObservation, "result"> {
    error: unknown;
}
export interface AgentProposalDetail {
    proposal: AgentProposal;
    details?: PreparedChangeDetails;
    previewError?: {
        code: string;
        message: string;
    };
}
/** Summary rows may be budgeted differently. Bind review to the immutable intent. */
export declare function proposalReviewDigest(prepared: PreparedChange): string;
/**
 * Review is an explicit editor action over existing native prepared intents. This
 * coordinator does not intercept arbitrary runtime writes or change runtime policy.
 * A missing receipt after uncertain dispatch never authorizes a second dispatch.
 */
export declare class AgentProposalCoordinator implements AgentProposalController {
    private readonly source;
    private readonly store;
    private readonly work;
    private readonly applying;
    private closing;
    constructor(options: {
        source: AgentProposalSource;
        store: AgentProposalStore;
    });
    private assertOpen;
    private track;
    private required;
    private update;
    private assertReference;
    private receiptFor;
    private commitReceipt;
    private failure;
    list(options?: {
        sessionId?: string;
    }): AgentProposal[];
    private readPreview;
    detail(id: string, options?: {
        offset?: number;
        limit?: number;
        maxBytes?: number;
    }): Promise<AgentProposalDetail>;
    overlay(id: string): Promise<AgentProposalOverlay>;
    apply(id: string, input: {
        requestId: string;
        expectedVersion: number;
        reviewDigest: string;
    }): Promise<AgentProposal>;
    reject(id: string, input: {
        requestId: string;
        expectedVersion: number;
    }): AgentProposal;
    private reconcileInternal;
    reconcile(id: string): Promise<AgentProposal>;
    private register;
    private observedFailure;
    observeTool(observation: AgentProposalObservation): Promise<AgentProposal[]>;
    /** A lost transport result is not a source error result and never implies rollback. */
    observeFailure(observation: AgentProposalFailureObservation): Promise<AgentProposal[]>;
    /** Await before closing the agent journal; source commits have no cancellation/undo promise. */
    close(): Promise<void>;
}
