import assert from "node:assert/strict";
import { after, test } from "node:test";
import type { ViewFilter } from "../contracts.js";
import {
  compileViewSourceBody,
  compileViewSources,
  createGraphQuerySnapshot,
  graphQueryEngine,
  graphQueryLimits,
} from "../graph-query.js";
import { parseQueryData, stringifyQueryData } from "../query-codec.js";
import { createQueryRunner } from "../query-runner.js";
import { graphQueryFixture, graphQueryParityCases } from "./graph-query-fixtures.js";

const { document, profile, snapshot } = graphQueryFixture();
const runner = createQueryRunner();
after(() => runner.dispose());
const run = (expression: string, resultKind: "selection" | "json" = "selection") =>
  runner.run(snapshot, { expression, resultKind });

test("actual pinned jq executes reduction, streams, false/null, nested objects and parameters", async () => {
  const result = await runner.run(snapshot, {
    expression: "false, null, empty, (reduce range(1;5) as $n (0; . + $n)), $params",
    resultKind: "json",
    parameters: { nested: { enabled: false }, tags: ["a", "b"] },
  });
  assert.deepEqual(result.values, [
    false,
    null,
    10,
    { nested: { enabled: false }, tags: ["a", "b"] },
  ]);
  assert.deepEqual(result.diagnostics.engine, graphQueryEngine);
  assert.match(result.diagnostics.inputChecksum, /^[a-f0-9]{64}$/);
});

test("canonical view projection returns semantic IDs once and retains all structured attributes", () => {
  const view = createGraphQuerySnapshot(document, profile, "main", snapshot.context);
  assert.deepEqual(
    view.nodes.map((node) => node.id),
    ["a", "b"],
  );
  assert.deepEqual(
    view.edges.map((edge) => edge.id),
    ["ab"],
  );
  assert.deepEqual(view.nodes[0].metadata["risk.score"], null);
  assert.equal(view.nodes[0].tags.environment, "production");
  assert.deepEqual(view.nodes[0].flex, document.entities.a.flex);
});

test("node intersection and edge post-filter execute as one jq source", async () => {
  const query = graphQueryParityCases(profile).find(
    (item) => item.name === "source intersection",
  )!.request;
  assert.deepEqual((await runner.run(snapshot, query)).selection, {
    nodeIds: ["a", "b"],
    edgeIds: ["ab"],
    contextNodeIds: [],
  });
});

test("source union never synthesizes edges between independently selected nodes", async () => {
  const query = graphQueryParityCases(profile).find(
    (item) => item.name === "independent source union",
  )!.request;
  assert.deepEqual((await runner.run(snapshot, query)).selection, {
    nodeIds: ["a", "b"],
    edgeIds: [],
    contextNodeIds: [],
  });
  assert.deepEqual((await run(compileViewSources(profile, []))).selection, {
    nodeIds: [],
    edgeIds: [],
    contextNodeIds: [],
  });
  assert.deepEqual(
    (await run(compileViewSources(profile, [{ id: "disabled", enabled: false }]))).selection,
    { nodeIds: [], edgeIds: [], contextNodeIds: [] },
  );
});

test("custom expressions remain within their source view-type scope", async () => {
  await assert.rejects(
    run(
      compileViewSources(profile, [
        { id: "escape", viewTypeId: "topics", expression: '{nodeIds:["d"],edgeIds:[]}' },
      ]),
    ),
    { code: "QUERY_RUNTIME_ERROR" },
  );
  await assert.rejects(
    run(
      compileViewSources(profile, [
        { id: "escape", viewTypeId: "topics", expression: '{nodeIds:[],edgeIds:["ad"]}' },
      ]),
    ),
    { code: "QUERY_RUNTIME_ERROR" },
  );
  const body = compileViewSourceBody({ id: "builder" });
  const result = await run(compileViewSources(profile, [{ id: "wide", expression: body }]));
  assert.deepEqual(result.selection?.nodeIds, ["a", "b", "c", "d"]);
});

test("source expression limits leave headroom for wrappers and bound the combined program", async () => {
  const expression = '{nodeIds:["a"],edgeIds:[]}'.padEnd(
    graphQueryLimits.sourceExpressionCharacters,
    " ",
  );
  const sources = [
    { id: "large", expression },
    { id: "second", expression },
  ];
  assert.deepEqual((await run(compileViewSources(profile, sources))).selection?.nodeIds, ["a"]);
  assert.throws(
    () =>
      compileViewSources(
        profile,
        Array.from({ length: 32 }, (_, index) => ({ id: `large-${index}`, expression })),
      ),
    { code: "QUERY_EXPRESSION_LIMIT" },
  );
});

