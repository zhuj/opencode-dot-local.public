import type { ChangeSet, ModelDocument, ModelSnapshot, PreparedChange, PreparedChangeDetails, PreparedChangeReadOptions, PreviewResult, Profile } from "../contracts.js";
import type { AgentProposalOverlayCapture } from "./proposal-overlay-contracts.js";
export interface AgentOverlaySource {
    getPreparedChange(modelId: string, changeSetId: string, options?: PreparedChangeReadOptions): Promise<PreparedChangeDetails>;
    getModel(modelId: string): Promise<ModelSnapshot>;
    preview?(modelId: string, change: ChangeSet): Promise<PreviewResult>;
    getModelProfile?(document: ModelDocument): Profile;
}
/** Diff native projected results, including every occurrence of changed shared objects. */
export declare function buildProposalOverlay(prepared: PreparedChange, before: ModelSnapshot, after: ModelSnapshot, profile: Profile, preferredViewId?: string): AgentProposalOverlayCapture;
/** Native preview is read-only; exact checksum equality rejects changed/query-dependent results. */
export declare function capturePreparedOverlay(source: AgentOverlaySource, prepared: PreparedChange, preferredViewId?: string): Promise<AgentProposalOverlayCapture>;
