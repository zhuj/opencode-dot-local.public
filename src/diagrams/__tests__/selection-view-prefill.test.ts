import assert from "node:assert/strict";
import { after, test } from "node:test";
import { standalonePrefillQuery } from "../client/view-prefill-state.js";
import type { ModelDocument, Relationship, ViewSource } from "../contracts.js";
import { createDocument } from "../domain.js";
import { compileViewSource, createGraphQuerySnapshot } from "../graph-query.js";
import { planObjectMerge } from "../object-merge/index.js";
import { ProfileRegistry } from "../profiles.js";
import { createQueryRunner } from "../query-runner.js";
import { viewRecipeSchema } from "../view-evolution/schemas.js";
import { evolutionDigest } from "../view-evolution/state.js";
import {
  compileViewPrefill,
  type PrefillValues,
  prefillAnchorOptions,
  prefillDefaults,
  selectionQueryFailure,
  selectionRecipeBindings,
  selectionViewTypes,
  viewPrefillCatalog,
} from "../view-prefill/index.js";

const runner = createQueryRunner();
after(() => runner.dispose());
const profile = new ProfileRegistry().get("archimate4");
function fixture(
  ids: string[],
  links: [string, string, string, string?][],
  types: Record<string, string> = {},
): ModelDocument {
  return {
    ...createDocument({ id: "selected-view", name: "Selected view" }, profile),
    entities: Object.fromEntries(
      ids.map((id) => [id, { id, type: types[id] ?? "process", label: "Object", properties: {} }]),
    ),
    relationships: Object.fromEntries(
      links.map(([id, sourceId, targetId, type]) => [
        id,
        {
          id,
          type: type ?? "triggering",
          sourceId,
          targetId,
          properties: {},
        } satisfies Relationship,
      ]),
    ),
  };
}
async function run(
  document: ModelDocument,
  recipe: string,
  values: PrefillValues,
  types?: { nodeTypes?: string[]; edgeTypes?: string[] },
  viewType = "general",
) {
  const compiled = compileViewPrefill(document, profile, viewType, recipe, values, types);
  const result = await runner.run(createGraphQuerySnapshot(document, profile), compiled.request);
  return { compiled, selection: result.selection! };
}
const neighborhood = "any.expand-neighborhood",
  connect = "any.connect-selected";

test("selection destinations use actual type allowlists and recipe bindings require compatible selected anchors", () => {
  const document = fixture(["event", "process", "app"], [], {
    event: "event",
    app: "applicationComponent",
  });
  const choices = selectionViewTypes(document, profile, ["event", "app"]);
  assert(choices.find((type) => type.id === "general")?.compatible);
  assert.equal(choices.find((type) => type.id === "process")?.compatible, false);
  assert.deepEqual(choices.find((type) => type.id === "process")?.incompatibleSeedIds, ["app"]);
  const single = selectionRecipeBindings(document, profile, "process", ["event"]);
  assert(single.some((binding) => binding.recipe.id === neighborhood));
  assert(single.some((binding) => binding.recipe.id === connect));
  assert.equal(
    single.find((binding) => binding.recipe.id === "archimate.event-process")?.values.start,
    "event",
  );
  const ambiguous = selectionRecipeBindings(document, profile, "process", [
    "event",
    "process",
  ]).find((binding) => binding.recipe.id === "archimate.event-process")!;
  assert.equal(ambiguous.requiresChoice, true);
  assert.equal(ambiguous.values.start, "");
  assert.deepEqual(ambiguous.bindings[0]?.candidateIds, ["event", "process"]);
  assert.deepEqual(selectionRecipeBindings(document, profile, "process", ["event", "app"]), []);
  assert.throws(() => selectionViewTypes(document, profile, ["removed"]), /no longer available/);
});

test("generic queries have independent declarative dialogs, cloned seed defaults and type-aware multi-object choices", () => {
  const document = fixture(["p", "app"], [], { app: "applicationComponent" });
  const recipe = viewPrefillCatalog.find((recipe) => recipe.id === neighborhood)!;
  const first = prefillDefaults(recipe);
  (first.seeds as string[]).push("p");
  assert.deepEqual(prefillDefaults(recipe).seeds, []);
  const parameter = recipe.parameters.find((parameter) => parameter.id === "seeds")!;
  assert.equal(parameter.kind, "nodes");
  assert.deepEqual(
    prefillAnchorOptions(document, profile, "process", parameter).map((option) => option.id),
    ["p"],
  );
  assert.throws(
    () => compileViewPrefill(document, profile, "general", neighborhood, { seeds: ["p", "p"] }),
    /each existing object once/,
  );
  assert.throws(
    () => compileViewPrefill(document, profile, "process", neighborhood, { seeds: ["app"] }),
    /incompatible/,
  );
});

