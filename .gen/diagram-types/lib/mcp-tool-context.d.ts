import type { CallToolResult } from "@modelcontextprotocol/server";
import { Schema } from "effect";
import { ObjectRegistry } from "./registry.ts";
import type { SearchReranker } from "./search-rerank.ts";
import type { McpInputRepairConfig, ObjectFacade, ReadObject } from "./types.ts";
export interface McpToolOptions {
    readonly inputRepair?: Partial<McpInputRepairConfig>;
    /** A trusted host-owned scorer, never a tool input. */
    readonly searchReranker?: SearchReranker;
}
/** Shared input repair, error translation and object encoding for tools over a registered facade. */
export declare function createMcpToolContext(facade: Pick<ObjectFacade, "definitions" | "config">, options?: McpToolOptions): {
    registry: ObjectRegistry;
    input: {
        schema<S extends Schema.ConstraintDecoder<unknown>>(schema: S): import("@modelcontextprotocol/server").StandardSchemaWithJSON<Schema.Json, S["Type"]>;
        takeRepairs(args: object): readonly import("./json-repair/types.ts").RepairNotice[] | undefined;
    };
    toolResult: (args: object, operation: () => Promise<Record<string, unknown>> | Record<string, unknown>) => Promise<CallToolResult>;
    encodeStored: (stored: ReadObject, includeBody?: boolean) => Record<string, unknown>;
};
