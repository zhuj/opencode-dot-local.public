import type { CallToolResult } from "@modelcontextprotocol/server";
import { Schema } from "effect";
import type { ObjectFacade } from "../../lib/types.ts";
export declare const CONTEXT_BUDGET_MIN = 1024;
export declare const CONTEXT_BUDGET_DEFAULT = 16384;
export declare const CONTEXT_BUDGET_MAX = 1048576;
export declare const BoundedContextRequestSchema: Schema.Struct<{
    readonly id: Schema.NonEmptyString;
    readonly query: Schema.optionalKey<Schema.String>;
    readonly maxBytes: Schema.optionalKey<Schema.Int>;
    readonly observedAt: Schema.optionalKey<Schema.String>;
}>;
export type BoundedContextRequest = typeof BoundedContextRequestSchema.Type;
export declare const BoundedContextOutputSchema: Schema.Struct<{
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
}>;
export interface ContextOptions {
    /** Supplied by the trusted host; requests cannot select a different filesystem root. */
    readonly projectRoot?: string;
    /** Input-repair metadata supplied by the existing session tool is included in the measured result. */
    readonly meta?: CallToolResult["_meta"];
}
export declare function contextResultBytes(result: CallToolResult): number;
/**
 * The budget covers this complete MCP CallToolResult, including its empty content array.
 * No duplicated text payload or repair metadata is appended after measurement.
 */
export declare function boundedSessionContext(facade: ObjectFacade, request: BoundedContextRequest, options?: ContextOptions, signal?: AbortSignal): Promise<CallToolResult>;
