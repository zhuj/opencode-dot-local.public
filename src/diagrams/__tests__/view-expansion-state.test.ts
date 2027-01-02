import assert from "node:assert/strict";
import { after, test } from "node:test";
import {
  checkedExpansionSelection,
  compileViewExpansion,
  expansionAdditions,
  expansionDraftToJq,
  type ViewExpansionDraft,
  viewExpansionDraft,
} from "../client/view-expansion-state.js";
import { assertPrefillPreviewCurrent } from "../client/view-prefill-state.js";
import type { ModelDocument, ModelSnapshot, Profile, Relationship } from "../contracts.js";
import { applyOperations, createDocument } from "../domain.js";
import { createGraphQuerySnapshot, graphQueryLimits } from "../graph-query.js";
import { ProfileRegistry } from "../profiles.js";
import { createQueryRunner } from "../query-runner.js";
import { resolveViewGeneration } from "../view-evolution/state.js";

const runner = createQueryRunner();
after(() => runner.dispose());
const profile = new ProfileRegistry().get("archimate4");
const snapshot = (document: ModelDocument): ModelSnapshot => ({
  document,
  checksum: `revision-${document.revision}`,
});
function fixture(
  ids: string[],
  links: [string, string, string, string?][] = [],
  types: Record<string, string> = {},
): ModelSnapshot {
  return snapshot({
    ...createDocument({ id: "expand-view", name: "Expand view" }, profile),
    entities: Object.fromEntries(
      ids.map((id) => [id, { id, type: types[id] ?? "process", label: id, properties: {} }]),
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
  });
}
async function execute(base: ModelSnapshot, draft: ViewExpansionDraft, catalog: Profile = profile) {
  const result = await runner.run(
    createGraphQuerySnapshot(base.document, catalog),
    compileViewExpansion(base, catalog, "main", draft),
  );
  return checkedExpansionSelection(base, catalog, "main", draft, result.selection);
}

test("expansion defaults deduplicate semantic starting nodes without changing the caller selection", () => {
  const selected = ["b", "a", "a"],
    types = ["triggering", "flow", "triggering"];
  const draft = viewExpansionDraft(selected, types);
  assert.deepEqual(draft.seedIds, ["a", "b"]);
  assert.deepEqual(draft.edgeTypeIds, ["flow", "triggering"]);
  assert.equal(draft.incomingDepth, 1);
  assert.equal(draft.outgoingDepth, 1);
  assert.equal(draft.maxPathDepth, 6);
  assert.equal(draft.maxNodes, 100);
  assert.equal(draft.maxEdges, 200);
  assert.equal(draft.custom, false);
  draft.seedIds.pop();
  assert.deepEqual(selected, ["b", "a", "a"]);
  assert.deepEqual(types, ["triggering", "flow", "triggering"]);
});

test("multiple starting nodes follow chosen directions and exact relationship type IDs in real jq", async () => {
  const base = fixture(
    ["a", "before", "after", "far", "second", "secondNext", "flowOnly", "caseOnly"],
    [
      ["incoming", "before", "a"],
      ["outgoing", "a", "after"],
      ["deep", "after", "far"],
      ["secondEdge", "second", "secondNext"],
      ["flow", "a", "flowOnly", "flow"],
      ["case", "a", "caseOnly", "Triggering"],
    ],
  );
  const catalog: Profile = {
    ...profile,
    edgeTypes: [
      ...profile.edgeTypes,
      {
        ...profile.edgeTypes.find((type) => type.id === "triggering")!,
        id: "Triggering",
        label: "Triggering (different ID)",
      },
    ],
  };
  const draft = viewExpansionDraft(["second", "a", "a"], ["triggering"]);
  draft.incomingDepth = 0;
  assert.deepEqual(await execute(base, draft, catalog), {
    nodeIds: ["a", "after", "second", "secondNext"],
    edgeIds: ["outgoing", "secondEdge"],
  });
  draft.incomingDepth = 1;
  draft.outgoingDepth = 0;
  assert.deepEqual(await execute(base, draft, catalog), {
    nodeIds: ["a", "before", "second"],
    edgeIds: ["incoming"],
  });
  draft.incomingDepth = 0;
  draft.outgoingDepth = 1;
  draft.edgeTypeIds = ["Triggering"];
  assert.deepEqual(await execute(base, draft, catalog), {
    nodeIds: ["a", "caseOnly", "second"],
    edgeIds: ["case"],
  });
  draft.edgeTypeIds = ["TRIGGERING"];
  assert.throws(
    () => compileViewExpansion(base, catalog, "main", draft),
    /relationship type is unavailable/,
  );
});

test("no chosen relationships gives only seeds and selection-only mode never discovers links", async () => {
  const base = fixture(
    ["a", "b", "c"],
    [
      ["ab", "a", "b"],
      ["bc", "b", "c"],
    ],
  );
  const draft = viewExpansionDraft(["a"], []);
  assert.deepEqual(await execute(base, draft), { nodeIds: ["a"], edgeIds: [] });
  draft.mode = "selection";
  draft.seedIds = ["b", "a"];
  draft.edgeTypeIds = ["triggering"];
  draft.edgeMode = "all";
  draft.incomingDepth = 12;
  draft.outgoingDepth = 12;
  assert.deepEqual(await execute(base, draft), { nodeIds: ["a", "b"], edgeIds: [] });
});

test("connection mode reuses bounded path finding and reports unreachable paths without partial results", async () => {
  const base = fixture(
    ["a", "mid", "z", "isolated"],
    [
      ["am", "a", "mid"],
      ["mz", "mid", "z"],
    ],
  );
  const draft = viewExpansionDraft(["z", "a"], ["triggering"]);
  draft.mode = "paths";
  draft.maxPathDepth = 2;
  assert.deepEqual(await execute(base, draft), {
    nodeIds: ["a", "mid", "z"],
    edgeIds: ["am", "mz"],
  });
  draft.maxPathDepth = 1;
  await assert.rejects(execute(base, draft), /PREFILL_PATH_DEPTH/);
  draft.maxPathDepth = 6;
  draft.seedIds.push("isolated");
  await assert.rejects(execute(base, draft), /PREFILL_DISCONNECTED/);
});

test("To jq preserves builder results, earlier raw work, and live starting nodes and result limits", async () => {
  const base = fixture(
    ["a", "b", "c", "d"],
    [
      ["ab", "a", "b"],
      ["bc", "b", "c"],
      ["cd", "c", "d"],
    ],
  );
  for (const mode of ["neighbors", "selection", "paths"] as const) {
    const draft = viewExpansionDraft(["a", "c"], ["triggering"]);
    draft.mode = mode;
    const before = await execute(base, draft);
    draft.expression = "{nodeIds: [], edgeIds: []}";
    expansionDraftToJq(base, profile, "main", draft);
    assert.equal(draft.custom, true);
    assert.equal(draft.previousExpression, "{nodeIds: [], edgeIds: []}");
    assert.deepEqual(await execute(base, draft), before);
  }
  const draft = viewExpansionDraft(["a"], ["triggering"]);
  draft.incomingDepth = 0;
  expansionDraftToJq(base, profile, "main", draft);
  assert.deepEqual(await execute(base, draft), { nodeIds: ["a", "b"], edgeIds: ["ab"] });
  draft.seedIds = ["c"];
  assert.deepEqual(await execute(base, draft), { nodeIds: ["c", "d"], edgeIds: ["cd"] });
  draft.maxNodes = 1;
  await assert.rejects(execute(base, draft), /node limit \(1\)/);
  draft.maxNodes = 2;
  assert.deepEqual(await execute(base, draft), { nodeIds: ["c", "d"], edgeIds: ["cd"] });
  draft.custom = false;
  draft.outgoingDepth = -1;
  const invalid = structuredClone(draft);
  assert.throws(() => expansionDraftToJq(base, profile, "main", draft), /whole number/);
  assert.deepEqual(
    draft,
    invalid,
    "failed conversion must leave both modes and previous raw draft unchanged",
  );
});

test("custom jq is authoritative, binds selected IDs as data, and accepts empty selections", async () => {
  const base = fixture(
    ["a", "b", "c"],
    [
      ["ab", "a", "b"],
      ["ac", "a", "c", "flow"],
    ],
  );
  const draft = viewExpansionDraft(["a"], ["triggering"]);
  draft.custom = true;
  draft.incomingDepth = NaN;
  draft.mode = "selection";
  draft.edgeTypeIds = ["unavailable-builder-draft"];
  draft.expression = '{nodeIds: [], edgeIds: [.edges[] | select(.type == "flow") | .id]}';
  assert.deepEqual(await execute(base, draft), { nodeIds: ["a", "c"], edgeIds: ["ac"] });
  draft.expression = "{nodeIds: $selected, edgeIds: []}";
  assert.deepEqual(await execute(base, draft), { nodeIds: ["a"], edgeIds: [] });
  draft.seedIds = [];
  assert.deepEqual(await execute(base, draft), { nodeIds: [], edgeIds: [] });
  draft.expression = '{nodeIds: [.nodes[] | select(.id == "b") | .id], edgeIds: []}';
  assert.deepEqual(
    await execute(base, draft),
    { nodeIds: ["b"], edgeIds: [] },
    "raw need not include retained starting nodes",
  );
});

test("real engine rejects malformed jq, multiple outputs, nonselection data, unknown IDs and imports", async () => {
  const base = fixture(["a"]);
  const draft = viewExpansionDraft([], []);
  draft.custom = true;
  for (const expression of [
    "{nodeIds:",
    "{nodeIds: [], edgeIds: []}, {nodeIds: [], edgeIds: []}",
    ".nodes",
    '{nodeIds: ["missing"], edgeIds: []}',
    'include "external"; {nodeIds: [], edgeIds: []}',
  ]) {
    draft.expression = expression;
    await assert.rejects(execute(base, draft));
  }
  draft.expression = " \n ";
  assert.throws(() => compileViewExpansion(base, profile, "main", draft), /Enter a jq expression/);
  draft.expression = "#".repeat(graphQueryLimits.expressionCharacters);
  assert.throws(() => compileViewExpansion(base, profile, "main", draft), /character limit/);
});

test("view type restrictions apply to builder traversal and all custom output including endpoint context", async () => {
  const catalog: Profile = {
    ...profile,
    viewTypes: [
      ...(profile.viewTypes ?? []),
      {
        id: "only-process",
        label: "Only processes",
        nodeTypes: ["process"],
        edgeTypes: ["triggering"],
      },
    ],
  };
  const base = fixture(
    ["a", "b", "app"],
    [
      ["ab", "a", "b"],
      ["to-app", "a", "app"],
      ["flow", "a", "b", "flow"],
    ],
    { app: "applicationComponent" },
  );
  base.document.views.main!.viewTypeId = "only-process";
  const draft = viewExpansionDraft(["a"], ["triggering"]);
  assert.deepEqual(await execute(base, draft, catalog), { nodeIds: ["a", "b"], edgeIds: ["ab"] });
  draft.custom = true;
  draft.expression = '{nodeIds: [], edgeIds: ["to-app"]}';
  await assert.rejects(execute(base, draft, catalog), /node.*incompatible/);
  draft.expression = '{nodeIds: [], edgeIds: ["flow"]}';
  await assert.rejects(execute(base, draft, catalog), /relationship.*incompatible/);
  draft.seedIds = ["app"];
  draft.expression = "{nodeIds: [], edgeIds: []}";
  assert.throws(
    () => compileViewExpansion(base, catalog, "main", draft),
    /starting node.*incompatible/,
  );
  draft.seedIds = ["a"];
  base.document.views.main!.viewTypeId = "deleted-type";
  assert.throws(
    () => compileViewExpansion(base, catalog, "main", draft),
    /view type is no longer available/,
  );
});

test("limits count the complete result and implicit endpoints even when members are already visible", async () => {
  let base = fixture(["a", "b"], [["ab", "a", "b"]]);
  base = snapshot(
    applyOperations(base.document, profile, [
      { kind: "includeObjects", viewId: "main", entityIds: ["a", "b"], includeRelations: false },
    ]),
  );
  const draft = viewExpansionDraft([], []);
  draft.custom = true;
  draft.expression = '{nodeIds: [], edgeIds: ["ab"]}';
  draft.maxNodes = 1;
  await assert.rejects(
    execute(base, draft),
    /node limit \(1\).*existing view members and relationship endpoints/,
  );
  draft.maxNodes = 2;
  draft.maxEdges = 0;
  await assert.rejects(execute(base, draft), /relationship limit \(0\)/);
  draft.maxEdges = 1;
  const selection = await execute(base, draft);
  assert.deepEqual(expansionAdditions(base, "main", selection).nodeIds, []);
  assert.deepEqual(expansionAdditions(base, "main", selection).edgeIds, ["ab"]);
  draft.maxNodes = 0;
  assert.throws(() => compileViewExpansion(base, profile, "main", draft), /Maximum nodes/);
  draft.maxNodes = 2;
  draft.maxEdges = 1.5;
  assert.throws(() => compileViewExpansion(base, profile, "main", draft), /Maximum relationships/);
});

test("reviewed static additions preserve existing placements, add no undisclosed links and repeat as a no-op", async () => {
  let base = fixture(
    ["a", "b", "c"],
    [
      ["ab", "a", "b"],
      ["bc", "b", "c"],
      ["ac", "a", "c"],
    ],
  );
  base = snapshot(
    applyOperations(base.document, profile, [
      {
        kind: "addNodeOccurrence",
        viewId: "main",
        occurrence: { id: "first-a", entityId: "a", x: 430, y: 70, width: 180, height: 90 },
      },
      {
        kind: "addNodeOccurrence",
        viewId: "main",
        occurrence: { id: "second-a", entityId: "a", x: 900, y: 500, width: 180, height: 90 },
      },
    ]),
  );
  const before = structuredClone(base.document.views.main!.nodes);
  const selection = { nodeIds: ["a", "b", "c"], edgeIds: ["ab"] };
  const additions = expansionAdditions(base, "main", selection);
  assert.deepEqual(additions.nodeIds, ["b", "c"]);
  assert.deepEqual(additions.edgeIds, ["ab"]);
  assert(
    additions.operations.every(
      (operation) => operation.kind === "includeObjects" && operation.includeRelations === false,
    ),
  );
  const after = snapshot(applyOperations(base.document, profile, additions.operations));
  for (const [id, node] of Object.entries(before))
    assert.deepEqual(after.document.views.main!.nodes[id], node);
  assert.deepEqual(
    Object.values(after.document.views.main!.edges).map((edge) => edge.relationshipId),
    ["ab"],
  );
  assert.deepEqual(expansionAdditions(after, "main", selection), {
    nodeIds: [],
    edgeIds: [],
    operations: [],
  });
  assert.throws(() => assertPrefillPreviewCurrent(base, after), /model changed/);
});

for (const explicitGeneration of [false, true])
  test(`edge-only additions preserve ${explicitGeneration ? "generation" : "legacy source"} support for existing endpoints`, () => {
    let base = fixture(
      ["a", "b"],
      [
        ["ab", "a", "b"],
        ["ba", "b", "a"],
      ],
    );
    base = snapshot(
      applyOperations(base.document, profile, [
        {
          kind: "includeObjects",
          viewId: "main",
          entityIds: ["a", "b"],
          relationshipIds: ["ba"],
          includeRelations: false,
        },
        {
          kind: "addNodeOccurrence",
          viewId: "main",
          occurrence: { id: "manual-copy", entityId: "a", x: 900, y: 500, width: 180, height: 90 },
        },
      ]),
    );
    const view = base.document.views.main!;
    view.sources = [{ id: "generated", expression: '{nodeIds: ["a", "b"], edgeIds: ["ba"]}' }];
    view.sourceMembership = { nodeIds: ["a", "b"], edgeIds: ["ba"] };
    if (explicitGeneration) {
      view.generation = resolveViewGeneration(view);
      view.generation.policy = "review";
    }
    const before = structuredClone(view.nodes),
      support = resolveViewGeneration(view);
    const selection = { nodeIds: ["a", "b"], edgeIds: ["ab", "ba"] };
    const additions = expansionAdditions(base, "main", selection);
    assert.deepEqual(additions.operations, [
      { kind: "setViewMembership", viewId: "main", decision: { keepRelationshipIds: ["ab"] } },
    ]);
    const after = snapshot(applyOperations(base.document, profile, additions.operations)),
      next = after.document.views.main!;
    assert.deepEqual(next.nodes, before);
    for (const id of ["a", "b", "manual-copy"]) {
      assert.equal(next.generation!.support.nodes[id]!.manual, support.support.nodes[id]!.manual);
      assert.deepEqual(
        next.generation!.support.nodes[id]!.sourceIds,
        support.support.nodes[id]!.sourceIds,
      );
    }
    assert.deepEqual(next.generation!.support.edges.ba, support.support.edges.ba);
    assert.equal(next.generation!.support.edges.ab!.manual, true);
    assert(next.generation!.support.nodes.a!.requiredByManualEdgeIds.includes("ab"));
    assert(next.generation!.support.nodes.b!.requiredByManualEdgeIds.includes("ab"));
    assert.deepEqual(expansionAdditions(after, "main", selection).operations, []);
  });

test("stale destinations, missing seeds and unchecked selection shapes cannot yield additions for application", () => {
  const base = fixture(["a", "b"], [["ab", "a", "b"]]),
    draft = viewExpansionDraft(["a"], ["triggering"]);
  assert.throws(
    () => compileViewExpansion(base, profile, "missing-view", draft),
    /destination view is no longer available/,
  );
  assert.throws(
    () => checkedExpansionSelection(base, profile, "main", draft, undefined),
    /exactly one/,
  );
  assert.throws(
    () =>
      checkedExpansionSelection(base, profile, "main", draft, {
        nodeIds: ["a"],
        edgeIds: ["ab"],
        contextNodeIds: [],
      }),
    /both compatible endpoints/,
  );
  draft.seedIds = ["missing"];
  assert.throws(
    () => compileViewExpansion(base, profile, "main", draft),
    /starting node is missing/,
  );
  draft.seedIds = [];
  assert.throws(
    () => compileViewExpansion(base, profile, "main", draft),
    /at least one starting node/,
  );
});
