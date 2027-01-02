import type { AgentSession, AgentSessionDeletion } from "../agent/contracts.js";
import { AgentHttpError } from "./agent-workspace-transport.js";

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

export class AgentDeletionReviewError extends Error {
  constructor() {
    super("This session changed or has pending work after you reviewed it.");
    this.name = "AgentDeletionReviewError";
  }
}

/** Authentication/transport failures on a retry do not prove the earlier deletion was rejected. */
export function agentDeletionNeedsReview(error: unknown): boolean {
  return (
    error instanceof AgentDeletionReviewError ||
    (error instanceof AgentHttpError &&
      [
        "SESSION_CHANGED",
        "SESSION_ACTIVE",
        "SESSION_NOT_ARCHIVED",
        "SESSION_CONFIRMATION",
        "SESSION_NOT_FOUND",
        "SESSION_REMOVED",
        "ADMISSION_CONFLICT",
        "ADMISSION_RETIRED",
      ].includes(error.code ?? ""))
  );
}

export function prepareAgentSessionDeletion(
  session: Pick<AgentSession, "id" | "title" | "version" | "archived">,
): AgentPendingSessionDeletion {
  return {
    version: 1,
    sessionId: session.id,
    title: session.title,
    sessionVersion: session.version,
    archived: session.archived,
    archiveRequestId: crypto.randomUUID(),
    deleteRequestId: crypto.randomUUID(),
    phase: session.archived ? "delete" : "archive",
  };
}

export function readAgentSessionDeletion(
  raw: string | null,
): AgentPendingSessionDeletion | undefined {
  if (!raw || raw.length > 5000) return;
  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== "object" || Array.isArray(value)) return;
    const record = value as Partial<AgentPendingSessionDeletion>;
    if (
      record.version !== 1 ||
      !Number.isSafeInteger(record.sessionVersion) ||
      record.sessionVersion! < 1 ||
      typeof record.archived !== "boolean" ||
      !["archive", "delete"].includes(record.phase ?? "") ||
      (record.archived && record.phase !== "delete") ||
      typeof record.title !== "string" ||
      record.title.length > 500
    )
      return;
    for (const key of ["sessionId", "archiveRequestId", "deleteRequestId"] as const)
      if (typeof record[key] !== "string" || !record[key] || record[key]!.length > 500) return;
    return {
      version: 1,
      sessionId: record.sessionId!,
      title: record.title,
      sessionVersion: record.sessionVersion!,
      archived: record.archived,
      archiveRequestId: record.archiveRequestId!,
      deleteRequestId: record.deleteRequestId!,
      phase: record.phase!,
    };
  } catch {
    return;
  }
}

/** The archive admission returns the current record on replay, so its exact next version must still match. */
export async function deleteAgentSessionHistory(
  pending: AgentPendingSessionDeletion,
  request: Request,
  persist: (value: AgentPendingSessionDeletion) => void,
): Promise<AgentSessionDeletion> {
  const path = `/sessions/${encodeURIComponent(pending.sessionId)}`;
  const deleteVersion = pending.sessionVersion + (pending.archived ? 0 : 1);
  if (pending.phase === "archive") {
    const archived = await request<AgentSession>(
      path,
      {
        requestId: pending.archiveRequestId,
        expectedVersion: pending.sessionVersion,
        archived: true,
      },
      "PATCH",
    );
    if (
      archived.id !== pending.sessionId ||
      !archived.archived ||
      archived.version !== deleteVersion
    )
      throw new AgentDeletionReviewError();
    const next: AgentPendingSessionDeletion = { ...pending, phase: "delete" };
    persist(next);
    pending.phase = next.phase;
  }
  const receipt = await request<AgentSessionDeletion>(
    path,
    {
      requestId: pending.deleteRequestId,
      expectedVersion: deleteVersion,
      confirmation: pending.sessionId,
    },
    "DELETE",
  );
  if (receipt.sessionId !== pending.sessionId || receipt.requestId !== pending.deleteRequestId)
    throw new Error(
      "The host returned an unrecognized deletion result. Retry to check the original request.",
    );
  return receipt;
}