test("authored jq comments survive generated wrappers and syntax diagnostics stay focused", async () => {
  assert.deepEqual(
    (
      await run(
        compileViewSources(profile, [
          {
            id: "comments",
            expression: '# source rule\n{nodeIds:["a"],edgeIds:[]} # trailing comment',
          },
        ]),
      )
    ).selection?.nodeIds,
    ["a"],
  );
  assert.deepEqual(
    (
      await run(
        compileViewSources(profile, [
          {
            id: "predicate-comment",
            nodeFilters: [
              { field: "expression", operator: "matches", value: '.id == "a" # predicate comment' },
            ],
          },
        ]),
      )
    ).selection?.nodeIds,
    ["a"],
  );
  const large = {
    ...profile,
    nodeTypes: Array.from({ length: 1000 }, (_, index) => ({
      ...profile.nodeTypes[0],
      id: `node-type-${index}-${"x".repeat(80)}`,
    })),
  };
  await assert.rejects(
    run(compileViewSources(large, [{ id: "bad-syntax", expression: "{nodeIds: [}" }])),
    (error: unknown) => {
      assert.equal((error as { code: string }).code, "QUERY_SYNTAX_ERROR");
      assert.match((error as Error).message, /syntax error/);
      assert.ok((error as Error).message.length < 2048);
      return true;
    },
  );
});

test("card predicate conditions apply to the same card instance", async () => {
  const query = graphQueryParityCases(profile).find(
    (item) => item.name === "typed card predicate",
  )!.request;
  assert.deepEqual((await runner.run(snapshot, query)).selection?.nodeIds, ["a"]);
});

test("missing, null, false, zero, arrays, regex and exact dotted keys have distinct semantics", async () => {
  for (const [filter, ids] of [
    [{ field: "metadata", path: ["risk.score"], operator: "equals", value: null }, ["a"]],
    [{ field: "metadata", path: ["risk.score"], operator: "notExists" }, ["b", "c", "d"]],
    [{ field: "metadata", path: ["enabled"], operator: "equals", value: false }, ["a"]],
    [{ field: "metadata", path: ["zero"], operator: "equals", value: 0 }, ["a"]],
    [{ field: "metadata", path: ["labels"], operator: "contains", value: "customer" }, ["a"]],
    [{ field: "metadata", path: ["labels", "0"], operator: "equals", value: "hot" }, ["a"]],
    [{ field: "metadata", path: ["labels", "9"], operator: "exists" }, []],
    [{ field: "flex", path: ["0", "card", "score"], operator: "gte", value: 3 }, ["a", "c"]],
    [{ field: "title", operator: "matches", value: "^über", caseSensitive: false }, ["c"]],
  ] as const) {
    const source = { id: "condition", nodeFilters: [structuredClone(filter)] };
    assert.deepEqual(
      (
        await run(
          compileViewSources(profile, [
            { ...source, nodeFilters: source.nodeFilters as unknown as ViewFilter[] },
          ]),
        )
      ).selection?.nodeIds,
      [...ids],
    );
  }
});

test("quick text uses jq Unicode matching and safely quotes regex metacharacters", async () => {
  assert.deepEqual(
    (await run(compileViewSources(profile, [], { empty: "all", quick: { text: "über ПРОВЕРКА" } })))
      .selection?.nodeIds,
    ["c"],
  );
  assert.deepEqual(
    (await run(compileViewSources(profile, [], { empty: "all", quick: { text: ".*" } }))).selection,
    { nodeIds: [], edgeIds: [], contextNodeIds: [] },
  );
  const literal = '"; error("injected") #';
  assert.deepEqual(
    (
      await run(
        compileViewSources(profile, [
          { id: "literal", nodeFilters: [{ field: "title", operator: "equals", value: literal }] },
        ]),
      )
    ).selection?.nodeIds,
    [],
  );
});

test("empty/multiple/foreign selections and partial failures never become membership", async () => {
  for (const expression of [
    "empty",
    "null",
    "false",
    "{nodeIds:[],edgeIds:[]},{nodeIds:[],edgeIds:[]}",
    '{nodeIds:["foreign"],edgeIds:[]}',
    "{nodeIds:[],edgeIds:[],extra:true}",
  ])
    await assert.rejects(run(expression), { code: "QUERY_RESULT_INVALID" });
  await assert.rejects(run('{nodeIds:[],edgeIds:[]}, error("no partial result")'), {
    code: "QUERY_RUNTIME_ERROR",
  });
  await assert.rejects(run(".nodes | ["), { code: "QUERY_SYNTAX_ERROR" });
  await assert.rejects(
    run(
      compileViewSources(profile, [
        {
          id: "bad-predicate",
          nodeFilters: [{ field: "expression", operator: "matches", value: '"truthy"' }],
        },
      ]),
    ),
    { code: "QUERY_RUNTIME_ERROR" },
  );
});

test("edge-only queries add endpoint context without selecting additional edges", async () => {
  assert.deepEqual((await run('{nodeIds:[],edgeIds:["bc","bc"]}')).selection, {
    nodeIds: [],
    edgeIds: ["bc"],
    contextNodeIds: ["b", "c"],
  });
});

test("clock, environment, UTC date functions and virtual input behave deterministically", async () => {
  const result = await run(
    '[now, $context.now, env, (0 | localtime), (0 | strflocaltime("%Y-%m-%d")), input_filename]',
    "json",
  );
  assert.deepEqual(result.values, [
    [
      snapshot.context.now,
      snapshot.context.now,
      {},
      [1970, 0, 1, 0, 0, 0, 4, 0],
      "1970-01-01",
      "/dev/stdin",
    ],
  ]);
  await assert.rejects(run('include "missing-module"; .', "json"), { code: "QUERY_SYNTAX_ERROR" });
});

