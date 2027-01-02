import type { McpServer } from "@modelcontextprotocol/server";
import { Schema } from "effect";
import { type McpToolOptions } from "../../lib/mcp-tool-context.ts";
import type { ObjectMutationResult } from "../../lib/mutation-types.ts";
import type { ObjectFacade } from "../../lib/types.ts";
export declare const ObjectWriteRequestSchema: Schema.Struct<{
    readonly requestId: Schema.String;
    readonly operation: Schema.Literals<readonly ["create", "replace", "delete"]>;
    readonly type: Schema.String;
    readonly id: Schema.NonEmptyString;
    readonly expectedChecksum: Schema.optionalKey<Schema.String>;
    readonly object: Schema.optionalKey<Schema.$Record<Schema.String, Schema.Codec<Schema.Json, Schema.Json, never, never>>>;
    readonly body: Schema.optionalKey<Schema.String>;
    readonly claimToken: Schema.optionalKey<Schema.String>;
}>;
export type ObjectWriteRequest = typeof ObjectWriteRequestSchema.Type;
export declare function writeObject(facade: ObjectFacade, request: ObjectWriteRequest, signal?: AbortSignal): Promise<ObjectMutationResult>;
export declare function registerWorkflowOperationTools(server: McpServer, facade: ObjectFacade, options?: McpToolOptions & {
    projectRoot?: string;
    strictReadOnly?: boolean;
}): void;
