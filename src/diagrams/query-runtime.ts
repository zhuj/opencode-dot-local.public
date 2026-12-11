import { type Jq, loadJq } from "jq-wasm";
import { DomainError, type JsonValue } from "./contracts.js";
import {
  type GraphQueryRequest,
  type GraphQueryResult,
  type GraphQuerySnapshot,
  graphQueryEngine,
  graphQueryLimits,
  graphQueryRequestSchema,
  validateGraphSelection,
} from "./graph-query.js";
import { cloneJsonValue } from "./json-values.js";
import { stringifyQueryData } from "./query-codec.js";
import { sha256Hex } from "./sha256.js";

const encoder = new TextEncoder();
const decoder = new TextDecoder();
export async function queryDigest(value: string | Uint8Array): Promise<string> {
  const bytes = typeof value === "string" ? encoder.encode(value) : value;
  const subtle = globalThis.crypto?.subtle;
  if (typeof subtle?.digest !== "function") return sha256Hex(bytes);
  const digest = await subtle.digest("SHA-256", bytes as Uint8Array<ArrayBuffer>);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** Deterministic serialization is also used for trace and cache keys. */
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value !== null && typeof value === "object")
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, canonical(Reflect.get(value, key))]),
    );
  return value;
}

export interface JqEvaluator {
  run(
    snapshot: GraphQuerySnapshot,
    request: GraphQueryRequest,
    queryId: string,
  ): Promise<GraphQueryResult>;
  readonly poisoned: boolean;
}
interface JqHostImports {
  d(fd: number, iov: number, count: number, written: number): number;
  f(directory: number, pathname: number, flags: number, ...rest: number[]): number;
  g(): number;
  j(): number;
  k(requested: number): boolean;
  l(count: number, bytes: number): number;
  r(time: bigint, pointer: number): void;
  s(time: bigint, pointer: number): void;
  t(pointer: number): bigint;
  u(pointer: number): bigint;
  v(timezone: number, daylight: number, standardName: number, daylightName: number): void;
}

