import { type SearchReranker } from "../../lib/search-rerank.ts";
import { type ObjectFacade } from "../../lib/types.ts";
import { type MemoryFilters } from "./source.ts";
export declare function memoryContext(facade: ObjectFacade, request: MemoryFilters & {
    readonly limit?: number;
    readonly offset?: number;
    readonly asOf?: string;
}, signal?: AbortSignal): Promise<Record<string, unknown>>;
export declare function memorySearch(facade: ObjectFacade, request: MemoryFilters & {
    readonly query: string;
    readonly mode?: "fulltext" | "semantic" | "hybrid";
    readonly topN?: number;
    readonly includeBody?: boolean;
    readonly rerank?: boolean;
}, signal?: AbortSignal, reranker?: SearchReranker): Promise<Record<string, unknown>>;
