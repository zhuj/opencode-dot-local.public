import { formatLogMessage } from "../../logging.js";
import type { Diagnostic } from "../contracts.js";

export interface RequestContext {
  method: string;
  path: string;
  requestId?: string;
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly details: Diagnostic[],
    readonly status: number,
    readonly code: string,
    readonly request: RequestContext,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

function record(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object"
    ? (value as Record<string, unknown>)
    : undefined;
}

function text(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value : undefined;
}

function diagnostics(value: unknown): Diagnostic[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    const detail = record(item);
    if (!detail || !text(detail.message)) return [];
    return [
      {
        code: text(detail.code) ?? "REQUEST_DETAIL",
        message: detail.message as string,
        severity:
          detail.severity === "warning" || detail.severity === "info" ? detail.severity : "error",
        elementIds: Array.isArray(detail.elementIds)
          ? detail.elementIds.filter((id): id is string => typeof id === "string")
          : [],
      },
    ];
  });
}

/** Keep the server's reason and request context instead of reducing every 409 to a conflict. */
export async function readApiResponse<T>(response: Response, request: RequestContext): Promise<T> {
  const requestId = response.headers.get("X-Request-ID");
  if (requestId) request = { ...request, requestId };
  let data: unknown;
  try {
    data = await response.json();
  } catch {
    throw new ApiError(
      `The server returned an unreadable response (HTTP ${response.status}).`,
      [],
      response.status,
      "INVALID_RESPONSE",
      request,
    );
  }
  if (response.ok) return data as T;
  const error = record(record(data)?.error);
  throw new ApiError(
    text(error?.message) ?? `The request failed (HTTP ${response.status}).`,
    diagnostics(error?.details),
    response.status,
    text(error?.code) ?? `HTTP_${response.status}`,
    request,
  );
}

export function describeError(error: unknown): string {
  const failure = record(error);
  const message = text(failure?.message) ?? text(error) ?? "The operation could not be completed.";
  const code = text(failure?.code);
  return code ? `[${code}] ${message}` : message;
}

const logged = new WeakSet<object>();

/** Log once at the failing request, even if a caller handles the error without a banner. */
export function logClientError(error: unknown, context?: string): void {
  if (error !== null && typeof error === "object") {
    if (logged.has(error)) return;
    logged.add(error);
  }
  if (error instanceof ApiError) {
    console.error(
      formatLogMessage(
        `[Model Studio] ${error.request.method} ${error.request.path} → HTTP ${error.status}: ${describeError(error)}${error.request.requestId ? ` (request ${error.request.requestId})` : ""}`,
      ),
      { code: error.code, message: error.message, details: error.details, request: error.request },
    );
  } else
    console.error(
      formatLogMessage(`[Model Studio] ${context ? `${context}: ` : ""}${describeError(error)}`),
      error,
    );
}

export function isVersionConflict(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    error.status === 409 &&
    ["CONFLICT", "STALE_REVISION"].includes(error.code)
  );
}
