import type { CallToolResult } from "@modelcontextprotocol/server";
import { Schema } from "effect";
import type { ObjectFacade } from "../../lib/types.ts";
import { type ProjectContextOptions } from "./project-context.ts";
export declare const ContextBundleRequestSchema: Schema.Union<readonly [Schema.Struct<{
    readonly id: Schema.NonEmptyString;
    readonly query: Schema.optionalKey<Schema.String>;
    readonly maxBytes: Schema.optionalKey<Schema.Int>;
    readonly observedAt: Schema.optionalKey<Schema.String>;
}>, Schema.Struct<{
    readonly projectId: Schema.NonEmptyString;
    readonly includeDescendants: Schema.optionalKey<Schema.Boolean>;
    readonly includeIntent: Schema.optionalKey<Schema.Boolean>;
    readonly query: Schema.optionalKey<Schema.String>;
    readonly maxBytes: Schema.optionalKey<Schema.Int>;
    readonly observedAt: Schema.optionalKey<Schema.String>;
}>]>;
export declare const ContextBundleOutputSchema: Schema.Union<readonly [Schema.Struct<{
    readonly version: Schema.Literal<1>;
    readonly observedAt: Schema.String;
    readonly work: Schema.$Record<Schema.String, Schema.Codec<Schema.Json, Schema.Json, never, never>>;
    readonly knowledgeStatus: Schema.Literals<readonly ["not-requested", "recalled", "unavailable"]>;
    readonly consistency: Schema.$Record<Schema.String, Schema.Codec<Schema.Json, Schema.Json, never, never>>;
    readonly budget: Schema.$Record<Schema.String, Schema.Codec<Schema.Json, Schema.Json, never, never>>;
    readonly omissions: Schema.$Record<Schema.String, Schema.Number>;
    readonly sections: Schema.$Array<Schema.$Record<Schema.String, Schema.Codec<Schema.Json, Schema.Json, never, never>>>;
    readonly diagnostics: Schema.$Array<Schema.$Record<Schema.String, Schema.Codec<Schema.Json, Schema.Json, never, never>>>;
    readonly continuation: Schema.$Record<Schema.String, Schema.Codec<Schema.Json, Schema.Json, never, never>>;
}>, Schema.Struct<{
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
}>]>;
export type ContextBundleRequest = typeof ContextBundleRequestSchema.Type;
/** Preserve the original known-work-item contract while adding a project selector. */
export declare function boundedContextBundle(facade: ObjectFacade, request: ContextBundleRequest, options?: ProjectContextOptions, signal?: AbortSignal): Promise<CallToolResult>;
