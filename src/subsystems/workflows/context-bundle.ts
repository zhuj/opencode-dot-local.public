import type { CallToolResult } from "@modelcontextprotocol/server";
import { Schema } from "effect";
import type { ObjectFacade } from "../../lib/types.ts";
import {
  BoundedContextOutputSchema,
  BoundedContextRequestSchema,
  boundedSessionContext,
} from "./context.ts";
import {
  boundedProjectContext,
  type ProjectContextOptions,
  ProjectContextOutputSchema,
  ProjectContextRequestSchema,
} from "./project-context.ts";

export const ContextBundleRequestSchema = Schema.Union([
  BoundedContextRequestSchema,
  ProjectContextRequestSchema,
]);
export const ContextBundleOutputSchema = Schema.Union([
  BoundedContextOutputSchema,
  ProjectContextOutputSchema,
]);
export type ContextBundleRequest = typeof ContextBundleRequestSchema.Type;

/** Preserve the original known-work-item contract while adding a project selector. */
export async function boundedContextBundle(
  facade: ObjectFacade,
  request: ContextBundleRequest,
  options: ProjectContextOptions = {},
  signal?: AbortSignal,
): Promise<CallToolResult> {
  let input: ContextBundleRequest;
  try {
    input = Schema.decodeUnknownSync(ContextBundleRequestSchema, { onExcessProperty: "error" })(
      request,
    );
  } catch {
    return {
      content: [],
      structuredContent: {
        error: {
          code: "VALIDATION_ERROR",
          message: "Supply exactly one work id or projectId and supported context options.",
        },
      },
      isError: true,
    };
  }
  return "projectId" in input
    ? boundedProjectContext(facade, input, options, signal)
    : boundedSessionContext(facade, input, options, signal);
}