test("incoming and outgoing depths expand independently and never turn side context into an alternating frontier", async () => {
  const document = fixture(
    ["seed", "up1", "up2", "down1", "down2", "side"],
    [
      ["up2-up1", "up2", "up1"],
      ["up1-seed", "up1", "seed"],
      ["seed-down1", "seed", "down1"],
      ["down1-down2", "down1", "down2"],
      ["up1-side", "up1", "side"],
      ["side-down1", "side", "down1"],
    ],
  );
  const { selection } = await run(document, neighborhood, {
    seeds: ["seed"],
    incomingDepth: 2,
    outgoingDepth: 1,
  });
  assert.deepEqual(selection.nodeIds, ["down1", "seed", "up1", "up2"]);
  assert.deepEqual(selection.edgeIds, ["seed-down1", "up1-seed", "up2-up1"]);
  const zero = await run(document, neighborhood, {
    seeds: ["seed"],
    incomingDepth: 0,
    outgoingDepth: 0,
  });
  assert.deepEqual(zero.selection.nodeIds, ["seed"]);
  assert.deepEqual(zero.selection.edgeIds, []);
});

test("neighborhood cycles terminate, seeds are retained, edge exclusions constrain traversal, and output limits never return partial success", async () => {
  const document = fixture(
    ["a", "b", "c"],
    [
      ["ab", "a", "b"],
      ["bc", "b", "c"],
      ["ca", "c", "a"],
    ],
  );
  const all = await run(document, neighborhood, {
    seeds: ["a"],
    incomingDepth: 12,
    outgoingDepth: 12,
  });
  assert.deepEqual(all.selection.nodeIds, ["a", "b", "c"]);
  assert.deepEqual(all.selection.edgeIds, ["ab", "bc", "ca"]);
  const excluded = await run(
    document,
    neighborhood,
    { seeds: ["a"], incomingDepth: 12, outgoingDepth: 12 },
    { edgeTypes: [] },
  );
  assert.deepEqual(excluded.selection.nodeIds, ["a"]);
  assert.deepEqual(excluded.selection.edgeIds, []);
  await assert.rejects(
    run(document, neighborhood, { seeds: ["a"], maxNodes: 1 }),
    /Prefill node limit \(1\) exceeded/,
  );
  await assert.rejects(
    run(document, neighborhood, { seeds: ["a"], maxEdges: 0 }),
    /Prefill relationship limit \(0\) exceeded/,
  );
});

test("connection paths can follow recorded arrows in either direction and connect later seeds from the growing existing tree", async () => {
  const document = fixture(
    ["a", "b", "c", "x", "y"],
    [
      ["ax", "a", "x"],
      ["bx", "b", "x"],
      ["by", "b", "y"],
      ["cy", "c", "y"],
    ],
  );
  const { selection } = await run(document, connect, { seeds: ["c", "a", "b"], maxPathDepth: 2 });
  assert.deepEqual(selection.nodeIds, ["a", "b", "c", "x", "y"]);
  assert.deepEqual(selection.edgeIds, ["ax", "bx", "by", "cy"]);
  assert.equal(document.relationships.bx?.sourceId, "b");
  assert.equal(document.relationships.bx?.targetId, "x");
  const single = await run(document, connect, { seeds: ["c"], maxPathDepth: 1 });
  assert.deepEqual(single.selection.nodeIds, ["c"]);
  assert.deepEqual(single.selection.edgeIds, []);
});

test("path choices are deterministic across input ordering and only add actual paths unless all connecting links are requested", async () => {
  const document = fixture(
    ["a", "z", "m", "n"],
    [
      ["a-m", "a", "m"],
      ["m-z", "m", "z"],
      ["a-n", "a", "n"],
      ["n-z", "n", "z"],
      ["parallel", "m", "z", "flow"],
    ],
  );
  const { compiled, selection } = await run(document, connect, {
    seeds: ["z", "a"],
    maxPathDepth: 2,
  });
  assert.deepEqual(selection.nodeIds, ["a", "m", "z"]);
  assert.deepEqual(selection.edgeIds, ["a-m", "m-z"]);
  const snapshot = createGraphQuerySnapshot(document, profile);
  snapshot.nodes.reverse();
  snapshot.edges.reverse();
  assert.deepEqual((await runner.run(snapshot, compiled.request)).selection, selection);
  const expanded = await run(document, connect, {
    seeds: ["a", "z"],
    maxPathDepth: 2,
    edgeMode: "all",
  });
  assert.deepEqual(expanded.selection.edgeIds, ["a-m", "m-z", "parallel"]);
});

