import { FrameworkError } from "../lib/errors.ts";
import type { EmbeddingProvider } from "../lib/types.ts";
import type { FileRefreshTool, FileSearchRecovery } from "./file-search-readiness.ts";

export type FileSearchDegradedReason = "EMBEDDINGS_UNAVAILABLE" | "EMBEDDING_COVERAGE_MISSING";

type FileQueryVector =
  | { readonly queryVector: Float32Array; readonly fingerprint: string }
  | { readonly degradedReason: FileSearchDegradedReason; readonly recovery?: FileSearchRecovery };

export async function fileQueryVector(options: {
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
}): Promise<FileQueryVector> {
  const unavailable = (reason: FileSearchDegradedReason): FileQueryVector => {
    const recovery: FileSearchRecovery | undefined =
      reason === "EMBEDDING_COVERAGE_MISSING"
        ? { tool: options.refreshTool, arguments: { embeddings: true } }
        : undefined;
    const hint = recovery === undefined ? {} : { recovery };
    if (options.allowLexicalFallback) return { degradedReason: reason, ...hint };
    throw new FrameworkError(
      "CAPABILITY_UNAVAILABLE",
      reason === "EMBEDDING_COVERAGE_MISSING"
        ? `No eligible documents are embedded for the current provider. Call ${options.refreshTool}({ embeddings: true }) or use full-text search.`
        : "The configured embedding provider did not supply a query vector. Use full-text search or check the embedding configuration.",
      { reason, ...hint },
    );
  };

  const provider = await options.provider();
  if (provider === undefined) return unavailable("EMBEDDINGS_UNAVAILABLE");
  const fingerprint = options.fingerprint(provider);
  const { embedded, pendingEmbeddings } = options.coverage(fingerprint);
  if (embedded === 0 && pendingEmbeddings > 0) return unavailable("EMBEDDING_COVERAGE_MISSING");

  const [vector] = await provider.embed([options.query], "query", options.signal);
  return vector === undefined
    ? unavailable("EMBEDDINGS_UNAVAILABLE")
    : { queryVector: new Float32Array(vector), fingerprint };
}
