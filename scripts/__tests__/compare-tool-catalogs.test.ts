import { expect, test } from "bun:test";
import { Buffer } from "node:buffer";

const script = `${import.meta.dir}/../compare-tool-catalogs.ts`;
const empty = '{"tools":[]}';
const objectSchema = { type: "object" };
const tool = (name: string) => ({ name, inputSchema: objectSchema });

async function invoke(command: string, ...args: string[]) {
  const child = Bun.spawn(["bash", "-c", command, "fixture", process.execPath, script, ...args], {
    stdout: "pipe",
    stderr: "pipe",
  });
  const [exitCode, stdout, stderr] = await Promise.all([
    child.exited,
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
  ]);
  return { exitCode, stdout, stderr };
}

function run(before: string, after = empty, counts?: string) {
  return counts === undefined
    ? invoke('exec "$1" "$2" <(printf %s "$3") <(printf %s "$4")', before, after)
    : invoke(
        'exec "$1" "$2" <(printf %s "$3") <(printf %s "$4") <(printf %s "$5")',
        before,
        after,
        counts,
      );
}

test("reports listing bytes and sorted changes without echoing tool data", async () => {
  const before = {
    tools: [
      tool("removed_z"),
      {
        ...tool("reordered"),
        inputSchema: { type: "object", properties: { a: { type: "string", minLength: 2 } } },
        annotations: { title: "é", readOnlyHint: true },
      },
      {
        ...tool("changed"),
        description: "fixture-value-hidden",
        annotations: { readOnlyHint: true },
      },
      tool("removed_a"),
    ],
  };
  const after = {
    tools: [
      {
        ...tool("changed"),
        inputSchema: { ...objectSchema, required: ["fixture-value-hidden"] },
        outputSchema: objectSchema,
        description: "Deprecated fixture-value-hidden",
        annotations: { readOnlyHint: false },
      },
      tool("added_z"),
      tool("added_a"),
      {
        ...tool("reordered"),
        inputSchema: { properties: { a: { minLength: 2, type: "string" } }, type: "object" },
        annotations: { readOnlyHint: true, title: "é" },
      },
    ],
  };
  const result = await run(JSON.stringify(before, null, 2), JSON.stringify(after));

  expect(result.exitCode).toBe(0);
  expect(result.stderr).toBe("");
  expect(result.stdout).not.toContain("fixture-value-hidden");
  expect(JSON.parse(result.stdout)).toEqual({
    status: "ok",
    before: { tools: 4, serializedToolBytes: Buffer.byteLength(JSON.stringify(before.tools)) },
    after: { tools: 4, serializedToolBytes: Buffer.byteLength(JSON.stringify(after.tools)) },
    added: ["added_a", "added_z"],
    removed: ["removed_a", "removed_z"],
    changed: [
      { name: "changed", fields: ["inputSchema", "outputSchema", "description", "annotations"] },
    ],
  });
});

const arrayOutput = { type: "array", items: { type: "string" } };
const primitiveOutput = { type: "boolean" };
const combinatorOutput = { anyOf: [primitiveOutput, arrayOutput] };

function withOutput(name: string, outputSchema?: unknown): string {
  return JSON.stringify({ tools: [{ ...tool(name), outputSchema }] });
}

test("reports array-to-primitive schema change as outputSchema only", async () => {
  const result = await run(
    withOutput("lookup", arrayOutput),
    withOutput("lookup", primitiveOutput),
  );

  expect(result.exitCode).toBe(0);
  expect(result.stderr).toBe("");
  expect(JSON.parse(result.stdout).changed).toEqual([{ name: "lookup", fields: ["outputSchema"] }]);
});

test("reports adding a typeless output schema to a tool with no output schema", async () => {
  const result = await run(withOutput("lookup"), withOutput("lookup", combinatorOutput));

  expect(result.exitCode).toBe(0);
  expect(JSON.parse(result.stdout).changed).toEqual([{ name: "lookup", fields: ["outputSchema"] }]);
});

test("accepts a modern output schema with a dialect and multiple root types", async () => {
  const snapshot = withOutput("lookup", {
    $schema: "https://json-schema.org/draft/2020-12/schema",
    type: ["string", "null"],
  });
  const result = await run(snapshot, snapshot);

  expect(result.exitCode).toBe(0);
  expect(JSON.parse(result.stdout).changed).toEqual([]);
});

for (const [label, schema] of Object.entries({
  null: null,
  array: ["fixture-value-hidden"],
  string: "fixture-value-hidden",
  boolean: false,
  dialect: { ...objectSchema, $schema: ["fixture-value-hidden"] },
})) {
  test(`rejects malformed output schema: ${label}`, async () => {
    const result = await run(withOutput("lookup"), withOutput("lookup", schema));

    expect(result.exitCode).toBe(1);
    expect(result.stdout).toBe("");
    expect(JSON.parse(result.stderr)).toEqual({
      status: "error",
      code: "INVALID_CATALOG",
      input: "after",
      field: "outputSchema",
    });
  });
}

for (const [label, inputSchema] of Object.entries({
  array: arrayOutput,
  typeless: combinatorOutput,
})) {
  test(`still rejects input schema without root type object: ${label}`, async () => {
    const result = await run(JSON.stringify({ tools: [{ name: "lookup", inputSchema }] }));

    expect(result.exitCode).toBe(1);
    expect(JSON.parse(result.stderr)).toEqual({
      status: "error",
      code: "INVALID_CATALOG",
      input: "before",
      field: "inputSchema",
    });
  });
}

