import type { CallToolResult } from "@modelcontextprotocol/server";
import { Schema } from "effect";
import type { ObjectFacade } from "../../lib/types.ts";
import { type ContextOptions } from "./context.ts";
export declare const PROJECT_CONTEXT_SCAN_LIMIT = 200;
export declare const PROJECT_CONTEXT_DEPTH_LIMIT = 32;
export declare const PROJECT_CONTEXT_DISCOVERY_LIMIT = 1000;
export declare const PROJECT_CONTEXT_ADR_LIMIT = 32;
export declare const ProjectContextRequestSchema: Schema.Struct<{
    readonly projectId: Schema.NonEmptyString;
    readonly includeDescendants: Schema.optionalKey<Schema.Boolean>;
    readonly includeIntent: Schema.optionalKey<Schema.Boolean>;
    readonly query: Schema.optionalKey<Schema.String>;
    readonly maxBytes: Schema.optionalKey<Schema.Int>;
    readonly observedAt: Schema.optionalKey<Schema.String>;
}>;
export type ProjectContextRequest = typeof ProjectContextRequestSchema.Type;
export declare const ProjectContextOutputSchema: Schema.Struct<{
    readonly version: Schema.Literal<1>;
    readonly kind: Schema.Literal<"project">;
    readonly observedAt: Schema.String;
    readonly project: Schema.$Record<Schema.String, Schema.Codec<Schema.Json, Schema.Json, never, never>>;
    readonly workspaceId: Schema.NullOr<Schema.String>;
    readonly observation: Schema.$Record<Schema.String, Schema.Codec<Schema.Json, Schema.Json, never, never>>;
    readonly scope: Schema.$Record<Schema.String, Schema.Codec<Schema.Json, Schema.Json, never, never>>;
    readonly knowledgeStatus: Schema.Literals<readonly ["not-requested", "recalled", "unavailable"]>;
    readonly coverage: Schema.$Record<Schema.String, Schema.Codec<Schema.Json, Schema.Json, never, never>>;
    readonly consistency: Schema.$Record<Schema.String, Schema.Codec<Schema.Json, Schema.Json, never, never>>;
    readonly budget: Schema.$Record<Schema.String, Schema.Codec<Schema.Json, Schema.Json, never, never>>;
    readonly omissions: Schema.$Record<Schema.String, Schema.Number>;
    readonly sections: Schema.$Array<Schema.$Record<Schema.String, Schema.Codec<Schema.Json, Schema.Json, never, never>>>;
    readonly diagnostics: Schema.$Array<Schema.$Record<Schema.String, Schema.Codec<Schema.Json, Schema.Json, never, never>>>;
    readonly continuation: Schema.$Record<Schema.String, Schema.Codec<Schema.Json, Schema.Json, never, never>>;
}>;
export interface ProjectContextOptions extends ContextOptions {
    /** Already computed by the MCP host; does not initialize optional diagram services. */
    readonly capabilities?: Record<string, unknown>;
    readonly diagramToolsAvailable?: boolean;
}
/** Project scope is authored hierarchy, task-queue ownership, and explicit project intent links. */
export declare function boundedProjectContext(facade: ObjectFacade, request: ProjectContextRequest, options?: ProjectContextOptions, signal?: AbortSignal): Promise<CallToolResult>;
