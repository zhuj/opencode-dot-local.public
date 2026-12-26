import { DomainError } from "./contracts.js";
import type { GraphQueryWorkerRequest, GraphQueryWorkerResponse } from "./query-runner.js";
import { createJqEvaluator, type JqEvaluator } from "./query-runtime.js";

let evaluator: Promise<JqEvaluator> | undefined;
async function load(): Promise<JqEvaluator> {
  const bytes =
    typeof Bun === "undefined"
      ? await (async () => {
          const response = await fetch(new URL("./jq.wasm", import.meta.url));
          if (!response.ok)
            throw new DomainError(
              "QUERY_ENGINE_UNAVAILABLE",
              "Cannot load the jq engine (HTTP " +
                response.status +
                "). Rebuild or reload the editor.",
              [],
              503,
            );
          return response.arrayBuffer();
        })()
      : await (async () => {
          const sibling = Bun.file(new URL("./jq.wasm", import.meta.url));
          if (await sibling.exists()) return sibling.arrayBuffer();
          try {
            return await Bun.file(
              Bun.resolveSync("jq-wasm/jq.wasm", import.meta.dir),
            ).arrayBuffer();
          } catch {
            throw new DomainError(
              "QUERY_ENGINE_UNAVAILABLE",
              "Cannot load jq.wasm beside the query worker or from the installed jq-wasm package. Restore the distribution files or reinstall dependencies and rebuild.",
              [],
              503,
            );
          }
        })();
  return createJqEvaluator(bytes);
}

const send = (message: GraphQueryWorkerResponse) => postMessage(message);
self.onmessage = async ({ data }: MessageEvent<GraphQueryWorkerRequest>) => {
  if (!data || typeof data.id !== "number") return;
  const queryId = data.queryId;
  let engine: JqEvaluator | undefined;
  try {
    send({ id: data.id, stage: "loading" });
    evaluator ??= load();
    engine = await evaluator;
    send({ id: data.id, stage: "evaluating" });
    const result = await engine.run(data.snapshot, data.request, queryId);
    send({ id: data.id, result });
  } catch (cause) {
    const error =
      cause instanceof DomainError
        ? cause
        : new DomainError(
            "QUERY_RUNTIME_ERROR",
            cause instanceof Error ? cause.message : String(cause),
          );
    send({
      id: data.id,
      error: {
        code: error.code,
        message: error.message,
        status: error.status,
        details: error.details,
        fatal: !engine || engine.poisoned,
        queryId,
      },
    });
  }
};