test("disconnected and depth-limited searches have distinct actionable diagnostics and never provide a partial selection", async () => {
  const document = fixture(
    ["a", "mid", "z", "isolated"],
    [
      ["a-mid", "a", "mid"],
      ["mid-z", "mid", "z"],
    ],
  );
  await assert.rejects(run(document, connect, { seeds: ["a", "z"], maxPathDepth: 1 }), (error) => {
    const diagnostic = selectionQueryFailure((error as Error).message);
    assert.equal(diagnostic?.code, "PREFILL_PATH_DEPTH");
    assert(diagnostic?.message.includes("z"));
    return true;
  });
  await assert.rejects(
    run(document, connect, { seeds: ["a", "isolated"], maxPathDepth: 12 }),
    (error) => {
      const diagnostic = selectionQueryFailure((error as Error).message);
      assert.equal(diagnostic?.code, "PREFILL_DISCONNECTED");
      assert(diagnostic?.message.includes("isolated"));
      return true;
    },
  );
  const complete = await run(document, connect, { seeds: ["a", "z"], maxPathDepth: 2 });
  assert.deepEqual(complete.selection.nodeIds, ["a", "mid", "z"]);
});

test("path search respects destination/output type restrictions and never hides a connecting intermediary", async () => {
  const document = fixture(
    ["a", "service", "b"],
    [
      ["realizes", "a", "service", "realization"],
      ["serves", "service", "b", "serving"],
    ],
    { service: "service" },
  );
  await assert.rejects(
    run(
      document,
      connect,
      { seeds: ["a", "b"] },
      { nodeTypes: ["process"], edgeTypes: ["realization", "serving"] },
    ),
    /PREFILL_DISCONNECTED/,
  );
  const connected = await run(
    document,
    connect,
    { seeds: ["a", "b"] },
    { nodeTypes: ["process", "service"], edgeTypes: ["realization", "serving"] },
  );
  assert.deepEqual(connected.selection.nodeIds, ["a", "b", "service"]);
  assert.deepEqual(connected.selection.edgeIds, ["realizes", "serves"]);
  await assert.rejects(
    run(
      document,
      connect,
      { seeds: ["a", "b"] },
      { nodeTypes: ["process", "service"], edgeTypes: ["serving"] },
    ),
    /PREFILL_DISCONNECTED/,
  );
  await assert.rejects(
    run(document, connect, { seeds: ["a", "b"], maxEdges: 1 }),
    /Prefill relationship limit \(1\) exceeded/,
  );
});

test("saved selection queries replay the same executable program and require the complete observed model scope", async () => {
  const document = fixture(
    ["a", "mid", "z"],
    [
      ["am", "a", "mid"],
      ["mz", "mid", "z"],
    ],
  );
  const { compiled, selection } = await run(
    document,
    connect,
    { seeds: ["a", "z"] },
    undefined,
    "process",
  );
  const expression = standalonePrefillQuery(compiled);
  const source: ViewSource = {
    id: "connect-source",
    viewTypeId: "general",
    expression,
    recipe: viewRecipeSchema.parse({
      id: compiled.recipe.id,
      version: compiled.recipe.version,
      parameters: compiled.values,
      nodeTypeIds: compiled.nodeTypes,
      edgeTypeIds: compiled.edgeTypes,
      queryDigest: evolutionDigest(expression),
    }),
  };
  const replay = await runner.run(createGraphQuerySnapshot(document, profile), {
    language: "jq",
    resultKind: "selection",
    expression: compileViewSource(profile, source),
  });
  assert.deepEqual(replay.selection, selection);
  assert.equal(compiled.requiresModelScope, true);
  await assert.rejects(
    runner.run(createGraphQuerySnapshot(document, profile, "main"), compiled.request),
    /whole loaded model/,
  );
  document.views.main!.viewTypeId = "process";
  document.views.main!.sources = [source];
  const merged = planObjectMerge(document, profile, {
    expectedRevision: document.revision,
    expectedChecksum: "test",
    groups: [{ survivorId: "a", memberIds: ["z"] }],
  });
  assert.equal(merged.valid, true, JSON.stringify(merged.conflicts));
  assert.deepEqual(merged.proposed.views.main!.sources![0]!.recipe?.parameters.seeds, ["a"]);
  const nextSource = merged.proposed.views.main!.sources![0]!;
  assert.equal(nextSource.recipe?.queryDigest, evolutionDigest(nextSource.expression));
});

test("multi-source seed connections finish dense nearest layers together within bounded search work", async () => {
  const ids = Array.from({ length: 80 }, (_, index) => `n${String(index).padStart(2, "0")}`);
  const links: [string, string, string, string?][] = [];
  for (let left = 0; left < ids.length; left++)
    for (let right = left + 1; right < ids.length; right++)
      links.push([`e-${left}-${right}`, ids[left]!, ids[right]!]);
  const document = fixture(ids, links);
  const result = await run(document, connect, {
    seeds: ids,
    maxPathDepth: 1,
    maxNodes: 100,
    maxEdges: 100,
  });
  assert.equal(result.selection.nodeIds.length, 80);
  assert.equal(result.selection.edgeIds.length, 79);
});
