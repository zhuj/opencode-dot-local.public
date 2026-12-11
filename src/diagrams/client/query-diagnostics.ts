import type { ModelSnapshot } from "../contracts.js";
import { logClientError } from "./request-errors.js";

/** Worker failures carry their query ID; draft validation can fail before a job exists. */
export function logQueryFailure(
  error: unknown,
  operation: string,
  snapshot: ModelSnapshot,
  viewId?: string,
): boolean {
  const detail =
    error !== null && typeof error === "object" ? (error as Record<string, unknown>) : undefined;
  if (detail?.code === "QUERY_CANCELLED" || detail?.name === "AbortError") return false;
  const context = {
    modelId: snapshot.document.id,
    viewId: viewId ?? null,
    revision: snapshot.document.revision,
    checksum: snapshot.checksum,
    queryId: typeof detail?.queryId === "string" ? detail.queryId : "not-started",
  };
  logClientError(error, `${operation} ${JSON.stringify(context)}`);
  return true;
}
