import assert from "node:assert/strict";
import { after, test } from "node:test";
import {
  assertPrefillPreviewCurrent,
  assertSelectionPrefillSeeds,
  bindSelectionPrefillSeeds,
  checkedPrefillSelection,
  prefillIncludeOperations,
  prefillLimitFeedback,
  prefillSourceOperation,
  readPrefillDraft,
  requiredSelectionPrefillSeeds,
  sourcePrefillDraft,
  standalonePrefillQuery,
} from "../client/view-prefill-state.js";
import type { ModelSnapshot } from "../contracts.js";
import { applyOperations, createDocument } from "../domain.js";
import { compileViewSources, createGraphQuerySnapshot } from "../graph-query.js";
import { ProfileRegistry } from "../profiles.js";
import { createQueryRunner } from "../query-runner.js";
import type { CompiledViewPrefill } from "../view-prefill/contracts.js";
import { limits } from "../view-prefill/parameters.js";

const profile = new ProfileRegistry().get("mindmap");
const runner = createQueryRunner();
after(() => runner.dispose());

function fixture(): ModelSnapshot {
  const document = applyOperations(
    createDocument({ id: "prefill-ui", name: "Prefill UI", profileId: profile.id }, profile),
    profile,
    [
      { kind: "createEntity", entity: { id: "a", type: "topic", label: "A", properties: {} } },
      { kind: "createEntity", entity: { id: "b", type: "topic", label: "B", properties: {} } },
      {
        kind: "createRelationship",
        relationship: { id: "ab", type: "parent", sourceId: "a", targetId: "b", properties: {} },
      },
    ],
  );
  return { document, checksum: "a".repeat(64) };
}
const compiled: CompiledViewPrefill = {
  recipe: {
    id: "test.query",
    version: 1,
    systemId: "any",
    label: "Test query",
    description: "",
    parameters: [],
    stages: [],
    documentation: [],
  },
  values: { anchor: "a" },
  request: {
    expression: '{nodeIds: [$params.anchor,"b"], edgeIds: []}',
    parameters: { anchor: "a" },
    resultKind: "selection",
  },
  nodeTypes: ["topic"],
  edgeTypes: ["parent"],
};

test("query limits offer a deliberate retry using recipe metadata and keep jq internals out of the message", () => {
  const recipe = { ...compiled.recipe, parameters: limits };
  const nodes = prefillLimitFeedback(
    "jq: error (at /dev/stdin:0): Prefill node limit (100) exceeded. Narrow the query or raise the maximum.",
    recipe,
  );
  assert(nodes);
  assert.match(nodes.message, /current node limit of 100/);
  assert.doesNotMatch(nodes.message, /jq:|\/dev\/stdin/);
  assert.deepEqual(nodes.retry, {
    parameterId: "maxNodes",
    maximum: 500,
    label: "Raise node limit to 500 and preview again",
  });
  const edges = prefillLimitFeedback("Prefill relationship limit (0) exceeded.", recipe);
  assert.match(edges!.message, /current relationship limit of 0/);
  assert.deepEqual(edges!.retry, {
    parameterId: "maxEdges",
    maximum: 1000,
    label: "Raise relationship limit to 1000 and preview again",
  });
  const custom = {
    ...recipe,
    parameters: limits.map((parameter) =>
      parameter.id === "maxNodes" && parameter.kind === "integer"
        ? { ...parameter, max: 250 }
        : parameter,
    ),
  };
  assert.equal(
    prefillLimitFeedback("Prefill node limit (100) exceeded.", custom)?.retry?.maximum,
    250,
  );
});

test("hard limits and traversal limits require narrower scope instead of an ineffective increase", () => {
  const recipe = { ...compiled.recipe, parameters: limits };
  for (const [kind, bound] of [
    ["node", 500],
    ["relationship", 1000],
  ] as const) {
    const feedback = prefillLimitFeedback(`Prefill ${kind} limit (${bound}) exceeded.`, recipe);
    assert(feedback);
    assert.equal(feedback.retry, undefined);
    assert.match(feedback.message, /Narrow the query/);
  }
  const traversal = prefillLimitFeedback(
    "jq: error (at /dev/stdin:0): Prefill traversal node limit (2000) exceeded. Narrow the query.",
    recipe,
  );
  assert(traversal);
  assert.equal(traversal.retry, undefined);
  assert.match(traversal.message, /traversal limit of 2000 nodes/);
  assert.equal(
    prefillLimitFeedback("Prefill node limit (100) exceeded.", compiled.recipe)?.retry,
    undefined,
  );
  assert.equal(prefillLimitFeedback("jq: error: unknown function", recipe), undefined);
});

