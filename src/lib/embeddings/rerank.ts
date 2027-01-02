import { constants } from "node:fs";
import { access, realpath, stat } from "node:fs/promises";
import { isAbsolute, join } from "node:path";
import {
  boundRerankPassage,
  boundRerankQuery,
  MAX_RERANK_PASSAGES,
  rerankUnavailable,
  type SearchReranker,
} from "../search-rerank.ts";
import { loadOnnxTransformers } from "./onnx.ts";

const MAX_TOKENS = 512;
const BATCH_SIZE = 8;
const MODEL_FILES = ["config.json", "tokenizer.json", "tokenizer_config.json", "onnx/model.onnx"];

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
  readonly session_options: { readonly logSeverityLevel: 4 };
}

type TokenizePairs = (
  queries: string[],
  options: PairOptions,
) => Readonly<Record<string, { readonly ort_tensor: unknown }>>;

interface RerankTransformers {
  readonly AutoTokenizer: {
    from_pretrained(path: string, options: LocalOptions): Promise<TokenizePairs>;
  };
  readonly AutoModelForSequenceClassification: {
    from_pretrained(
      path: string,
      options: ModelOptions,
    ): Promise<{
      readonly sessions: Readonly<Record<string, unknown>> & { readonly model?: unknown };
      dispose(): Promise<unknown>;
    }>;
  };
}

interface ClassifierSession {
  readonly inputNames: readonly string[];
  run(feeds: Readonly<Record<string, unknown>>, outputs: readonly string[]): Promise<unknown>;
}

function isClassifierSession(session: unknown): session is ClassifierSession {
  return (
    !!session &&
    typeof session === "object" &&
    "inputNames" in session &&
    Array.isArray(session.inputNames) &&
    session.inputNames.length > 0 &&
    session.inputNames.every((name: unknown) => typeof name === "string") &&
    "run" in session &&
    typeof session.run === "function"
  );
}

function readLogits(output: unknown, count: number): number[] {
  if (!output || typeof output !== "object" || !("logits" in output)) throw rerankUnavailable();
  const { logits } = output;
  if (!logits || typeof logits !== "object" || !("dims" in logits) || !("data" in logits)) {
    throw rerankUnavailable();
  }
  const { dims, data } = logits;
  if (!Array.isArray(dims) || dims.length !== 2 || dims[0] !== count || dims[1] !== 1) {
    throw rerankUnavailable();
  }
  if (
    !(Array.isArray(data) || data instanceof Float32Array || data instanceof Float64Array) ||
    data.length !== count
  ) {
    throw rerankUnavailable();
  }
  const scores: number[] = [];
  for (let index = 0; index < count; index++) {
    const score: unknown = data[index];
    if (typeof score !== "number" || !Number.isFinite(score)) throw rerankUnavailable();
    scores.push(score);
  }
  return scores;
}

async function loadLocalTransformers(
  directory: string,
  signal?: AbortSignal,
): Promise<RerankTransformers> {
  // Check the local bundle before importing the runtime, whose loader can warn with local paths.
  for (const name of MODEL_FILES) {
    signal?.throwIfAborted();
    const file = join(directory, name);
    if ((await realpath(file)) !== file || !(await stat(file)).isFile()) throw rerankUnavailable();
    await access(file, constants.R_OK);
  }
  signal?.throwIfAborted();
  const transformers = await loadOnnxTransformers();
  const { env } = transformers;
  // These caches take priority over cache_dir and aren't necessarily local to the bundle.
  if (env.useCustomCache || env.useBrowserCache || env.experimental_useCrossOriginStorage) {
    throw rerankUnavailable();
  }
  return transformers;
}

/**
 * Scores literal text pairs with one relevance logit each (higher is better).
 * Supply a trusted bundle with config.json, tokenizer.json, tokenizer_config.json,
 * and a self-contained FP32 onnx/model.onnx, all stored in the local directory.
 * Each nonempty call cold-loads and disposes its own model; no sessions are retained.
 */
export function createLocalSearchReranker(modelPath: string): SearchReranker {
  return createLocalSearchRerankerWithLoader(modelPath, loadLocalTransformers);
}

/** @internal Allows testing the production scoring path without importing native bindings. */
export function createLocalSearchRerankerWithLoader(
  modelPath: string,
  load: (directory: string, signal?: AbortSignal) => Promise<RerankTransformers>,
): SearchReranker {
  return async (query, passages, signal) => {
    signal?.throwIfAborted();
    if (passages.length === 0) return [];
    try {
      if (
        passages.length > MAX_RERANK_PASSAGES ||
        !isAbsolute(modelPath) ||
        modelPath.startsWith("\\") ||
        modelPath.startsWith("//")
      ) {
        throw rerankUnavailable();
      }
      const boundedQuery = boundRerankQuery(query);
      const boundedPassages = Array.from(passages, boundRerankPassage);
      const directory = await realpath(modelPath);
      signal?.throwIfAborted();
      if (!(await stat(directory)).isDirectory()) throw rerankUnavailable();
      signal?.throwIfAborted();
      const { AutoTokenizer, AutoModelForSequenceClassification } = await load(directory, signal);
      signal?.throwIfAborted();
      const options: LocalOptions = { local_files_only: true, cache_dir: directory };
      const tokenize = await AutoTokenizer.from_pretrained(directory, options);
      signal?.throwIfAborted();
      const model = await AutoModelForSequenceClassification.from_pretrained(directory, {
        ...options,
        device: "cpu",
        dtype: "fp32",
        use_external_data_format: false,
        session_options: { logSeverityLevel: 4 },
      });
      const scores: number[] = [];
      try {
        signal?.throwIfAborted();
        // Transformers.js 4.3.2 logs token tensors on failed forward(). Use its
        // loaded encoder session directly so inference errors cannot take that path.
        const session = model.sessions.model;
        if (!isClassifierSession(session)) throw rerankUnavailable();
        for (let offset = 0; offset < boundedPassages.length; offset += BATCH_SIZE) {
          signal?.throwIfAborted();
          const batch = boundedPassages.slice(offset, offset + BATCH_SIZE);
          const tokens = tokenize(
            batch.map(() => boundedQuery),
            {
              text_pair: batch,
              padding: true,
              truncation: true,
              max_length: MAX_TOKENS,
            },
          );
          const feeds = Object.fromEntries(
            session.inputNames.map((name) => {
              const tensor = tokens[name];
              if (!Object.hasOwn(tokens, name) || !tensor) throw rerankUnavailable();
              return [name, tensor.ort_tensor];
            }),
          );
          signal?.throwIfAborted();
          const output = await session.run(feeds, ["logits"]);
          signal?.throwIfAborted();
          scores.push(...readLogits(output, batch.length));
        }
      } finally {
        await model.dispose();
      }
      signal?.throwIfAborted();
      return scores;
    } catch {
      signal?.throwIfAborted();
      // Never expose loader or inference errors: their messages may include paths or input data.
      throw rerankUnavailable();
    }
  };
}
