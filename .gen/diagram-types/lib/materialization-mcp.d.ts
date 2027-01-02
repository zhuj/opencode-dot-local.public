import type { McpServer } from "@modelcontextprotocol/server";
import { type ValidationOptions } from "./materialization/index.ts";
export interface MaterializationToolOptions extends Omit<ValidationOptions, "signal"> {
    readonly outputDirectory: string;
}
/** Optional tools: only the host selects sources, definitions and the fixed write destination. */
export declare function registerMaterializationTools(server: McpServer, options: MaterializationToolOptions): void;
