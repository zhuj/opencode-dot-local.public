import { Buffer } from "node:buffer";
import { open } from "node:fs/promises";

const MAX_BYTES = 4 * 1024 * 1024;
const MAX_DEPTH = 64;
const TOOL_NAME = /^[A-Za-z0-9_.-]{1,128}$/;
const COMPARED_FIELDS = ["inputSchema", "outputSchema", "description", "annotations"] as const;
const ANNOTATION_HINTS = [
  "readOnlyHint",
  "destructiveHint",
  "idempotentHint",
  "openWorldHint",
] as const;

type CatalogInput = "before" | "after";
type Input = CatalogInput | "counts";
type JsonObject = Readonly<Record<string, unknown>>;
type Field = (typeof COMPARED_FIELDS)[number] | "tools" | "nextCursor" | "name";
type ErrorCode =
  | "USAGE"
  | "READ_FAILED"
  | "INPUT_TOO_LARGE"
  | "INPUT_TOO_DEEP"
  | "INVALID_JSON"
  | "DUPLICATE_JSON_KEY"
  | "INCOMPLETE_CATALOG"
  | "INVALID_CATALOG"
  | "DUPLICATE_TOOL"
  | "INVALID_COUNTS"
  | "DUPLICATE_COUNT"
  | "COUNT_TOTAL_OVERFLOW";

class InputError extends Error {
  constructor(
    readonly code: ErrorCode,
    readonly input?: Input,
    readonly field?: Field,
  ) {
    super(code);
  }
}

function isObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function readBounded(path: string, input: Input): Promise<Buffer> {
  try {
    const file = await open(path, "r");
    try {
      const buffer = Buffer.alloc(MAX_BYTES + 1);
      let length = 0;
      while (length < buffer.length) {
        const { bytesRead } = await file.read(buffer, length, buffer.length - length, null);
        if (bytesRead === 0) return buffer.subarray(0, length);
        length += bytesRead;
      }
      throw new InputError("INPUT_TOO_LARGE", input);
    } finally {
      await file.close();
    }
  } catch (error) {
    if (error instanceof InputError) throw error;
    throw new InputError("READ_FAILED", input);
  }
}

function isExactCount(token: string): boolean {
  if (!Number.isSafeInteger(Number(token))) return false;
  const [mantissa = "", exponent = "0"] = token.replace(/^-/, "").split(/[eE]/);
  const [integer = "", fraction = ""] = mantissa.split(".");
  const digits = integer + fraction;
  let significantEnd = digits.length;
  while (digits[significantEnd - 1] === "0") significantEnd--;
  // The exponent moves the decimal point; no nonzero digit may remain to its right.
  return (
    significantEnd === 0 ||
    (!token.startsWith("-") && significantEnd <= integer.length + Number(exponent))
  );
}

// JSON.parse checks syntax. Inspect the original tokens for duplicate keys and
// count fractions or exponents that the runtime could silently round.
function validateTokens(text: string, input: Input): void {
  const containers: (Set<string> | null)[] = [];
  let previous = "";
  for (const [token] of text.matchAll(
    /"[^"\\]*(?:\\.[^"\\]*)*"|[{}[\]:]|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g,
  )) {
    switch (token) {
      case "{":
      case "[":
        containers.push(token === "{" ? new Set() : null);
        if (containers.length > MAX_DEPTH) throw new InputError("INPUT_TOO_DEEP", input);
        break;
      case "}":
      case "]":
        containers.pop();
        break;
      case ":": {
        const key: string = JSON.parse(previous); // A colon in valid JSON follows a string key.
        const keys = containers.at(-1);
        if (keys?.has(key)) {
          throw new InputError(
            input === "counts" ? "DUPLICATE_COUNT" : "DUPLICATE_JSON_KEY",
            input,
          );
        }
        keys?.add(key);
        break;
      }
      default:
        if (!token.startsWith('"')) {
          if (input === "counts") {
            if (!isExactCount(token)) throw new InputError("INVALID_COUNTS", input);
          } else if (!Number.isFinite(Number(token))) {
            throw new InputError("INVALID_JSON", input);
          }
        }
    }
    previous = token;
  }
}

async function readInput(path: string, input: Input): Promise<unknown> {
  const buffer = await readBounded(path, input);
  let text: string;
  let value: unknown;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(buffer);
    value = JSON.parse(text);
  } catch {
    throw new InputError("INVALID_JSON", input);
  }
  validateTokens(text, input);
  return value;
}

function isAnnotations(value: unknown): boolean {
  return (
    isObject(value) &&
    (!Object.hasOwn(value, "title") || typeof value.title === "string") &&
    ANNOTATION_HINTS.every(
      (hint) => !Object.hasOwn(value, hint) || typeof value[hint] === "boolean",
    )
  );
}

