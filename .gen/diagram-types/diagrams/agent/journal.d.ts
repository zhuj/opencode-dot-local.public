import { type AgentAdmissionStatus, type AgentAttachmentDeletion, type AgentAttention, type AgentChildSessionEntry, type AgentDiagramAttachment, type AgentEvent, type AgentMessage, type AgentProposal, type AgentRun, type AgentSession, type AgentSessionDeletion, type AgentToolInvocation } from "./contracts.js";
export interface JournalRecords {
    session: AgentSession;
    run: AgentRun;
    message: AgentMessage;
    attention: AgentAttention;
    tool: AgentToolInvocation;
    proposal: AgentProposal;
    attachment: AgentDiagramAttachment;
    deletion: AgentSessionDeletion;
    attachmentDeletion: AgentAttachmentDeletion;
}
export type AgentRecordKind = keyof JournalRecords;
type Kind = AgentRecordKind;
export type AgentHistoryKind = "run" | "message" | "attention" | "tool" | "proposal";
export interface AgentHistoryKey {
    createdAt: string;
    kind: AgentHistoryKind;
    id: string;
}
export interface AgentHistoryRecord extends AgentHistoryKey {
    record: JournalRecords[AgentHistoryKind];
}
export interface AgentSqlStatement {
    run(...values: Array<string | number | null>): {
        lastInsertRowid: number | bigint;
    };
    get(...values: Array<string | number | null>): unknown;
    all(...values: Array<string | number | null>): unknown[];
}
export interface AgentSqlDatabase {
    exec(sql: string): unknown;
    query(sql: string): AgentSqlStatement;
    transaction<T>(work: () => T): {
        immediate(): T;
    };
    close(): unknown;
}
/**
 * Operator reclaim for an ambiguous abandoned owner (DIA-02): deletes the
 * owner row only when the caller supplies the exact owner_id read from the
 * journal, its heartbeat is stale, its hostname is this host, and its
 * PID is no longer alive. A live same-host dispatcher is therefore
 * never reclaimable. Foreign-host owners (a journal moved between
 * machines) are never reclaimed by code, because this host cannot prove
 * that PID is dead; operators must verify the original host is offline
 * and remove the owner row manually (e.g. with sqlite3) for moved
 * journals. Returns whether one row was reclaimed.
 */
export declare function reclaimAgentJournalOwner(path: string, expectedOwnerId: string, options?: {
    databaseFactory?: (path: string) => AgentSqlDatabase;
    now?: number;
    staleAfterMs?: number;
}): boolean;
/** Private durable journal. Source storage and model indexes are deliberately separate. */
export declare class AgentJournal {
    readonly path: string;
    readonly workspaceId: string;
    private readonly db;
    private readonly ownerId;
    private heartbeat;
    private closed;
    private ownershipLost;
    constructor(path: string, workspaceId: string, databaseFactory?: (path: string) => AgentSqlDatabase);
    private acquireOwner;
    /**
     * Refresh the owner heartbeat. Returns false when ownership is gone
     * (zero-row update): this owner has been displaced and fences itself
     * off from further writes via assertOwnership.
     */
    refreshHeartbeat(): boolean;
    assertOwnership(): void;
    atomic<T>(work: () => T): T;
    get<K extends Kind>(kind: K, id: string): JournalRecords[K] | undefined;
    list<K extends Kind>(kind: K, options?: {
        sessionId?: string;
        states?: string[];
        limit?: number;
        newest?: boolean;
    }): JournalRecords[K][];
    count(kind: Kind, states?: string[], sessionId?: string): number;
    all<K extends "run" | "message" | "attention" | "tool" | "proposal">(kind: K, sessionId: string): JournalRecords[K][];
    incompleteAssistantMessages(runId: string): AgentMessage[];
    latestRuns(): AgentRun[];
    childSessions(parentSessionId: string, before: Pick<AgentChildSessionEntry, "createdAt" | "childSessionId"> | undefined, limit: number): AgentChildSessionEntry[];
    history(sessionId: string, before: AgentHistoryKey | undefined, limit: number): AgentHistoryRecord[];
    put<K extends Kind>(kind: K, record: JournalRecords[K]): void;
    admission(operation: string, requestId: string, digest: string): string | undefined;
    admissionRecord(operation: string, requestId: string): string | undefined;
    remember(operation: string, requestId: string, digest: string, recordId: string): void;
    admissionStatus(operation: string, requestId: string): AgentAdmissionStatus;
    sessionAdmissions(sessionId: string): Array<{
        operation: string;
        requestId: string;
        digest: string;
        recordId: string;
    }>;
    /** Caller holds the same immediate transaction as run admission. All accepted runs retain their captures. */
    removeAbandonedAttachment(id: string, deletedAt: string): void;
    /** Caller holds the transaction and has verified no queued, active or attention work. */
    removeSessionHistory(sessionId: string, deletedAt: string): number;
    get sequence(): number;
    append(type: string, data: unknown, sessionId?: string, runId?: string): AgentEvent;
    replay(after: number, limit?: number): {
        events: AgentEvent[];
        reset: boolean;
        sequence: number;
    };
    pruneEvents(keep?: number): void;
    get storedBytes(): number;
    close(): void;
}
export {};
