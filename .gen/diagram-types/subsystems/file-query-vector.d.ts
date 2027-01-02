import type { EmbeddingProvider } from "../lib/types.ts";
import type { FileRefreshTool, FileSearchRecovery } from "./file-search-readiness.ts";
export type FileSearchDegradedReason = "EMBEDDINGS_UNAVAILABLE" | "EMBEDDING_COVERAGE_MISSING";
type FileQueryVector = {
    readonly queryVector: Float32Array;
    readonly fingerprint: string;
} | {
    readonly degradedReason: FileSearchDegradedReason;
    readonly recovery?: FileSearchRecovery;
};
export declare function fileQueryVector(options: {
    readonly query: string;
    readonly refreshTool: FileRefreshTool;
    readonly signal?: AbortSignal | undefined;
    readonly allowLexicalFallback?: boolean | undefined;
    readonly provider: () => Promise<EmbeddingProvider | undefined>;
    readonly fingerprint: (provider: EmbeddingProvider) => string;
    readonly coverage: (fingerprint: string) => {
        readonly embedded: number;
        readonly pendingEmbeddings: number;
    };
}): Promise<FileQueryVector>;
export {};
