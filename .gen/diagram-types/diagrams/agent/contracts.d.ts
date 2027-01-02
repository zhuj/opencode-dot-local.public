/** Shared editor-agent contracts. This module contains no runtime imports. */
import type { PreparedChange, PreparedChangeReceipt, PreparedChangeResult } from "../contracts.js";
import type { AgentProposalOverlay, AgentProposalOverlayCapture } from "./proposal-overlay-contracts.js";
/** Browser-observed camera/filter provenance; graph content is always resolved by the host. */
export interface AgentCaptureScope {
    kind: "viewport";
    bounds: {
        x: number;
        y: number;
        width: number;
        height: number;
    };
    zoom: number;
    filter?: {
        nodeIds: string[];
        edgeIds: string[];
        label?: string;
    };
}
export type AgentViewportScope = AgentCaptureScope;
export interface AgentContext {
    modelId: string;
    viewId: string;
    viewName?: string;
    revision: number;
    checksum: string;
    nodeIds?: string[];
    edgeIds?: string[];
    capturedAt: string;
    freshness: "latest" | "exact";
    scope?: AgentCaptureScope;
}
export interface AgentProfile {
    id: string;
    label: string;
    kind: "opencode";
    command: string;
    args: string[];
    env?: Record<string, string>;
    requestTimeoutMs?: number;
    promptTimeoutMs?: number;
    cancelGraceMs?: number;
    adp?: {
        manifest: string;
        runtimeId?: string;
        launcherOnly: boolean;
    };
}
export type AgentMcpServerConfig = {
    id: string;
    label?: string;
    enabled?: boolean;
} & ({
    type: "stdio";
    command: string;
    args: string[];
    env?: Record<string, string>;
    cwd?: string;
} | {
    type: "http";
    url: string;
    headers?: Record<string, string>;
});
export interface AgentConfig {
    version: 1;
    enabled: boolean;
    profiles: AgentProfile[];
    scheduler: {
        maxActiveRuns: number;
        maxQueuedRuns: number;
        maxQueuedPerSession: number;
    };
    stateDirectory?: string;
    /** Agent session-token and bootstrap-code lifetime in milliseconds (default 10 minutes). */
    tokenLifetimeMs?: number;
    /** Optional voice-dictation providers for the agent composer (local command and/or service). */
    voiceToText?: AgentVoiceConfig;
    mcpServers: AgentMcpServerConfig[];
    defaultChangePolicy: "runtime" | "discuss" | "review_dot_local";
    skillSets?: AgentProjectSkillSet[];
}
export interface AgentVoiceConfig {
    /** Enables dictation and actions unless false; actions require provider opt-in and interpret capability. */
    enabled?: boolean;
    /** Keep non-speech sounds as {{{...}}} modifiers instead of dropping them (default false). */
    modifiers?: boolean;
    providers: VoiceProviderConfig[];
}
export type VoiceCapability = "transcribe" | "interpret";
export type VoiceProviderConfig = {
    label?: string;
    kind: "command";
    command: string;
    args?: string[];
    env?: Record<string, string>;
    language?: string;
    prompt?: string;
    capabilities?: VoiceCapability[];
    actions?: boolean;
    timeoutMs?: number;
    maxAudioBytes?: number;
} | {
    label?: string;
    kind: "http" | "omni-http";
    baseUrl: string;
    model: string;
    /** Env var holding the service key; omit for keyless loopback inference. */
    apiKeyEnv?: string;
    language?: string;
    prompt?: string;
    capabilities?: VoiceCapability[];
    actions?: boolean;
    timeoutMs?: number;
    maxAudioBytes?: number;
};
export interface AgentProjectSkillSet {
    id: string;
    label: string;
    description?: string;
    skills: Array<{
        id: string;
        digest: string;
        fingerprint?: string;
    }>;
}
export interface AgentProfileSummary {
    id: string;
    label: string;
    available: boolean;
    version?: string;
    error?: string;
    capabilities?: Record<string, unknown>;
    policy?: string;
    fingerprint?: string;
}
/** Choices reported by the ACP peer; IDs never come from a hard-coded model list. */
export interface AgentModelOption {
    id: string;
    name: string;
    description?: string;
    group?: string;
}
/** Model-dependent choices advertised by the ACP thought-level selector. */
export interface AgentModelVariantOptions {
    configId: string;
    name: string;
    /** Omitted for cached choices when the session’s runtime value is unknown. */
    currentVariantId?: string;
    variants: AgentModelOption[];
}
export interface AgentModelOptions {
    source: "config-option" | "legacy";
    configId?: string;
    currentModelId: string;
    models: AgentModelOption[];
    /** Applies to currentModelId only; replaced when the runtime changes its model. */
    variant?: AgentModelVariantOptions;
}
export interface AgentSession {
    id: string;
    profileId: string;
    profileFingerprint?: string;
    title: string;
    context: AgentContext;
    createdAt: string;
    updatedAt: string;
    version: number;
    archived: boolean;
    holdQueue: boolean;
    nativeSessionId?: string;
    /** undefined: not inspected; null: this peer does not advertise model choices. */
    modelOptions?: AgentModelOptions | null;
    /** User preference, reapplied and verified before every prompt. */
    modelSelection?: {
        modelId: string;
        variantId?: string;
    };
    /** Editor-linked parent, not a native session or authority source. */
    parentSessionId?: string;
    initialRunId?: string;
    summary?: boolean;
}
export type AgentRunState = "queued" | "starting" | "running" | "waiting_input" | "waiting_permission" | "retry_wait" | "stopping" | "completed" | "failed" | "cancelled" | "interrupted" | "outcome_unknown";
export declare const AGENT_ACTIVE_STATES: ReadonlySet<AgentRunState>;
export declare const AGENT_TERMINAL_STATES: ReadonlySet<AgentRunState>;
export interface AgentRun {
    id: string;
    sessionId: string;
    requestId: string;
    turn: number;
    prompt: string;
    submittedPrompt: string;
    retryOf?: string;
    /** Immutable model preference captured when this prompt was admitted. */
    modelId?: string;
    /** Immutable variant preference for modelId, reapplied before dispatch. */
    variantId?: string;
    skills?: string[];
    skillSets?: string[];
    /** Host-resolved references captured at admission; browser paths/digests are not trusted. */
    skillReferences?: Array<{
        id: string;
        digest: string;
        fingerprint?: string;
    }>;
    resolvedSkills?: Array<{
        id: string;
        name: string;
        source?: string;
        digest: string;
        fingerprint?: string;
        status?: string;
        runtimeId?: string;
    }>;
    runtime?: {
        capabilities?: Record<string, unknown>;
        modelId?: string;
        variantId?: string;
    };
    context: AgentContext;
    /** The current diagram excerpt captured at Send, independent of later navigation. */
    editorSnapshot?: Record<string, unknown>;
    attachments?: AgentDiagramAttachment[];
    dispatchContext?: AgentContext;
    state: AgentRunState;
    version: number;
    createdAt: string;
    updatedAt: string;
    startedAt?: string;
    endedAt?: string;
    dispatchIntentAt?: string;
    stopReason?: string;
    error?: string;
    errorCode?: string;
    reason?: string;
    /** Immutable former queued revisions; bounded by the service input budget. */
    edits?: Array<{
        prompt: string;
        version: number;
        at: string;
    }>;
    summary?: boolean;
}
export type AgentToolCallStatus = "pending" | "in_progress" | "completed" | "failed";
/** ACP updates may omit status or contain more data than the retained preview. */
export declare function readAgentToolCallStatus(data: unknown): AgentToolCallStatus | undefined;
export interface AgentMessage {
    id: string;
    sessionId: string;
    runId: string;
    role: "user" | "assistant" | "tool" | "system";
    /** Provider-emitted thinking is separate from the ordinary assistant response. */
    kind?: "thinking";
    text: string;
    createdAt: string;
    updatedAt: string;
    complete: boolean;
    truncated?: boolean;
    toolCallId?: string;
    toolStatus?: AgentToolCallStatus;
    data?: unknown;
}
export interface AgentAttentionOption {
    optionId: string;
    name: string;
    kind?: string;
}
export interface AgentAttention {
    id: string;
    sessionId: string;
    runId: string;
    kind: "permission" | "question";
    method: string;
    title: string;
    options: AgentAttentionOption[];
    details?: unknown;
    status: "pending" | "resolved" | "expired";
    version: number;
    createdAt: string;
    updatedAt: string;
    answer?: unknown;
    runtimeRequestId?: string;
}
export interface AgentTool {
    serverId: string;
    serverName?: string;
    name: string;
    description?: string;
    inputSchema: Record<string, unknown>;
    status?: "ready" | "disabled" | "unavailable" | "needs_authentication";
    annotations?: Record<string, unknown>;
}
export interface AgentToolCatalog {
    tools: AgentTool[];
    complete: boolean;
    errors?: string[];
}
export interface AgentToolInput {
    serverId: string;
    toolName: string;
    arguments: Record<string, unknown>;
}
export interface AgentToolInvocation {
    id: string;
    requestId: string;
    actor: "user";
    sessionId?: string;
    /** The conversation was removed; this side-effect record remains reconcilable. */
    retiredSessionId?: string;
    input: AgentToolInput;
    context?: AgentContext;
    state: "queued" | "running" | "completed" | "failed" | "outcome_unknown";
    version: number;
    createdAt: string;
    updatedAt: string;
    result?: unknown;
    error?: string;
    truncated?: boolean;
    summary?: boolean;
}
export interface AgentSkill {
    id: string;
    name: string;
    description?: string;
    source?: string;
    digest?: string;
    fingerprint?: string;
    runtimeId?: string;
    status?: string;
    content?: string;
}
export interface AgentEvent {
    sequence: number;
    id: string;
    type: string;
    createdAt: string;
    sessionId?: string;
    runId?: string;
    data: unknown;
}
export interface AgentActivity {
    workspaceId: string;
    sequence: number;
    sessions: AgentSession[];
    runs: AgentRun[];
    messages: AgentMessage[];
    attention: AgentAttention[];
    toolInvocations: AgentToolInvocation[];
    proposals?: AgentProposal[];
    history?: {
        nextCursor?: string;
        hasMore: boolean;
    };
    /** Session-detail only. Source context and capacity are checked on admission. */
    childStartEligible?: boolean;
    /** Linked child detail only; an archived parent remains navigable. */
    parentAvailable?: boolean;
    counts: {
        active: number;
        queued: number;
        attention: number;
        directActive: number;
        proposals?: number;
    };
    limits: {
        maxActiveRuns: number;
        maxQueuedRuns: number;
        maxQueuedPerSession: number;
    };
    truncated?: boolean;
}
export interface AgentRuntimeCallbacks {
    onUpdate(params: unknown): void;
    onModelOptions?(options: AgentModelOptions | null): void;
    onRequest(method: string, params: unknown, requestId?: string | number): Promise<unknown>;
    onExit(error?: Error): void;
}
export interface AgentPromptBlock {
    type: "text";
    text: string;
}
export interface AgentRuntime {
    nativeSessionId: string;
    capabilities?: Record<string, unknown>;
    readonly modelOptions?: AgentModelOptions | null;
    setModel?(modelId: string): Promise<AgentModelOptions>;
    setVariant?(variantId: string): Promise<AgentModelOptions>;
    prompt(content: AgentPromptBlock[], options?: {
        signal?: AbortSignal;
    }): Promise<{
        stopReason: string;
    }>;
    cancel(): Promise<void>;
    close(): Promise<void>;
}
export interface AgentServiceDependencies {
    workspaceId: string;
    journalPath: string;
    profiles: AgentProfileSummary[];
    skillSets?: AgentProjectSkillSet[];
    limits?: Partial<AgentActivity["limits"]>;
    createRuntime(session: AgentSession, callbacks: AgentRuntimeCallbacks, signal?: AbortSignal, origin?: AgentRuntimeOrigin, purpose?: "model-discovery"): Promise<AgentRuntime>;
    validateContext?(context: AgentContext): Promise<AgentContext>;
    captureContext?(context: AgentContext): Promise<Record<string, unknown>>;
    resolveAttachment?(input: {
        context: AgentContext;
        label?: string;
    }): Promise<Pick<AgentDiagramAttachment, "label" | "context" | "snapshot" | "sourceDigest">>;
    validateAttachment?(attachment: AgentDiagramAttachment): Promise<void>;
    tools?: {
        list(): Promise<AgentToolCatalog>;
        invoke(input: AgentToolInput, signal?: AbortSignal, origin?: AgentToolOrigin): Promise<unknown>;
    };
    catalogs?: {
        profiles?(): Promise<AgentProfileSummary[]>;
        probe?(profileId: string): Promise<unknown>;
        skills?(profileId?: string): Promise<AgentSkill[]>;
        skill?(id: string, profileId?: string): Promise<AgentSkill>;
        definitions?(input: unknown): Promise<unknown>;
    };
    cancellationGraceMs?: number;
}
export interface AgentSessionInput {
    requestId: string;
    profileId: string;
    title?: string;
    context: AgentContext;
}
export interface AgentChildSessionInput {
    requestId: string;
    prompt: string;
    title?: string;
    context: AgentContext;
    /** Saved preference reviewed by the editor; null asserts the runtime default. */
    expectedModelSelection: NonNullable<AgentSession["modelSelection"]> | null;
}
export interface AgentChildSessionReceipt {
    parentSessionId: string;
    childSessionId: string;
    runId: string;
}
export interface AgentChildSessionEntry {
    childSessionId: string;
    runId: string;
    title: string;
    createdAt: string;
    archived: boolean;
    /** The initial run's durable state, not the status of later turns. */
    state: AgentRunState;
}
export interface AgentChildSessionPage {
    parentSessionId: string;
    sequence: number;
    children: AgentChildSessionEntry[];
    hasMore: boolean;
    nextCursor?: string;
}
export interface AgentSessionModelsInput {
    requestId: string;
    expectedVersion: number;
    /** When present, apply and confirm this model without sending a prompt. */
    modelId?: string;
    /** Requires modelId and a variant advertised for that model. */
    variantId?: string;
}
export interface AgentAttachmentReference {
    id: string;
    policy: "current" | "historical";
    expectedDigest: string;
}
export interface AgentRunInput {
    requestId: string;
    prompt: string;
    context: AgentContext;
    skills?: string[];
    skillSets?: string[];
    attachments?: Array<string | AgentAttachmentReference>;
}
export interface AgentRuntimeOrigin {
    runId: string;
    editorSnapshot?: Record<string, unknown>;
    attachments?: AgentDiagramAttachment[];
}
export interface AgentToolOrigin {
    invocationId: string;
    sessionId?: string;
    context?: AgentContext;
}
export interface AgentDiagramAttachmentInput {
    requestId: string;
    context: AgentContext;
    label?: string;
}
export interface AgentDiagramAttachment {
    id: string;
    requestId: string;
    kind: "subdiagram";
    createdAt: string;
    label: string;
    context: AgentContext;
    snapshot: Record<string, unknown>;
    sourceDigest: string;
    digest: string;
    /** Per-run use acknowledgement. Never written back into the immutable capture. */
    use?: {
        policy: "current" | "historical";
        acknowledgedDigest: string;
    };
}
export interface AgentSnapshotBudget {
    bytes: number;
    maxBytes: number;
    previewBytes: number;
    maxPreviewBytes: number;
    nodes: {
        included: number;
        total: number;
        limit: number;
    };
    edges: {
        included: number;
        total: number;
        limit: number;
    };
    boundary: {
        included: number;
        total: number;
        limit: number;
    };
    truncatedProperties: number;
    shortenedLabels: number;
    omittedSelectedNodes: number;
    omittedSelectedEdges: number;
    propertyByteLimit?: number;
    truncated: boolean;
}
export interface AgentContextPreviewInput {
    context: AgentContext;
    attachments?: Array<string | AgentAttachmentReference>;
}
export interface AgentContextPreview {
    context: AgentContext;
    snapshot: Record<string, unknown>;
    attachments: AgentDiagramAttachment[];
    warnings: string[];
    budget: {
        context: AgentSnapshotBudget;
        attachments: {
            count: number;
            maxCount: number;
            bytes: number;
            maxBytes: number;
            items: Array<{
                id: string;
                policy: "current" | "historical";
                budget: AgentSnapshotBudget;
            }>;
        };
        totalSnapshotBytes: number;
    };
}
export interface AgentAttachmentDeleteInput {
    requestId: string;
    expectedDigest: string;
}
export interface AgentAttachmentDeletion {
    id: string;
    requestId: string;
    deletedAt: string;
    removed: true;
}
export interface AgentProposal {
    id: string;
    sessionId?: string;
    runId?: string;
    toolInvocationId?: string;
    context?: AgentContext;
    kind: "prepared";
    modelId: string;
    changeSetId: string;
    prepared: PreparedChange;
    reviewDigest: string;
    state: "pending" | "applying" | "applied" | "rejected" | "outdated" | "expired" | "unavailable" | "outcome_unknown";
    version: number;
    createdAt: string;
    updatedAt: string;
    applyRequestId?: string;
    receipt?: PreparedChangeReceipt;
    projection?: PreparedChangeResult["projection"];
    error?: {
        code: string;
        message: string;
    };
    overlay?: AgentProposalOverlayCapture;
}
export interface AgentProposalStore {
    atomic<T>(work: () => T): T;
    get(id: string): AgentProposal | undefined;
    list(options?: {
        sessionId?: string;
        states?: string[];
        limit?: number;
        newest?: boolean;
    }): AgentProposal[];
    put(proposal: AgentProposal): void;
    append(type: string, data: unknown, sessionId?: string, runId?: string): AgentEvent;
    admission(operation: string, requestId: string, digest: string): string | undefined;
    remember(operation: string, requestId: string, digest: string, recordId: string): void;
}
export interface AgentProposalController {
    list(options?: {
        sessionId?: string;
    }): AgentProposal[] | Promise<AgentProposal[]>;
    detail(id: string, options?: {
        offset?: number;
        limit?: number;
        maxBytes?: number;
    }): Promise<unknown>;
    apply(id: string, input: {
        requestId: string;
        expectedVersion: number;
        reviewDigest: string;
    }): Promise<AgentProposal>;
    reject(id: string, input: {
        requestId: string;
        expectedVersion: number;
    }): AgentProposal | Promise<AgentProposal>;
    reconcile(id: string): Promise<AgentProposal>;
    overlay?(id: string): Promise<AgentProposalOverlay>;
}
export interface AgentHistoryPage {
    sessionId: string;
    sequence: number;
    messages: AgentMessage[];
    runs: AgentRun[];
    attention: AgentAttention[];
    toolInvocations: AgentToolInvocation[];
    proposals: AgentProposal[];
    nextCursor?: string;
    hasMore: boolean;
}
export interface AgentSessionSearch {
    sessions: AgentSession[];
    latestRuns: AgentRun[];
    sequence: number;
    nextCursor?: string;
    hasMore: boolean;
}
export interface AgentSessionDeleteInput {
    requestId: string;
    expectedVersion: number;
    confirmation: string;
}
export interface AgentSessionDeletion {
    id: string;
    sessionId: string;
    requestId: string;
    deletedAt: string;
    version: number;
    removed: {
        runs: number;
        messages: number;
        attention: number;
        attachments?: number;
    };
    retained: {
        admissions: number;
        toolReceipts: number;
        proposals: number;
    };
}
export interface AgentAdmissionStatus {
    admitted: boolean;
    operation: string;
    recordId?: string;
    retired?: boolean;
    deletedAt?: string;
}
export interface AgentSessionExport {
    schemaVersion: 1;
    workspaceId: string;
    exportedAt: string;
    sequence: number;
    session: AgentSession;
    runs: AgentRun[];
    messages: AgentMessage[];
    attention: AgentAttention[];
    toolInvocations: AgentToolInvocation[];
    proposals: AgentProposal[];
    admissions: Array<{
        operation: string;
        requestId: string;
        recordId: string;
        digest: string;
    }>;
}
export interface AgentAnswerInput {
    requestId: string;
    expectedVersion: number;
    optionId?: string;
    answer?: unknown;
}
export interface AgentToolCallInput extends AgentToolInput {
    requestId: string;
    sessionId?: string;
    context?: AgentContext;
}
export declare class AgentError extends Error {
    readonly code: string;
    readonly status: number;
    constructor(code: string, message: string, status?: number);
}
