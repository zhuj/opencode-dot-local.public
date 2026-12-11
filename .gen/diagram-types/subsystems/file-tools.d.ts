import type { McpServer } from "@modelcontextprotocol/server";
/** File adapters report their contract; the application owns capability composition. */
export interface FileBackend {
    readonly root: string;
    readonly cachePath: string;
    readonly strictReadOnly: boolean;
    readonly statuses: readonly string[];
    /** Explicit source read for a typed reference; never opens a derived cache. */
    readonly read?: (id: string) => Promise<unknown>;
}
/** File search depends on a writable derived cache; source readers do not. */
export declare function fileToolRegistrar(server: McpServer, strict: boolean): McpServer["registerTool"];