test("preview guards reject missing identities, incomplete endpoints and stale observations", () => {
  const snapshot = fixture();
  assert.deepEqual(
    checkedPrefillSelection(snapshot, profile, "general", compiled, {
      nodeIds: ["a", "a", "b"],
      edgeIds: ["ab"],
      contextNodeIds: [],
    }),
    { nodeIds: ["a", "b"], edgeIds: ["ab"] },
  );
  assert.throws(
    () =>
      checkedPrefillSelection(snapshot, profile, "general", compiled, {
        nodeIds: ["a"],
        edgeIds: ["ab"],
        contextNodeIds: [],
      }),
    /endpoints/,
  );
  assert.throws(
    () =>
      checkedPrefillSelection(snapshot, profile, "general", compiled, {
        nodeIds: ["missing"],
        edgeIds: [],
        contextNodeIds: [],
      }),
    /outside/,
  );
  assert.throws(
    () =>
      checkedPrefillSelection(
        snapshot,
        profile,
        "general",
        { ...compiled, edgeTypes: [] },
        { nodeIds: ["a", "b"], edgeIds: ["ab"], contextNodeIds: [] },
      ),
    /endpoints/,
  );
  assert.doesNotThrow(() => assertPrefillPreviewCurrent(snapshot, structuredClone(snapshot)));
  assert.throws(
    () => assertPrefillPreviewCurrent(snapshot, { ...snapshot, checksum: "b".repeat(64) }),
    /Preview again/,
  );
  assert.throws(
    () =>
      assertPrefillPreviewCurrent(snapshot, {
        ...snapshot,
        document: { ...snapshot.document, id: "other" },
      }),
    /Preview again/,
  );
  const optimistic = structuredClone(snapshot);
  optimistic.document.entities.a.label = "Pending edit";
  assert.throws(() => assertPrefillPreviewCurrent(snapshot, optimistic), /Preview again/);
});

test("a node-only preview cannot acquire automatic edges and repeat fill preserves occurrence geometry", () => {
  const snapshot = fixture();
  const operations = prefillIncludeOperations("filled", { nodeIds: ["a", "b"], edgeIds: [] });
  const filled = applyOperations(snapshot.document, profile, [
    { kind: "createView", viewId: "filled", name: "Filled" },
    ...operations,
  ]);
  assert.equal(Object.keys(filled.views.filled.edges).length, 0);
  assert.deepEqual(filled.entities, snapshot.document.entities);
  assert.deepEqual(filled.relationships, snapshot.document.relationships);
  const node = Object.values(filled.views.filled.nodes)[0];
  node.x = 413;
  node.y = 217;
  const repeated = applyOperations(filled, profile, operations);
  assert.deepEqual(repeated.views.filled, filled.views.filled);
  assert.deepEqual(repeated.entities, snapshot.document.entities);
});

test("a large selection crosses operation limits atomically without changing canonical objects", () => {
  const snapshot = fixture();
  for (let index = 0; index < 300; index++) {
    const id = `existing-${index}`;
    snapshot.document.entities[id] = { id, type: "topic", label: id, properties: {} };
  }
  const ids = Object.keys(snapshot.document.entities);
  const filled = applyOperations(
    snapshot.document,
    profile,
    prefillIncludeOperations("main", { nodeIds: ids, edgeIds: ["ab"] }),
  );
  assert.equal(Object.keys(filled.views.main.nodes).length, ids.length);
  assert.equal(Object.keys(filled.views.main.edges).length, 1);
  assert.deepEqual(filled.entities, snapshot.document.entities);
  assert.deepEqual(filled.relationships, snapshot.document.relationships);
});

test("copied and saved sources execute the same bound parameters and preserve existing source definitions", async () => {
  const snapshot = fixture();
  const graph = createGraphQuerySnapshot(snapshot.document, profile);
  const expected = (await runner.run(graph, compiled.request)).selection;
  const copied = await runner.run(graph, {
    expression: standalonePrefillQuery(compiled),
    resultKind: "selection",
  });
  assert.deepEqual(copied.selection, expected);
  snapshot.document.views.main.sources = [
    { id: "manual-source", expression: "{nodeIds:[],edgeIds:[]}" },
  ];
  const operation = prefillSourceOperation(snapshot, "main", "general", compiled, "source-new");
  assert.equal(operation?.kind, "setViewSources");
  if (operation?.kind !== "setViewSources") throw new Error("Expected source operation");
  assert.deepEqual(operation.sources[0], snapshot.document.views.main.sources[0]);
  const saved = await runner.run(graph, {
    expression: compileViewSources(profile, operation.sources),
    resultKind: "selection",
  });
  assert.deepEqual(saved.selection, expected);
  snapshot.document.views.main.sources = operation.sources;
  assert.equal(
    prefillSourceOperation(snapshot, "main", "general", compiled, "source-duplicate"),
    undefined,
  );
});

