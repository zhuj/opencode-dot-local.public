import { ZodError } from "zod";
import { withLogTimestamp } from "../../logging.js";
import { DomainError } from "../contracts.js";

export function publicError(error: unknown): {
  status: number;
  error: { code: string; message: string; details: unknown[] };
} {
  if (error instanceof DomainError)
    return {
      status: error.status,
      error: { code: error.code, message: error.message, details: error.details },
    };
  if (error instanceof ZodError)
    return {
      status: 400,
      error: {
        code: "INVALID_INPUT",
        message: "The request does not match the expected schema.",
        details: error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      },
    };
  return {
    status: 500,
    error: {
      code: "INTERNAL_ERROR",
      message: "The operation could not be completed.",
      details: [],
    },
  };
}

/** Keep diagnostics on stderr so the same runtime remains safe for stdio MCP. */
export function logServerError(
  error: unknown,
  context: string,
  result = publicError(error),
  trace?: { requestId: string },
): void {
  const { status, error: failure } = result;
  const code =
    error !== null && typeof error === "object" && "code" in error && typeof error.code === "string"
      ? error.code
      : failure.code;
  process.stderr.write(
    `${JSON.stringify(
      withLogTimestamp({
        component: "model-studio",
        level: status >= 500 ? "error" : "warning",
        context,
        status,
        ...(trace ? { requestId: trace.requestId } : {}),
        code,
        message:
          error instanceof Error
            ? error.message
            : typeof error === "string"
              ? error
              : failure.message,
        ...(failure.details.length ? { details: failure.details } : {}),
        ...(error instanceof Error && (status >= 500 || failure.code === "SOURCE_LOCK_REENTRY")
          ? { stack: error.stack }
          : {}),
      }),
    )}\n`,
  );
}

export function logServerMessage(
  message: string,
  severity: string,
  context: string,
  details?: string,
): void {
  if (severity !== "ERROR" && severity !== "FATAL" && severity !== "WARNING") return;
  process.stderr.write(
    `${JSON.stringify(
      withLogTimestamp({
        component: "model-studio",
        level: severity === "WARNING" ? "warning" : "error",
        context,
        message,
        ...(details ? { details } : {}),
      }),
    )}\n`,
  );
}
