import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import { translateCanvasOperation } from "../client/canvas-operations.js";
import {
  optimisticGuardsMatch,
  projectOptimisticOperations,
} from "../client/optimistic-projection.js";
import type {
  EdgeGeometry,
  EdgeGeometryPatch,
  ModelDocument,
  Operation,
  Profile,
} from "../contracts.js";
import { applyOperations, createDocument, parseChangeSet, parseDocument } from "../domain.js";
import {
  cloneSelection,
  restoreOperations,
  reuseSelection,
  reverseRelationships,
} from "../editing.js";
import { compactGeometryOperations, isDeferredGeometryOperation } from "../geometry-operations.js";
import { DiagramProjectionCache, projectDiagram } from "../glsp/diagram-projection.js";
import { edgeKey } from "../glsp/wire.js";
import { ALL_VIEW_ID, projectView } from "../projections.js";

const profile: Profile = {
  id: "label-storage",
  version: "1.0.0",
  label: "Labels",
  description: "",
  constraints: [],
  nodeTypes: [{ id: "box", label: "Box", shape: "rect", color: "#333" }],
  edgeTypes: [{ id: "flow", label: "Flow", sources: ["box"], targets: ["box"] }],
};
const placement = { segment: 0, ratio: 0.25, offset: 16 };
const curvePlacement = { ...placement, basis: "curve" } as const;
const appearance = { alignment: "tangent", background: "box" } as const;
const route: EdgeGeometry = {
  routing: "smooth",
  routeMode: "manual",
  routingPoints: [{ x: 140, y: 100 }],
  labelPlacement: placement,
};

function fixture(): ModelDocument {
  const document = createDocument({ id: "label-storage", name: "Labels" }, profile);
  document.entities = {
    a: { id: "a", type: "box", label: "A", properties: {} },
    b: { id: "b", type: "box", label: "B", properties: {} },
  };
  document.relationships.link = {
    id: "link",
    type: "flow",
    sourceId: "a",
    targetId: "b",
    label: "Carries data",
    properties: {},
  };
  document.views.main.nodes = {
    a: { id: "a", entityId: "a", x: 0, y: 0, width: 80, height: 60 },
    b: { id: "b", entityId: "b", x: 280, y: 0, width: 80, height: 60 },
  };
  document.views.main.edges.appearance = {
    id: "appearance",
    relationshipId: "link",
    sourceOccurrenceId: "a",
    targetOccurrenceId: "b",
    ...route,
  };
  document.allLayout = { nodes: {}, edges: { link: { ...route } } };
  return document;
}

const styledLabel = { labelAppearance: appearance, labelPlacement: curvePlacement };
const edgeId = (viewId: string) => (viewId === ALL_VIEW_ID ? "link" : "appearance");
const patch = (viewId: string, change: EdgeGeometryPatch): Operation => ({
  kind: "updateEdgeOccurrence",
  viewId,
  occurrenceId: edgeId(viewId),
  ...change,
});
const graphArgs = (doc: ModelDocument, viewId: string, cache = new DiagramProjectionCache()) =>
  projectDiagram(
    { document: doc, checksum: String(doc.revision) },
    projectView(doc, profile, viewId),
    profile,
    cache,
  ).children.find((child) => child.id === edgeKey(edgeId(viewId)))?.args;

for (const viewId of ["main", ALL_VIEW_ID]) {
  test(`styled and legacy labels round-trip independently in ${viewId}`, () => {
    const base = fixture();
    const update = patch(viewId, styledLabel);
    const optimistic = projectOptimisticOperations(base, [update], profile);
    const saved = applyOperations(base, profile, [update]);
    const read = parseDocument(JSON.parse(JSON.stringify(saved)));
    const edge = projectView(read, profile, viewId).edges[edgeId(viewId)];
    assert.deepEqual(edge.labelAppearance, appearance);
    assert.deepEqual(edge.labelPlacement, curvePlacement);
    assert.deepEqual(optimistic.document.views, saved.views);
    assert.deepEqual(optimistic.document.allLayout, saved.allLayout);
    assert.deepEqual(saved.relationships, base.relationships);
    const other = viewId === "main" ? ALL_VIEW_ID : "main";
    assert(
      !Object.hasOwn(projectView(read, profile, other).edges[edgeId(other)], "labelAppearance"),
    );

    const cache = new DiagramProjectionCache();
    const legacy = graphArgs(base, viewId, cache);
    assert(legacy);
    for (const key of ["labelAlignment", "labelBackground", "labelBasis"])
      assert(!Object.hasOwn(legacy, key));
    const styled = graphArgs(read, viewId, cache);
    assert.equal(styled?.labelAlignment, "tangent");
    assert.equal(styled?.labelBackground, "box");
    assert.equal(styled?.labelBasis, "curve");
    assert.equal(styled?.labelRatio, legacy.labelRatio);
  });

  test(`clearing appearance retains the route and caption placement in ${viewId}`, () => {
    const initial = fixture();
    const base = applyOperations(initial, profile, [
      patch(viewId, { labelAppearance: appearance }),
    ]);
    const operation = patch(viewId, { labelAppearance: null });
    const cleared = applyOperations(base, profile, [operation]);
    const optimistic = projectOptimisticOperations(base, [operation], profile).document;
    assert.deepEqual(optimistic.views, cleared.views);
    assert.deepEqual(optimistic.allLayout, cleared.allLayout);
    assert.deepEqual(
      projectView(cleared, profile, viewId).edges,
      projectView(initial, profile, viewId).edges,
    );
  });

  test(`undo and redo restore authored appearance and curve basis in ${viewId}`, () => {
    const before = fixture();
    const after = applyOperations(before, profile, [patch(viewId, styledLabel)]);
    const replay = (from: ModelDocument, to: ModelDocument) => {
      const operations = restoreOperations(from, to, profile);
      const result = applyOperations(from, profile, operations);
      assert.deepEqual(result.views, to.views);
      assert.deepEqual(result.allLayout, to.allLayout);
      return result;
    };
    const undone = replay(after, before);
    replay(undone, after);
  });
}

