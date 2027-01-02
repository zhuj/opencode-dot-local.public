import { McpServer } from "@modelcontextprotocol/server";
import type { ModelService } from "#diagram/service.js";
import { type McpToolOptions } from "./lib/mcp.ts";
import type { ChunkingConfig, EmbeddingConfig, ObjectFacade } from "./lib/types.ts";
import { type ToolCatalog } from "./subsystems/workflows/tool-catalog.ts";
export { effectMcpSchema, type McpToolOptions } from "./lib/mcp.ts";
/** App-local option superset: project root and profile overrides for the progress-files tools. */
export interface ObjectToolsOptions extends McpToolOptions {
    readonly toolCatalog?: ToolCatalog;
    readonly projectRoot?: string;
    readonly strictReadOnly?: boolean;
    /** The application host retains ownership of the lazily opened model service. */
    readonly diagram?: () => Promise<ModelService>;
    /**
     * Full composition wiring for application subsystems that need values the
     * library's narrowed facade projection drops (e.g. embeddings for the
     * progress-files cache). Narrow hosts (strict-read-only, the library
     * source-access projection) leave this undefined and the subsystem degrades
     * to source reads plus lexical search.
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
/** Application composition adds domain tools without changing the reusable library adapter. */
export declare function registerObjectTools(server: McpServer, facade: ObjectFacade, options?: ObjectToolsOptions): void;
/** The host owns the facade lifetime, as with the library server. */
export declare function createMcpServer(facade: ObjectFacade, info?: {
    name: string;
    version: string;
}, options?: ObjectToolsOptions): McpServer;
