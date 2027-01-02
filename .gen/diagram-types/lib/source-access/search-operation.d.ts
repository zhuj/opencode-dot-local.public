import type { FileStore } from "../filesystem.ts";
import type { ObjectRegistry } from "../registry.ts";
import type { FrameworkConfig, ObjectFacade, SearchFieldFilter, SearchRequest, SearchResponse } from "../types.ts";
import type { CapabilityReadiness } from "./types.ts";
interface SourceSearchContext {
    readonly config: Pick<FrameworkConfig, "embeddings" | "search">;
    readonly registry: ObjectRegistry;
    readonly store: FileStore;
    readonly readiness: () => CapabilityReadiness;
    readonly capability: () => ObjectFacade;
    readonly ensureOpen: () => void;
    readonly lifecycleSignal: AbortSignal;
    readonly runSource: (work: (signal: AbortSignal) => Promise<SearchResponse>, signal?: AbortSignal) => Promise<SearchResponse>;
}
export declare function createSourceSearch(context: SourceSearchContext): (request: SearchRequest, signal?: AbortSignal, fieldFilters?: readonly SearchFieldFilter[]) => Promise<SearchResponse>;
export {};
