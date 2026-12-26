import { type AgentActivity, type AgentRun, type AgentSession, type AgentSessionDeletion } from "../agent/contracts.js";
type Request = <T>(path: string, body?: unknown, method?: string) => Promise<T>;
type Historical = {
    id: string;
    version?: number;
    updatedAt?: string;
    createdAt?: string;
    summary?: boolean;
};
/** Older pages are not snapshots: overlap never replaces a newer record or a full prompt with a preview. */
export declare function mergeAgentHistory<T extends Historical>(existing: T[], incoming: T[]): T[];
export declare function createAgentHistoryUI(options: {
    request: Request;
    visible(): boolean;
    session(): AgentSession | undefined;
    snapshot(): AgentActivity | undefined;
    storageKey(): string;
    blocked(sessionId: string): boolean;
    changed(): void;
    merged(snapshot: AgentActivity, older: boolean): void;
    refresh(): Promise<void>;
    deleted(receipt: AgentSessionDeletion): void;
    report(error: unknown): void;
    announce(message: string): void;
}): {
    controls: HTMLDivElement;
    more: HTMLButtonElement;
    sessionControls: HTMLDetailsElement;
    deleteButton: HTMLButtonElement;
    older: HTMLButtonElement;
    rows: (activity?: AgentActivity) => {
        sessions: AgentSession[];
        runs: AgentRun[];
    };
    acceptDetail: (snapshot: AgentActivity) => AgentActivity;
    renderActions: () => void;
    readonly deletionPending: boolean;
    exportSession: (session: Pick<AgentSession, "id" | "title">) => Promise<void>;
    deletionBlock(sessionId: string): "A history action is in progress." | "Resolve active, queued, and pending work first." | "Resolve the previous deletion first." | undefined;
    deleteFromList(session: AgentSession, restoreFocus: () => void): Promise<void>;
    isDeleting(sessionId?: string): boolean;
    restorePending(): void;
    loadRun(runId: string): Promise<void>;
    findSession(id: string): AgentSession | undefined;
    matchesDraft(text: string): boolean;
    setFilter(value: string): void;
    show(): void;
    activityChanged(): void;
    reset(): void;
    dispose(): void;
};
export {};
