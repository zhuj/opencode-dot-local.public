import type { AgentSession, AgentSessionDeletion } from "../agent/contracts.js";
type Request = <T>(path: string, body?: unknown, method?: string) => Promise<T>;
/** Only an explicitly confirmed operation is retained; replay never adopts a newer session version. */
export interface AgentPendingSessionDeletion {
    version: 1;
    sessionId: string;
    title: string;
    sessionVersion: number;
    archived: boolean;
    archiveRequestId: string;
    deleteRequestId: string;
    phase: "archive" | "delete";
}
export declare class AgentDeletionReviewError extends Error {
    constructor();
}
/** Authentication/transport failures on a retry do not prove the earlier deletion was rejected. */
export declare function agentDeletionNeedsReview(error: unknown): boolean;
export declare function prepareAgentSessionDeletion(session: Pick<AgentSession, "id" | "title" | "version" | "archived">): AgentPendingSessionDeletion;
export declare function readAgentSessionDeletion(raw: string | null): AgentPendingSessionDeletion | undefined;
/** The archive admission returns the current record on replay, so its exact next version must still match. */
export declare function deleteAgentSessionHistory(pending: AgentPendingSessionDeletion, request: Request, persist: (value: AgentPendingSessionDeletion) => void): Promise<AgentSessionDeletion>;
export {};
