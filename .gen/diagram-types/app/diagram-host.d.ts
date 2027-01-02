import { McpServer } from "@modelcontextprotocol/server";
import type { ModelService } from "#diagram/service.js";
import type { FrameworkConfig, ObjectFacade } from "../lib/types.ts";
import { OWNER_BOUND_STORAGE } from "../lib/vault/owner-storage.ts";
interface DiagramHostOptions {
    readonly projectRoot: string;
    readonly config: FrameworkConfig;
    readonly facade?: ObjectFacade;
    readonly [OWNER_BOUND_STORAGE]?: true;
}
/** Legacy writers use a different manifest, journal, cache and lock. Never adopt them. */
export declare function assertNoLegacyDiagramMount(projectRoot: string): Promise<void>;
/** Public startup remains closed until all reachable editor services share this owner. */
export declare function assertLegacyDiagramConfiguration(config: FrameworkConfig): Promise<void>;
/** All project models are siblings. Only the primary has no source binding. */
export declare function prepareDiagramHost(options: DiagramHostOptions): Promise<Readonly<{
    storagePaths: string[];
    storageParent: string;
    objectRoot: string;
    primarySource: DiagramHostOptions;
    searchReranker?: import("../lib/search-rerank.ts").SearchReranker | undefined;
}>>;
/** MCP discovers tools without opening a model, watcher, or Studio database. */
export declare function lazyDiagramService(options: DiagramHostOptions): {
    get(): Promise<ModelService>;
    close(): Promise<void>;
};
/** Internal editor composition for a pre-enrolled primary. Does not open a server or register app tools. */
export declare function prepareOwnerBoundEditorHost(options: {
    readonly projectRoot: string;
    readonly config: FrameworkConfig;
}): Promise<{
    prepared: Readonly<{
        storagePaths: string[];
        storageParent: string;
        objectRoot: string;
        primarySource: DiagramHostOptions;
        searchReranker?: import("../lib/search-rerank.ts").SearchReranker | undefined;
    }>;
    diagram: () => Promise<ModelService>;
    facade: import("../lib/source-access/types.ts").SourceAccess;
    createRepairServer(): McpServer;
    close(): Promise<void>;
}>;
export {};
