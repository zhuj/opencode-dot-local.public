import type { StandardSchemaWithJSON } from "@modelcontextprotocol/server";
import { Schema } from "effect";
import { type RepairNotice } from "./json-repair/index.ts";
import type { McpInputRepairConfig } from "./types.ts";
/** The JSON Schema and decoder share the same policy for unknown keys and Date encoding. */
export declare function effectMcpSchema<S extends Schema.ConstraintDecoder<unknown>>(schema: S): StandardSchemaWithJSON<Schema.Json, S["Type"]>;
/** Reports follow decoded argument identities, including overlapping calls on one server. */
export declare function createMcpInputBoundary(config: McpInputRepairConfig): {
    schema<S extends Schema.ConstraintDecoder<unknown>>(schema: S): StandardSchemaWithJSON<Schema.Json, S["Type"]>;
    takeRepairs(args: object): readonly RepairNotice[] | undefined;
};