test("saved computed coverage reads the whole model while retaining destination output filters and duplicate detection", async () => {
  const snapshot = fixture();
  const typedProfile = {
    ...profile,
    viewTypes: [
      ...(profile.viewTypes ?? []),
      {
        id: "node-only",
        label: "Nodes without displayed links",
        nodeTypes: ["topic"],
        edgeTypes: [],
      },
    ],
  };
  const computed: CompiledViewPrefill = {
    ...compiled,
    requiresModelScope: true,
    edgeTypes: [],
    request: {
      expression:
        ". as $graph | {nodeIds: [.nodes[] | select(.id == $params.anchor) | select([$graph.edges[] | select(.sourceId == $params.anchor)] | length == 0) | .id], edgeIds: []}",
      parameters: { anchor: "a" },
      resultKind: "selection",
    },
  };
  const operation = prefillSourceOperation(snapshot, "main", "node-only", computed, "coverage");
  assert.equal(operation?.kind, "setViewSources");
  if (operation?.kind !== "setViewSources") return;
  const source = operation.sources[0];
  assert.equal(source.viewTypeId, "general");
  assert.deepEqual(source.recipe?.nodeTypeIds, ["topic"]);
  assert.deepEqual(source.recipe?.edgeTypeIds, []);
  assert.match(standalonePrefillQuery(computed), /Input scope: General/);
  const saved = await runner.run(createGraphQuerySnapshot(snapshot.document, typedProfile), {
    expression: compileViewSources(typedProfile, operation.sources),
    resultKind: "selection",
  });
  assert.deepEqual(
    saved.selection?.nodeIds,
    [],
    "A recorded parent link is still observed although the destination hides all links.",
  );
  snapshot.document.views.main.sources = operation.sources;
  assert.equal(
    prefillSourceOperation(snapshot, "main", "node-only", computed, "duplicate"),
    undefined,
  );
  assert.deepEqual(sourcePrefillDraft(source)?.edgeTypes, []);
});

test("recent drafts reject malformed storage without losing supported false/zero values", () => {
  assert.equal(readPrefillDraft(null), undefined);
  assert.equal(
    readPrefillDraft({ recipeId: "test", version: 1, values: [], nodeTypes: [], edgeTypes: [] }),
    undefined,
  );
  const value = {
    recipeId: "test",
    version: 1,
    values: { enabled: false, maximum: 0 },
    nodeTypes: ["topic"],
    edgeTypes: [],
  };
  assert.deepEqual(readPrefillDraft(value), value);
});

test("saved recipes keep structured parameters and detach safely after raw query edits", () => {
  const snapshot = fixture();
  const operation = prefillSourceOperation(snapshot, "main", "general", compiled, "saved-recipe");
  assert.equal(operation?.kind, "setViewSources");
  if (operation?.kind !== "setViewSources") return;
  const source = operation.sources[0];
  assert.deepEqual(source.recipe?.parameters, compiled.values);
  assert.deepEqual(sourcePrefillDraft(source), {
    recipeId: compiled.recipe.id,
    version: compiled.recipe.version,
    values: compiled.values,
    nodeTypes: compiled.nodeTypes,
    edgeTypes: compiled.edgeTypes,
  });
  assert.equal(
    sourcePrefillDraft({ ...source, expression: `${source.expression}\n| .` }),
    undefined,
    "Independently edited jq must not be silently rebuilt from outdated parameters.",
  );
  snapshot.document.views.main.sources = [source];
  const changed = prefillSourceOperation(
    snapshot,
    "main",
    "general",
    {
      ...compiled,
      values: { anchor: "b" },
      request: { ...compiled.request, parameters: { anchor: "b" } },
    },
    source.id,
  );
  assert.equal(changed?.kind, "setViewSources");
  if (changed?.kind !== "setViewSources") return;
  assert.equal(changed.sources.length, 1);
  assert.equal(changed.sources[0].id, source.id);
  assert.equal(sourcePrefillDraft(changed.sources[0])?.values.anchor, "b");
});

