import { type ScanResult } from "./filesystem.ts";
import type { ObjectFacade, ReadObject, SearchHit, SearchSourceLookup, SearchSourceObservation, StoredObject } from "./types.ts";
export type SearchSourceIdentity = Pick<SearchHit, "type" | "id" | "path" | "checksum" | "partial">;
export type SearchSourceReader = (type: string, id: string) => Promise<SearchSourceLookup>;
/** Key one authoritative type scan without treating an incomplete observation as absence. */
export declare function searchSourceObservation(type: string, input: ScanResult): SearchSourceObservation;
/** Create one reader per rank phase; confirmation must create an independent reader. */
export declare function createSearchSourceReader(facade: Pick<ObjectFacade, "get" | "observeSearchSources">, signal?: AbortSignal): SearchSourceReader;
export declare function matchesSearchSourceIdentity(source: ReadObject, hit: SearchSourceIdentity): boolean;
export declare function verifiedSearchSource(read: SearchSourceReader, hit: SearchSourceIdentity): Promise<StoredObject | undefined>;