function catalog(value: unknown, input: CatalogInput) {
  const invalid = (field: Field): never => {
    throw new InputError("INVALID_CATALOG", input, field);
  };
  if (!isObject(value)) return invalid("tools");
  if (Object.hasOwn(value, "nextCursor"))
    throw new InputError("INCOMPLETE_CATALOG", input, "nextCursor");
  if (!Array.isArray(value.tools)) return invalid("tools");
  const tools: readonly unknown[] = value.tools;
  const byName = new Map<string, JsonObject>();
  for (const entry of tools) {
    if (!isObject(entry)) return invalid("tools");
    const { name, inputSchema, outputSchema, description, annotations } = entry;
    if (typeof name !== "string" || !TOOL_NAME.test(name)) return invalid("name");
    if (byName.has(name)) throw new InputError("DUPLICATE_TOOL", input, "name");
    if (!isObject(inputSchema) || inputSchema.type !== "object") return invalid("inputSchema");
    // SEP-2106 relaxes the advertised output type, not the wire schema object.
    if (
      outputSchema !== undefined &&
      (!isObject(outputSchema) ||
        (outputSchema.$schema !== undefined && typeof outputSchema.$schema !== "string"))
    )
      return invalid("outputSchema");
    if (description !== undefined && typeof description !== "string") return invalid("description");
    if (annotations !== undefined && !isAnnotations(annotations)) return invalid("annotations");
    byName.set(name, entry);
  }
  return {
    byName,
    totals: { tools: byName.size, serializedToolBytes: Buffer.byteLength(JSON.stringify(tools)) },
  };
}

function structurallyEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a)) {
    return (
      Array.isArray(b) &&
      a.length === b.length &&
      a.every((item: unknown, i) => structurallyEqual(item, b[i]))
    );
  }
  if (!isObject(a) || !isObject(b)) return false;
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every((key) => Object.hasOwn(b, key) && structurallyEqual(a[key], b[key]))
  );
}

function compare(before: ReturnType<typeof catalog>, after: ReturnType<typeof catalog>) {
  const beforeNames = [...before.byName.keys()].sort();
  const afterNames = [...after.byName.keys()].sort();
  const changed = beforeNames.flatMap((name) => {
    const left = before.byName.get(name);
    const right = after.byName.get(name);
    if (!left || !right) return [];
    const fields = COMPARED_FIELDS.filter((field) => !structurallyEqual(left[field], right[field]));
    return fields.length ? [{ name, fields }] : [];
  });
  return {
    status: "ok",
    before: before.totals,
    after: after.totals,
    added: afterNames.filter((name) => !before.byName.has(name)),
    removed: beforeNames.filter((name) => !after.byName.has(name)),
    changed,
  };
}

function summarizeUsage(value: unknown, names: readonly string[], removed: readonly string[]) {
  if (!isObject(value)) throw new InputError("INVALID_COUNTS", "counts");
  const counts = new Map<string, number>();
  let totalCalls = 0;
  for (const [name, count] of Object.entries(value)) {
    if (!TOOL_NAME.test(name) || typeof count !== "number") {
      throw new InputError("INVALID_COUNTS", "counts");
    }
    counts.set(name, count);
    totalCalls += count;
    if (!Number.isSafeInteger(totalCalls)) throw new InputError("COUNT_TOTAL_OVERFLOW", "counts");
  }
  return {
    providedTools: counts.size,
    totalCalls,
    unknownTools: counts.size - names.filter((name) => counts.has(name)).length,
    observedZero: names.filter((name) => counts.get(name) === 0),
    unreported: names.filter((name) => !counts.has(name)),
    usedRemoved: removed.filter((name) => (counts.get(name) ?? 0) > 0),
  };
}

async function main(args: readonly string[]): Promise<void> {
  const [beforePath, afterPath, countsPath] = args;
  if (!beforePath || !afterPath || args.length > 3) throw new InputError("USAGE");
  const before = catalog(await readInput(beforePath, "before"), "before");
  const after = catalog(await readInput(afterPath, "after"), "after");
  const report = compare(before, after);
  const usage =
    countsPath === undefined
      ? undefined
      : summarizeUsage(
          await readInput(countsPath, "counts"),
          [...new Set([...before.byName.keys(), ...after.byName.keys()])].sort(),
          report.removed,
        );
  console.log(JSON.stringify({ ...report, usage }));
}

if (import.meta.main) {
  try {
    await main(process.argv.slice(2));
  } catch (error) {
    const details =
      error instanceof InputError
        ? { code: error.code, input: error.input, field: error.field }
        : { code: "UNEXPECTED_ERROR" };
    console.error(JSON.stringify({ status: "error", ...details }));
    process.exitCode = details.code === "USAGE" ? 2 : 1;
  }
}
