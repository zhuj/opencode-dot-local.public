import type { FTSExcerptRow } from "../lib/sqlite/fts-index.ts";
import type { VectorSearchRow } from "../lib/sqlite/vector-index.ts";
interface IndexedFile {
    readonly document_key: string;
    readonly checksum: string;
    readonly path: string;
}
export interface FileSearchCandidate {
    readonly documentKey: string;
    readonly checksum: string;
    readonly path: string;
}
/** Keep lexical evidence and identity first on a shared match, even when both legs contribute. */
export declare function rankFileSearchCandidates<Row extends IndexedFile>(lexical: readonly FTSExcerptRow<Row>[], semantic: readonly VectorSearchRow<Row>[], weights: {
    readonly fulltextWeight: number;
    readonly semanticWeight: number;
    readonly rrfK: number;
}, limit: number): {
    documentKey: string;
    checksum: string;
    path: string;
    score: number;
    excerpt: string | undefined;
    chunkText: string | undefined;
}[];
/** Check only the supplied candidates. A caller confirming a winner provides just that winner. */
export declare function revalidateFileSearchCandidates<Row extends IndexedFile, Hit>(candidates: readonly FileSearchCandidate[], limit: number, options: {
    readonly readSource: (path: string) => Promise<Buffer>;
    readonly readRow: (key: string) => Row | undefined;
    readonly project: (row: Row, source: Buffer) => Hit;
    readonly signal?: AbortSignal;
    readonly eligible?: (row: Row) => boolean;
}): Promise<{
    readonly rows: readonly Hit[];
    readonly staleDropped: number;
}>;
export {};
