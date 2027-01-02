import type { McpServer } from "@modelcontextprotocol/server";
import { type McpToolOptions } from "../../../lib/mcp-tool-context.ts";
import type { ChunkingConfig, EmbeddingConfig, ObjectFacade } from "../../../lib/types.ts";
import { type FileBackend } from "../../file-tools.ts";
/** Options wiring memory-files to the application composition root. */
export interface MemoryFilesToolOptions extends McpToolOptions {
    /** Application project root; defaults to the composition cwd. Tests pass an explicit directory. */
    readonly projectRoot?: string;
    /** When true, the derived cache and all writers are disabled; source reads remain available. */
    readonly strictReadOnly?: boolean;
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
export declare function registerMemoryFilesTools(server: McpServer, facade: ObjectFacade, options?: MemoryFilesToolOptions): FileBackend | undefined;