test("multi-object recipe drafts survive saved query reuse and reject non-identity array values", () => {
  const snapshot = fixture();
  const multi = {
    ...compiled,
    values: { seeds: ["a", "b"], incomingDepth: 0, outgoingDepth: 2 },
    request: {
      ...compiled.request,
      parameters: { seeds: ["a", "b"], incomingDepth: 0, outgoingDepth: 2 },
    },
  };
  const operation = prefillSourceOperation(snapshot, "main", "general", multi, "selected-objects");
  assert.equal(operation?.kind, "setViewSources");
  if (operation?.kind !== "setViewSources") return;
  const draft = sourcePrefillDraft(operation.sources[0]);
  assert.deepEqual(draft?.values.seeds, ["a", "b"]);
  assert.equal(draft?.values.incomingDepth, 0);
  assert.equal(readPrefillDraft({ ...draft, values: { seeds: ["a", { id: "b" }] } }), undefined);
  assert.equal(
    readPrefillDraft({
      ...draft,
      values: { seeds: Array.from({ length: 501 }, (_, index) => String(index)) },
    }),
    undefined,
  );
  assert.equal(readPrefillDraft({ ...draft, values: { seeds: [["a"]] } }), undefined);
});

test("selection-generated generic queries union original objects with both recent and saved query seeds without changing the draft", () => {
  const original = ["b", "a", "a"];
  for (const recipeId of ["any.expand-neighborhood", "any.connect-selected"]) {
    const multi: CompiledViewPrefill = {
      ...compiled,
      recipe: { ...compiled.recipe, id: recipeId },
      values: { seeds: ["b", "c"], incomingDepth: 0 },
    };
    const recent = readPrefillDraft({
      recipeId,
      version: 1,
      values: multi.values,
      nodeTypes: ["topic"],
      edgeTypes: [],
    });
    const operation = prefillSourceOperation(fixture(), "main", "general", multi, "reused");
    assert.equal(operation?.kind, "setViewSources");
    if (operation?.kind !== "setViewSources") return;
    const saved = sourcePrefillDraft(operation.sources[0]);
    assert(recent && saved);
    for (const draft of [recent, saved]) {
      const rebound = bindSelectionPrefillSeeds(recipeId, draft.values, original);
      assert.deepEqual(rebound, { seeds: ["a", "b", "c"], incomingDepth: 0 });
      assert.deepEqual(draft.values.seeds, ["b", "c"]);
      assert.notEqual(rebound.seeds, draft.values.seeds);
    }
    assert.deepEqual(
      bindSelectionPrefillSeeds(recipeId, { seeds: ["b", "c", "c"] }, original).seeds,
      ["a", "b", "c"],
    );
    assert.deepEqual(requiredSelectionPrefillSeeds(recipeId, original), ["a", "b"]);
  }
  assert.deepEqual(original, ["b", "a", "a"]);
});

test("generic selection guards reject removed original seeds and incomplete results before applying a preview", () => {
  for (const recipeId of ["any.expand-neighborhood", "any.connect-selected"]) {
    assert.throws(
      () => assertSelectionPrefillSeeds(recipeId, { seeds: ["a"] }, ["a", "b"]),
      /every originally selected object/,
    );
    assert.throws(
      () =>
        assertSelectionPrefillSeeds(recipeId, { seeds: ["a", "b"] }, ["a", "b"], {
          nodeIds: ["a", "c"],
          edgeIds: [],
        }),
      /missing an originally selected object/,
    );
    assert.doesNotThrow(() =>
      assertSelectionPrefillSeeds(recipeId, { seeds: ["a", "b", "c"] }, ["b", "a"], {
        nodeIds: ["c", "b", "a"],
        edgeIds: [],
      }),
    );
    const malformed = bindSelectionPrefillSeeds(recipeId, { seeds: "invalid" }, ["a", "b"]);
    assert.equal(malformed.seeds, "invalid");
    assert.throws(
      () => assertSelectionPrefillSeeds(recipeId, malformed, ["a", "b"]),
      /every originally selected object/,
    );
  }
});

test("required selection seeds do not change ordinary prefill roots or specialized single-anchor choices", () => {
  const generic = { seeds: ["b"] };
  assert.equal(bindSelectionPrefillSeeds("any.connect-selected", generic), generic);
  assert.deepEqual(requiredSelectionPrefillSeeds("any.connect-selected"), []);
  assert.doesNotThrow(() =>
    assertSelectionPrefillSeeds("any.connect-selected", generic, undefined, {
      nodeIds: ["b"],
      edgeIds: [],
    }),
  );
  const specialized = { start: "b" };
  assert.equal(
    bindSelectionPrefillSeeds("archimate.event-process", specialized, ["a"]),
    specialized,
  );
  assert.deepEqual(requiredSelectionPrefillSeeds("archimate.event-process", ["a"]), []);
  assert.doesNotThrow(() =>
    assertSelectionPrefillSeeds("archimate.event-process", specialized, ["a"], {
      nodeIds: ["b"],
      edgeIds: [],
    }),
  );
});