/** Only load inside a disposable worker. The public runner supplies deadlines and cancellation. */
export async function createJqEvaluator(wasmBytes: ArrayBuffer): Promise<JqEvaluator> {
  const digest = await queryDigest(new Uint8Array(wasmBytes));
  if (digest !== graphQueryEngine.wasmSha256)
    throw new DomainError(
      "QUERY_ENGINE_MISMATCH",
      "The jq WebAssembly binary does not match the pinned engine. Reinstall dependencies and rebuild.",
      [],
      503,
    );
  const module = await WebAssembly.compile(wasmBytes);
  let memory: WebAssembly.Memory;
  let outputBytes = 0,
    diagnosticBytes = 0,
    lines = 0,
    now = 0,
    poisoned = false;
  let limitError: DomainError | undefined;
  const fail = (code: string, message: string): never => {
    poisoned = true;
    limitError = new DomainError(code, message);
    throw limitError;
  };
  const heap = () => new DataView(memory.buffer);
  const readString = (pointer: number): string => {
    const bytes = new Uint8Array(memory.buffer);
    let end = pointer;
    while (end < bytes.length && bytes[end] !== 0) end++;
    return decoder.decode(bytes.subarray(pointer, end));
  };
  let jq: Jq;
  jq = await loadJq({
    instantiateWasm(imports, onSuccess) {
      // These import names belong to the exact SHA-256 checked above (jq-wasm 3.0.0).
      // Intercept before Emscripten's byte sinks allocate. No upstream fork or post-hoc truncation.
      const host = imports.a as unknown as JqHostImports;
      for (const key of ["d", "f", "g", "j", "k", "l", "r", "s", "t", "u", "v"] as const) {
        if (typeof host[key] !== "function")
          throw new Error(`Unsupported jq Wasm host interface: ${key}`);
      }
      const write = host.d,
        open = host.f,
        resize = host.k,
        utcTime = host.r,
        timegm = host.u;
      host.d = (fd: number, iov: number, count: number, written: number) => {
        if (fd !== 1 && fd !== 2) return 8; // WASI EBADF: this service exposes only stdout/stderr.
        const view = heap();
        let bytes = 0,
          newlines = 0;
        for (let index = 0; index < count; index++) {
          const start = view.getUint32(iov + index * 8, true),
            length = view.getUint32(iov + index * 8 + 4, true);
          bytes += length;
          if (bytes > (fd === 1 ? graphQueryLimits.outputBytes : graphQueryLimits.diagnosticBytes))
            break;
          if (fd === 1)
            for (const byte of new Uint8Array(memory.buffer, start, length))
              if (byte === 10) newlines++;
        }
        if (fd === 1) {
          if (outputBytes + bytes > graphQueryLimits.outputBytes)
            fail(
              "QUERY_OUTPUT_LIMIT",
              "The query exceeded its 8 MiB output limit. Narrow the query.",
            );
          if (lines + newlines > graphQueryLimits.results)
            fail(
              "QUERY_RESULT_LIMIT",
              "The query produced too many output values. Narrow the query.",
            );
          outputBytes += bytes;
          lines += newlines;
        } else {
          if (diagnosticBytes + bytes > graphQueryLimits.diagnosticBytes)
            fail("QUERY_DIAGNOSTIC_LIMIT", "The query produced too many diagnostic messages.");
          diagnosticBytes += bytes;
        }
        return write(fd, iov, count, written);
      };
      host.f = (directory: number, pathname: number, flags: number, ...rest: number[]) => {
        const path = readString(pathname);
        // jq gets exactly one virtual stdin document. Imports and file reads cannot reach the host.
        if (path !== "/dev/stdin" || (flags & 3) !== 0) return -2;
        return open(directory, pathname, flags, ...rest);
      };
      host.g = () => now * 1000;
      host.j = () => 0;
      host.l = (count: number, bytes: number) => {
        const view = heap();
        view.setUint32(count, 0, true);
        view.setUint32(bytes, 0, true);
        return 0;
      };
      host.s = (time: bigint, pointer: number) => {
        utcTime(time, pointer);
        const view = heap();
        view.setInt32(pointer + 32, 0, true);
        view.setInt32(pointer + 36, 0, true);
      };
      host.t = (pointer: number) => {
        heap().setInt32(pointer + 32, 0, true);
        return timegm(pointer);
      };
      host.v = (timezone: number, daylight: number, standardName: number, daylightName: number) => {
        const view = heap();
        view.setInt32(timezone, 0, true);
        view.setInt32(daylight, 0, true);
        for (const pointer of [standardName, daylightName])
          new Uint8Array(memory.buffer, pointer, 4).set([85, 84, 67, 0]);
      };
      host.k = (requested: number) => {
        if (requested >>> 0 > graphQueryLimits.memoryBytes)
          fail(
            "QUERY_MEMORY_LIMIT",
            "The query exceeded its WebAssembly memory limit. Narrow the query.",
          );
        return resize(requested);
      };
      const instance = new WebAssembly.Instance(module, imports);
      memory = instance.exports.F as WebAssembly.Memory;
      if (!(memory instanceof WebAssembly.Memory))
        throw new Error("The jq engine did not export its expected memory.");
      onSuccess(instance, module);
    },
  });
  if (jq.version !== `jq-${graphQueryEngine.version}`)
    throw new DomainError("QUERY_ENGINE_MISMATCH", "Unexpected jq engine version.", [], 503);
  return {
    get poisoned() {
      return poisoned;
    },
    async run(snapshot, originalRequest, queryId) {
      if (poisoned)
        throw new DomainError(
          "QUERY_WORKER_STOPPED",
          "The query worker must be restarted.",
          [],
          503,
        );
      const started = performance.now();
      const parsed = graphQueryRequestSchema.safeParse(originalRequest);
      if (!parsed.success)
        throw new DomainError(
          "QUERY_INVALID",
          parsed.error.issues
            .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
            .join("; "),
        );
      const request = parsed.data;
      const context = request.context ?? snapshot.context;
      if (!context || !Number.isFinite(context.now))
        throw new DomainError(
          "QUERY_INVALID",
          "The graph snapshot needs a finite context.now timestamp.",
        );
      const input = JSON.stringify(canonical(snapshot));
      const parameters = JSON.stringify(canonical(request.parameters ?? {}));
      if (
        encoder.encode(input).byteLength + encoder.encode(parameters).byteLength >
        graphQueryLimits.inputBytes
      )
        throw new DomainError(
          "QUERY_INPUT_LIMIT",
          "The query input exceeds its 32 MiB limit. Use a smaller scope.",
        );
      const [inputChecksum, queryHash] = await Promise.all([
        queryDigest(input),
        queryDigest(JSON.stringify(canonical({ ...request, context, engine: graphQueryEngine }))),
      ]);
      outputBytes = 0;
      diagnosticBytes = 0;
      lines = 0;
      limitError = undefined;
      now = context.now;
      // Separate flags bind JSON parameters without shell evaluation or positional-argument ambiguity.
      let raw: ReturnType<Jq["raw"]>;
      try {
        raw = jq.raw(input, request.expression, [
          "-c",
          "--argjson",
          "params",
          parameters,
          "--argjson",
          "context",
          JSON.stringify(context),
        ]);
      } catch (error) {
        poisoned = true;
        if (limitError) throw limitError;
        throw error instanceof DomainError
          ? error
          : new DomainError(
              "QUERY_RUNTIME_ERROR",
              error instanceof Error ? error.message : String(error),
            );
      }
      if (raw.exitCode !== 0) {
        throw new DomainError(
          raw.exitCode === 3 ? "QUERY_SYNTAX_ERROR" : "QUERY_RUNTIME_ERROR",
          raw.stderr || `jq stopped with exit code ${raw.exitCode}.`,
        );
      }
      let values: JsonValue[];
      try {
        values = raw.stdout
          ? raw.stdout
              .split("\n")
              .filter((line) => line.trim())
              .map((line) => cloneJsonValue(JSON.parse(line)))
          : [];
      } catch (error) {
        throw new DomainError(
          "QUERY_RESULT_INVALID",
          "jq returned an invalid JSON value: " +
            (error instanceof Error ? error.message : String(error)),
        );
      }
      if (values.length > graphQueryLimits.results)
        throw new DomainError("QUERY_RESULT_LIMIT", "The query produced too many results.");
      const selection =
        (request.resultKind ?? "selection") === "selection"
          ? validateGraphSelection(values, snapshot)
          : undefined;
      const result: GraphQueryResult = {
        ...(selection ? { selection } : { values }),
        diagnostics: {
          queryId,
          engine: graphQueryEngine,
          inputChecksum,
          queryHash,
          durationMs: performance.now() - started,
          outputBytes,
          resultCount: values.length,
          nodeCount: selection?.nodeIds.length ?? 0,
          edgeCount: selection?.edgeIds.length ?? 0,
          context: { ...context },
          warnings: raw.stderr ? [raw.stderr] : [],
        },
      };
      if (request.outputFormat === "yaml")
        result.formatted = stringifyQueryData(
          selection ?? (values.length === 1 ? values[0] : values),
          "yaml",
        );
      return result;
    },
  };
}
