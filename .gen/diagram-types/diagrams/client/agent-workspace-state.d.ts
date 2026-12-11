import type { AgentAttachmentReference, AgentCaptureScope, AgentContext } from "../agent/contracts.js";
export declare const AGENT_DRAFT_LIMIT = 32000;
export declare const AGENT_DRAFT_COUNT = 20;
export declare const AGENT_DRAFT_TOTAL = 200000;
export declare const AGENT_DRAFT_AGE: number;
/** Thinking is opt-in; malformed or older browser preferences leave it hidden. */
export declare function readAgentThinkingPreference(raw: string | null): boolean;
/**
 * Workspace-scoped browser preferences for voice dictation. Defaults reproduce
 * the pre-settings behavior exactly: browser language, 3-second live chunks,
 * filler words kept. `chunkMs: null` is the explicit Off (whole-clip) choice.
 */
export interface AgentVoicePreferences {
    readonly language: string;
    readonly chunkMs: number | null;
    readonly stripFillers: boolean;
}
export declare const DEFAULT_AGENT_VOICE_PREFERENCES: AgentVoicePreferences;
/** BCP-47-ish tags the host accepts as a transcription language hint. */
export declare const AGENT_VOICE_LANGUAGE_PATTERN: RegExp;
/** Empty (after trimming) means Auto: use the browser language per slice. */
export declare function isValidAgentVoiceLanguage(value: string): boolean;
/**
 * Parse stored voice preferences defensively: every malformed field falls back
 * to its default independently, so one bad value never discards the others.
 */
export declare function readAgentVoicePreferences(raw: string | null): AgentVoicePreferences;
/** The optional canvas may initialize after session details arrive; its readiness must not block history rendering. */
export declare function canCaptureAgentViewport(probe?: () => boolean): boolean;
export interface AgentPendingSubmission {
    requestId: string;
    sessionRequestId: string;
    profileId: string;
    sessionId?: string;
    prompt: string;
    context: AgentContext;
    skills?: string[];
    skillSets?: string[];
    attachments?: Array<string | AgentAttachmentReference>;
}
export interface AgentPendingSessionPreparation {
    requestId: string;
    profileId: string;
    title: string;
    context: AgentContext;
}
export interface AgentPendingModelChange {
    kind: "discover" | "select" | "configure";
    requestId: string;
    sessionId: string;
    expectedVersion: number;
    modelId?: string;
    variantId?: string;
}
export interface AgentDraft {
    id: string;
    sessionId?: string;
    profileId: string;
    context: AgentContext;
    text: string;
    skillIds: string[];
    skillSetIds?: string[];
    attachmentIds?: string[];
    /** Explicit acknowledgements of immutable capture digests, never source write guards. */
    historicalAttachments?: Record<string, string>;
    captureMode?: "view" | "viewport";
    updatedAt: number;
    pending?: AgentPendingSubmission;
    /** Session creation for model discovery does not submit the prompt. */
    sessionPreparation?: AgentPendingSessionPreparation;
    /** Retain the exact operation across a lost acknowledgement or reload. */
    pendingModel?: AgentPendingModelChange;
}
/** Only explicit host admission limits establish that a 429 rejected new work. */
export declare function isAgentAdmissionRejection(status: number, code?: string): boolean;
export declare function hasPendingAgentDraft(draft: Partial<AgentDraft>): boolean;
export declare function validAgentCaptureScope(value: unknown): value is AgentCaptureScope;
export declare function validAgentAttachmentReference(value: unknown): value is string | AgentAttachmentReference;
export declare function agentDraftAttachmentReferences(draft: Pick<AgentDraft, "attachmentIds" | "historicalAttachments">): Array<string | AgentAttachmentReference>;
export declare function validAgentContext(value: unknown): value is AgentContext;
export declare function readAgentDrafts(raw: string | null, now?: number): AgentDraft[];
/** Pending admissions are retained before ordinary drafts, so reload cannot silently forget an uncertain request. */
export declare function boundAgentDrafts(drafts: AgentDraft[], now?: number): AgentDraft[];
export declare function sameAgentOrigin(a: AgentContext | undefined, b: AgentContext | undefined): boolean;
export declare function agentOriginLabel(context: AgentContext): string;