test("stdout budget stops collection and the runner recovers with a fresh worker", async () => {
  await assert.rejects(run('"x" * 9000000', "json"), { code: "QUERY_OUTPUT_LIMIT" });
  assert.deepEqual((await run("42", "json")).values, [42]);
});

test("stderr and stream result count limits stop unbounded output", async () => {
  await assert.rejects(run("range(0;250001)", "json"), { code: "QUERY_RESULT_LIMIT" });
  await assert.rejects(run('("x" * 40000) | debug', "json"), { code: "QUERY_DIAGNOSTIC_LIMIT" });
  assert.deepEqual((await run("false", "json")).values, [false]);
});

test("successful jq diagnostics are retained and logged with query and model identity", async () => {
  const messages: unknown[][] = [],
    previous = console.warn;
  console.warn = (...message) => {
    messages.push(message);
  };
  try {
    const result = await run("42 | debug", "json");
    assert.deepEqual(result.values, [42]);
    assert.equal(result.diagnostics.warnings.length, 1);
    assert.equal(messages.length, 1);
    const context = messages[0][1] as {
      queryId: string;
      modelId: string;
      inputChecksum: string;
      warning: string;
    };
    assert.equal(context.queryId, result.diagnostics.queryId);
    assert.equal(context.modelId, snapshot.model.id);
    assert.equal(context.inputChecksum, result.diagnostics.inputChecksum);
    assert.match(context.warning, /DEBUG/);
  } finally {
    console.warn = previous;
  }
});

test("running cancellation and timeout terminate Wasm and do not poison later work", async () => {
  const controller = new AbortController();
  await assert.rejects(
    runner.run(
      snapshot,
      { expression: "def loop: loop; loop", resultKind: "json" },
      {
        signal: controller.signal,
        onProgress(stage) {
          if (stage === "evaluating") setTimeout(() => controller.abort(), 5);
        },
      },
    ),
    { name: "AbortError", code: "QUERY_CANCELLED" },
  );
  await run("1", "json");
  await assert.rejects(
    runner.run(
      snapshot,
      { expression: "def loop: loop; loop", resultKind: "json" },
      { timeoutMs: 25 },
    ),
    { code: "QUERY_TIMEOUT" },
  );
  assert.deepEqual((await run("2", "json")).values, [2]);
});

test("queued cancellation leaves the active query and following work intact", async () => {
  const controller = new AbortController();
  const first = run("[range(0;1000)] | length", "json");
  const second = runner.run(
    snapshot,
    { expression: 'error("must not run")', resultKind: "json" },
    { signal: controller.signal },
  );
  controller.abort();
  await assert.rejects(second, { code: "QUERY_CANCELLED" });
  assert.deepEqual((await first).values, [1000]);
});

test("a failing progress observer is logged without stranding queued work", async () => {
  const messages: unknown[][] = [],
    previous = console.error;
  console.error = (...message) => {
    messages.push(message);
  };
  try {
    const result = await runner.run(
      snapshot,
      { expression: "42", resultKind: "json" },
      {
        onProgress() {
          throw new Error("Broken view observer");
        },
      },
    );
    assert.deepEqual(result.values, [42]);
    assert.ok(messages.some((message) => (message[1] as { stage: string }).stage === "queued"));
    assert.ok(messages.some((message) => (message[1] as { stage: string }).stage === "evaluating"));
    assert.deepEqual((await run("43", "json")).values, [43]);
  } finally {
    console.error = previous;
  }
});

test("JSON/YAML codecs preserve types, keys and cards and reject non-JSON YAML", () => {
  const value = {
    title: "yes",
    enabled: false,
    empty: null,
    zero: 0,
    flex: document.entities.a.flex,
  };
  assert.deepEqual(parseQueryData(stringifyQueryData(value, "yaml"), "yaml"), value);
  assert.deepEqual(parseQueryData(stringifyQueryData(value, "json"), "json"), value);
  assert.deepEqual(
    parseQueryData("__proto__: {value: ordinary data}\n", "yaml"),
    JSON.parse('{"__proto__":{"value":"ordinary data"}}'),
  );
  for (const yaml of [
    "a: 1\na: 2",
    "a: .nan",
    "a: !custom value",
    "---\na: 1\n---\nb: 2",
    "id: 9007199254740993",
    "a: &x [*x]",
  ])
    assert.throws(() => parseQueryData(yaml, "yaml"), { code: "QUERY_DATA_INVALID" });
});

test("arbitrary JSON output supports YAML formatting without changing query results", async () => {
  const request = graphQueryParityCases(profile).find(
    (item) => item.name === "YAML output and explicit parameters",
  )!.request;
  const result = await runner.run(snapshot, request);
  assert.deepEqual(parseQueryData(result.formatted!, "yaml"), result.values![0]);
});