test("compaction retains authored appearance when a later layout resets routes", () => {
  const base = fixture();
  const style = patch("main", { labelAppearance: appearance });
  const bend = patch("main", { routingPoints: [{ x: 150, y: 60 }] });
  const reset: Operation = {
    kind: "updateViewLayout",
    viewId: "main",
    edges: {
      appearance: { routing: null, routeMode: "auto", routingPoints: [], labelPlacement: null },
    },
  };
  const batch = compactGeometryOperations([style, ...Array<Operation>(256).fill(bend), reset]);
  assert.equal(batch.length, 1);
  assert.equal(isDeferredGeometryOperation(style), false);
  assert.equal(isDeferredGeometryOperation(bend), true);
  assert.equal(isDeferredGeometryOperation(batch[0]), false);
  const saved = applyOperations(base, profile, batch);
  assert.deepEqual(saved.views.main.edges.appearance.labelAppearance, appearance);
  assert.equal(saved.views.main.edges.appearance.routeMode, "auto");
  assert.deepEqual(saved.views.main.edges.appearance.routingPoints, []);
  assert(!Object.hasOwn(saved.views.main.edges.appearance, "labelPlacement"));
  const partial = patch("main", { labelAppearance: { background: "none" } });
  const projected = graphArgs(applyOperations(saved, profile, [partial]), "main");
  assert(projected);
  assert(!Object.hasOwn(projected, "labelAlignment"));
  assert.equal(projected.labelBackground, "none");
  const stale = projectOptimisticOperations(base, [style], profile);
  assert(!optimisticGuardsMatch(saved, stale.guards));
});

test("copy, reuse, and clone keep occurrence styling and curve basis", () => {
  const base = applyOperations(fixture(), profile, [patch("main", styledLabel)]);
  let nextId = 0;
  const id = (prefix: string) => `${prefix}-copy-${++nextId}`;
  const selections = [edgeKey("appearance")];
  const offset = { x: 20, y: 30 };
  for (const copy of [cloneSelection, reuseSelection]) {
    const edits = copy(base, profile, "main", selections, offset, id);
    const result = applyOperations(base, profile, edits.operations);
    const added = Object.values(result.views.main.edges).find((edge) => edge.id !== "appearance");
    assert.deepEqual(added?.labelAppearance, appearance);
    assert.deepEqual(added?.labelPlacement, curvePlacement);
  }
  const clone = applyOperations(base, profile, [
    { kind: "cloneView", sourceViewId: "main", viewId: "copy", name: "Copy" },
  ]);
  assert.deepEqual(Object.values(clone.views.copy.edges)[0]?.labelAppearance, appearance);
});

test("reversal transforms curve coordinates without losing basis or appearance", () => {
  const base = applyOperations(fixture(), profile, [patch("main", styledLabel)]);
  const reversed = applyOperations(base, profile, reverseRelationships(base, ["link"])).views.main
    .edges.appearance;
  assert.deepEqual(reversed.labelAppearance, appearance);
  assert.deepEqual(reversed.labelPlacement, {
    segment: 1,
    ratio: 0.75,
    offset: -16,
    basis: "curve",
  });
});

test("client routing operations decode basis only when supplied and reject unknown bases", () => {
  const document = fixture();
  const snapshot = { document, checksum: "initial" };
  const routing = {
    kind: "changeRoutingPoints",
    isOperation: true as const,
    newRoutingPoints: [{ elementId: edgeKey("appearance"), newRoutingPoints: route.routingPoints }],
  };
  const args = { labelSegment: 0, labelRatio: 0.25, labelOffset: 16 };
  const translate = (labelBasis?: string) =>
    translateCanvasOperation(
      { ...routing, args: { ...args, ...(labelBasis === undefined ? {} : { labelBasis }) } },
      snapshot,
      profile,
      "main",
    );
  const curved = applyOperations(document, profile, translate("curve"));
  assert.deepEqual(curved.views.main.edges.appearance.labelPlacement, curvePlacement);
  const plain = applyOperations(curved, profile, translate());
  assert.deepEqual(plain.views.main.edges.appearance.labelPlacement, placement);
  assert.throws(() => translate("polyline"), { code: "INVALID_LABEL_BASIS" });
});

test("strict change and source boundaries reject invalid style enums, keys, and curve basis", () => {
  const base = fixture();
  const invalid = [
    { labelAppearance: { alignment: "vertical" } },
    { labelAppearance: { background: "translucent" } },
    { labelAppearance: { rotation: true } },
    { labelPlacement: { ...placement, basis: "polyline" } },
  ];
  for (const geometry of invalid) {
    const operation = {
      kind: "updateEdgeOccurrence",
      viewId: "main",
      occurrenceId: "appearance",
      ...geometry,
    };
    assert.throws(
      () => parseChangeSet({ expectedRevision: base.revision, operations: [operation] }),
      { code: "invalid_change_set" },
    );
    const source = structuredClone(base);
    Object.assign(source.views.main.edges.appearance, geometry);
    assert.throws(() => parseDocument(source), { code: "invalid_document" });
  }
});