test("distinguishes explicit zeros, unreported tools, unknown counts, and used removals", async () => {
  const before = JSON.stringify({ tools: [tool("old"), tool("same"), tool("zero")] });
  const after = JSON.stringify({ tools: [tool("same"), tool("new"), tool("zero")] });
  const result = await run(before, after, '{"old":2,"zero":0,"unknown_fixture_name":5}');

  expect(result.exitCode).toBe(0);
  expect(result.stdout).not.toContain("unknown_fixture_name");
  expect(JSON.parse(result.stdout).usage).toEqual({
    providedTools: 3,
    totalCalls: 7,
    unknownTools: 1,
    observedZero: ["zero"],
    unreported: ["new", "same"],
    usedRemoved: ["old"],
  });
});

test("accepts exact integers written with decimal points, exponents, or signed zero", async () => {
  const result = await run(empty, empty, '{"one":1.0,"two":2e0,"hundred":0.01e4,"zero":-0}');

  expect(result.exitCode).toBe(0);
  expect(JSON.parse(result.stdout).usage).toMatchObject({ providedTools: 4, totalCalls: 103 });
});

test.each([
  ['{"tools":[],"nextCursor":"fixture-value-hidden"}', "INCOMPLETE_CATALOG", "nextCursor"],
  ['{"tools":[],"nextCursor":null}', "INCOMPLETE_CATALOG", "nextCursor"],
  [JSON.stringify({ tools: [tool("same"), tool("same")] }), "DUPLICATE_TOOL", "name"],
  ['{"tools":[{"name":"fixture-value-hidden"}]}', "INVALID_CATALOG", "inputSchema"],
  ['{"tools":[{"name":"bad name","inputSchema":{"type":"object"}}]}', "INVALID_CATALOG", "name"],
  ['{"tools":[{"name":"bad\\n","inputSchema":{"type":"object"}}]}', "INVALID_CATALOG", "name"],
  ['{"tools":false}', "INVALID_CATALOG", "tools"],
  ['{"tools":[],"to\\u006fls":[]}', "DUPLICATE_JSON_KEY", undefined],
  [`{"tools":[],"extension":${"[".repeat(64)}0${"]".repeat(64)}}`, "INPUT_TOO_DEEP", undefined],
  [
    '{"tools":[{"name":"safe","inputSchema":{"type":"object"},"annotations":{"readOnlyHint":0}}]}',
    "INVALID_CATALOG",
    "annotations",
  ],
  ["not-json-fixture-value-hidden", "INVALID_JSON", undefined],
])("rejects a bad catalog with code %s / %s", async (fixture, code, field) => {
  const result = await run(empty, fixture);

  expect(result.exitCode).toBe(1);
  expect(result.stdout).toBe("");
  expect(result.stderr).not.toContain("fixture-value-hidden");
  expect(JSON.parse(result.stderr)).toEqual({ status: "error", code, input: "after", field });
});

test.each([
  ['{"fixture-value-hidden":-1}', "INVALID_COUNTS"],
  ['{"fixture-value-hidden":9007199254740992}', "INVALID_COUNTS"],
  ['{"fixture-value-hidden":9007199254740991.1}', "INVALID_COUNTS"],
  ['{"fixture-value-hidden":1e-500}', "INVALID_COUNTS"],
  ['{"fixture-value-hidden":"secret-value"}', "INVALID_COUNTS"],
  ['{"fixture-value-hidden":2,"fixture-value-hidde\\u006e":1}', "DUPLICATE_COUNT"],
  ['{"old":9007199254740991,"another":1}', "COUNT_TOTAL_OVERFLOW"],
])("rejects bad counts with code %s / %s", async (fixture, code) => {
  const result = await run(empty, empty, fixture);

  expect(result.exitCode).toBe(1);
  expect(result.stdout).toBe("");
  expect(result.stderr).not.toContain("fixture-value-hidden");
  expect(result.stderr).not.toContain("secret-value");
  expect(JSON.parse(result.stderr)).toEqual({ status: "error", code, input: "counts" });
});

test("rejects oversized input before trying to parse it", async () => {
  const result = await invoke('exec "$1" "$2" /dev/zero <(printf %s "$3")', empty);

  expect(result.exitCode).toBe(1);
  expect(result.stdout).toBe("");
  expect(JSON.parse(result.stderr)).toEqual({
    status: "error",
    code: "INPUT_TOO_LARGE",
    input: "before",
  });
});

test("reports CLI usage without echoing paths or arguments", async () => {
  const result = await invoke('exec "$1" "$2" fixture-value-hidden');

  expect(result.exitCode).toBe(2);
  expect(result.stdout).toBe("");
  expect(JSON.parse(result.stderr)).toEqual({ status: "error", code: "USAGE" });
});

test("reports an unreadable input without echoing its path", async () => {
  const result = await invoke(
    'exec "$1" "$2" /fixture-value-hidden/missing <(printf %s "$3")',
    empty,
  );

  expect(result.exitCode).toBe(1);
  expect(result.stdout).toBe("");
  expect(JSON.parse(result.stderr)).toEqual({
    status: "error",
    code: "READ_FAILED",
    input: "before",
  });
});
