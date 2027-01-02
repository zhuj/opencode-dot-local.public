import { type SearchReranker } from "../search-rerank.ts";
interface LocalOptions {
    readonly local_files_only: true;
    readonly cache_dir: string;
}
interface PairOptions {
    readonly text_pair: string[];
    readonly padding: true;
    readonly truncation: true;
    readonly max_length: number;
}
interface ModelOptions extends LocalOptions {
    readonly device: "cpu";
    readonly dtype: "fp32";
    readonly use_external_data_format: false;
    readonly session_options: {
        readonly logSeverityLevel: 4;
    };
}
type TokenizePairs = (queries: string[], options: PairOptions) => Readonly<Record<string, {
    readonly ort_tensor: unknown;
}>>;
interface RerankTransformers {
    readonly AutoTokenizer: {
        from_pretrained(path: string, options: LocalOptions): Promise<TokenizePairs>;
    };
    readonly AutoModelForSequenceClassification: {
        from_pretrained(path: string, options: ModelOptions): Promise<{
            readonly sessions: Readonly<Record<string, unknown>> & {
                readonly model?: unknown;
            };
            dispose(): Promise<unknown>;
        }>;
    };
}
/**
 * Scores literal text pairs with one relevance logit each (higher is better).
 * Supply a trusted bundle with config.json, tokenizer.json, tokenizer_config.json,
 * and a self-contained FP32 onnx/model.onnx, all stored in the local directory.
 * Each nonempty call cold-loads and disposes its own model; no sessions are retained.
 */
export declare function createLocalSearchReranker(modelPath: string): SearchReranker;
/** @internal Allows testing the production scoring path without importing native bindings. */
export declare function createLocalSearchRerankerWithLoader(modelPath: string, load: (directory: string, signal?: AbortSignal) => Promise<RerankTransformers>): SearchReranker;
export {};
