import { describe, expect, test } from "bun:test";
import { join } from "node:path";
import { FrameworkError } from "../../../lib/errors.js";
import {
  createLocalMemoryReranker,
  createLocalMemoryRerankerWithLoader,
  MAX_RERANK_PASSAGE_CHARS,
  MAX_RERANK_PASSAGES,
  MAX_RERANK_QUERY_CHARS,
} from "../rerank.js";

const modelPath = import.meta.dir;
const missingPath = join(import.meta.path, "missing-model");
const passages = ["first", "<literal> & untrusted", "same", "same", "5", "6", "7", "8", "9"];

function fixture(
  overrides: {
    readonly run?: (count: number) => Promise<unknown>;
    readonly dispose?: () => Promise<void>;
  } = {},
) {
  const calls: string[] = [];
  const loads: unknown[] = [];
  const pairs: unknown[] = [];
  const loader = async () => {
    calls.push("import");
    return {
      AutoTokenizer: {
        async from_pretrained(path: string, options: unknown) {
          calls.push("tokenizer");
          loads.push({ path, options });
          return (queries: string[], options: unknown) => {
            pairs.push({ queries, options });
            return { input_ids: { ort_tensor: queries.length } };
          };
        },
      },
      AutoModelForSequenceClassification: {
        async from_pretrained(path: string, options: unknown) {
          calls.push("model");
          loads.push({ path, options });
          return {
            sessions: {
              model: {
                inputNames: ["input_ids"],
                async run(feeds: { readonly input_ids?: number }, outputs: readonly string[]) {
                  calls.push("run");
                  expect(outputs).toEqual(["logits"]);
                  const count = feeds.input_ids ?? 0;
                  if (overrides.run) return overrides.run(count);
                  return {
                    logits: {
                      dims: [count, 1],
                      data: Float32Array.from({ length: count }, (_, index) => index - 2),
                    },
                  };
                },
              },
            },
            async dispose() {
              calls.push("dispose");
              await overrides.dispose?.();
            },
          };
        },
      },
    };
  };
  return { calls, loads, loader, pairs };
}

async function expectUnavailable(result: Promise<readonly number[]>) {
  const error: unknown = await result.catch((failure: unknown) => failure);
  expect(error).toBeInstanceOf(FrameworkError);
  expect(error).toMatchObject({
    code: "RERANK_UNAVAILABLE",
    message: "Search reranker is unavailable.",
    details: {},
  });
  expect(error).not.toHaveProperty("cause");
}

describe("local memory reranker", () => {
  test("uses paired, ordered batches and returns raw logits", async () => {
    const backend = fixture();
    const rerank = createLocalMemoryRerankerWithLoader(modelPath, backend.loader);
    expect(backend.calls).toEqual([]);
    const query = "<query> literal & untrusted";
    expect(await rerank(query, passages)).toEqual([-2, -1, 0, 1, 2, 3, 4, 5, -2]);
    expect(backend.loads).toEqual([
      { path: modelPath, options: { local_files_only: true, cache_dir: modelPath } },
      {
        path: modelPath,
        options: {
          local_files_only: true,
          cache_dir: modelPath,
          device: "cpu",
          dtype: "fp32",
          use_external_data_format: false,
          session_options: { logSeverityLevel: 4 },
        },
      },
    ]);
    expect(backend.pairs).toEqual(
      [passages.slice(0, 8), passages.slice(8)].map((batch) => ({
        queries: batch.map(() => query),
        options: { text_pair: batch, padding: true, truncation: true, max_length: 512 },
      })),
    );
    expect(backend.calls).toEqual(["import", "tokenizer", "model", "run", "run", "dispose"]);
  });

  test("caps text before tokenization and rejects excess candidates before loading", async () => {
    const backend = fixture();
    const rerank = createLocalMemoryRerankerWithLoader(modelPath, backend.loader);
    const overflow = Array.from({ length: MAX_RERANK_PASSAGES + 1 }, () => "text");
    await expectUnavailable(rerank("query", overflow));
    expect(backend.calls).toEqual([]);
    const query = "a".repeat(MAX_RERANK_QUERY_CHARS);
    const passage = "b".repeat(MAX_RERANK_PASSAGE_CHARS);
    expect(await rerank(`${query} overflow`, [`${passage} overflow`])).toEqual([-2]);
    expect(backend.pairs).toEqual([
      {
        queries: [query],
        options: { text_pair: [passage], padding: true, truncation: true, max_length: 512 },
      },
    ]);
  });

  test("does not load for empty or already cancelled requests", async () => {
    const backend = fixture();
    const rerank = createLocalMemoryRerankerWithLoader(missingPath, backend.loader);
    expect(await rerank("query", [])).toEqual([]);
    const reason = new Error("stopped");
    await expect(rerank("query", ["text"], AbortSignal.abort(reason))).rejects.toBe(reason);
    expect(backend.calls).toEqual([]);
  });

  test("rejects remote or missing paths and a directory without a model bundle", async () => {
    const backend = fixture();
    for (const path of ["owner/model", "https://example.invalid/model", missingPath]) {
      await expectUnavailable(
        createLocalMemoryRerankerWithLoader(path, backend.loader)("query", ["text"]),
      );
    }
    expect(backend.calls).toEqual([]);
    await expectUnavailable(createLocalMemoryReranker(modelPath)("query", ["text"]));
  });

  test.each([
    { dims: [2, 2], data: [0, 1, 1, 0] },
    { dims: [1, 1], data: [0] },
    { dims: [2, 1], data: [0, 1, 2] },
    { dims: [2, 1], data: [0, Number.NaN] },
    { dims: [2, 1], data: [0, Number.POSITIVE_INFINITY] },
    { dims: [2, 1], data: [0, "1"] },
  ])("rejects incompatible logits and releases the model (%p)", async (logits) => {
    const backend = fixture({ run: async () => ({ logits }) });
    const rerank = createLocalMemoryRerankerWithLoader(modelPath, backend.loader);
    await expectUnavailable(rerank("query", passages.slice(0, 2)));
    expect(backend.calls.at(-1)).toBe("dispose");
  });

  test("redacts load, inference and cleanup failures", async () => {
    const sensitive = new Error(`${modelPath}: private query / private passage`);
    const fail = async () => {
      throw sensitive;
    };
    await expectUnavailable(
      createLocalMemoryRerankerWithLoader(modelPath, fail)("private query", ["private passage"]),
    );
    for (const backend of [fixture({ run: fail, dispose: fail }), fixture({ dispose: fail })]) {
      await expectUnavailable(
        createLocalMemoryRerankerWithLoader(modelPath, backend.loader)("private query", [
          "private passage",
        ]),
      );
      expect(backend.calls.at(-1)).toBe("dispose");
    }
  });

  test("preserves cancellation after inference, cleans up and skips later batches", async () => {
    const controller = new AbortController();
    const reason = new Error("stopped during inference");
    const backend = fixture({
      run: async () => {
        controller.abort(reason);
        throw new Error("native failure after cancellation");
      },
      dispose: async () => {
        throw new Error("cleanup failure after cancellation");
      },
    });
    const rerank = createLocalMemoryRerankerWithLoader(modelPath, backend.loader);
    await expect(rerank("query", passages, controller.signal)).rejects.toBe(reason);
    expect(backend.calls).toEqual(["import", "tokenizer", "model", "run", "dispose"]);
  });
});
