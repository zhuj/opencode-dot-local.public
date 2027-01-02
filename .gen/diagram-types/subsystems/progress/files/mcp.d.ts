import type { McpServer } from "@modelcontextprotocol/server";
import { type McpToolOptions } from "../../../lib/mcp-tool-context.ts";
import type { ChunkingConfig, EmbeddingConfig, ObjectFacade } from "../../../lib/types.ts";
import { type FileBackend } from "../../file-tools.ts";
export interface ProgressFilesToolOptions extends McpToolOptions {
    /** Application project root; defaults to the composition cwd. Tests pass an explicit directory. */
    readonly projectRoot?: string;
    /** When true, the derived cache and all writers are disabled. */
    readonly strictReadOnly?: boolean;
    /**
     * Full composition wiring. Narrow strict hosts and the library source-access
     * projection leave this undefined; the subsystem then falls back to the
     * facade config (which is always present, carrying at minimum mcp/writes/
     * search) for lexical search and reports semantic search unavailable.
     */
    readonly runtime?: {
        readonly embeddings: EmbeddingConfig;
        readonly chunking: ChunkingConfig;
        readonly maxEmbeddingDocumentsPerRefresh?: number;
        readonly search: {
            readonly fulltextWeight: number;
            readonly semanticWeight: number;
            readonly rrfK: number;
        };
    };
}
/** Registers the progress-files tool surface. Tools are absent unless the application opts in. */
export declare function registerProgressFilesTools(server: McpServer, facade: ObjectFacade, options?: ProgressFilesToolOptions): FileBackend | undefined;
