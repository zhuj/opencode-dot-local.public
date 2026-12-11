import assert from "node:assert/strict";
import { test } from "node:test";
import {
  DEFAULT_CONNECTION_PREFERENCES,
  effectiveEdgeRouting,
  MAX_EDGE_DISTANCE,
  MIN_EDGE_DISTANCE,
  resolveConnectionPreferences,
} from "../connection-preferences.js";
import type { ConnectionLayoutPreferences, ModelDocument, Profile } from "../contracts.js";
import { applyOperations, createDocument, operationSchema, parseDocument } from "../domain.js";
import { ALL_VIEW_ID } from "../projections.js";

const profile: Profile = {
  id: "connection-preferences",
  version: "1.0.0",
  label: "Connections",
  description: "",
  constraints: [],
  nodeTypes: [],
  edgeTypes: [],
};
const fixture = (): ModelDocument =>
  createDocument({ id: "connection-preferences", name: "Connections" }, profile);

test("connection defaults and per-field overrides do not mutate saved preferences", () => {
  assert.deepEqual(resolveConnectionPreferences(), DEFAULT_CONNECTION_PREFERENCES);
  assert.deepEqual(resolveConnectionPreferences(null), DEFAULT_CONNECTION_PREFERENCES);
  const saved = Object.freeze({
    relationDirection: "forward",
    connectionRouting: "perpendicular",
    edgeOverlap: "by-type",
    minimumEdgeDistance: 36,
  } as const);
  const overrides = Object.freeze({
    relationDirection: "reverse",
    connectionRouting: undefined,
  } as const);
  assert.deepEqual(resolveConnectionPreferences(saved, overrides), {
    ...DEFAULT_CONNECTION_PREFERENCES,
    relationDirection: "reverse",
    connectionRouting: "perpendicular",
    edgeOverlap: "by-type",
    minimumEdgeDistance: 36,
  });
  assert.deepEqual(saved, {
    relationDirection: "forward",
    connectionRouting: "perpendicular",
    edgeOverlap: "by-type",
    minimumEdgeDistance: 36,
  });
  assert.deepEqual(overrides, { relationDirection: "reverse", connectionRouting: undefined });
  assert.deepEqual(
    resolveConnectionPreferences(
      { minimumEdgeDistance: MIN_EDGE_DISTANCE },
      { minimumEdgeDistance: MAX_EDGE_DISTANCE },
    ),
    { ...DEFAULT_CONNECTION_PREFERENCES, minimumEdgeDistance: MAX_EDGE_DISTANCE },
  );
  assert.equal(resolveConnectionPreferences(saved, { edgeOverlap: "all" }).edgeOverlap, "all");
  assert.equal(
    resolveConnectionPreferences(saved, { edgeOverlap: undefined }).edgeOverlap,
    "by-type",
  );
});

test("documents preserve omitted preferences instead of migrating geometry or settings on load", () => {
  const before = fixture();
  before.views.main.layout = { caption: "both", direction: "left", spacing: 64 };
  before.allLayout = { nodes: {}, edges: {}, layout: { caption: "hidden" } };
  const parsed = parseDocument(before);
  assert.deepEqual(parsed, before);
  for (const settings of [parsed.views.main.layout, parsed.allLayout?.layout]) {
    for (const field of [
      "relationDirection",
      "connectionRouting",
      "edgeOverlap",
      "minimumEdgeDistance",
    ])
      assert(!Object.hasOwn(settings!, field));
    resolveConnectionPreferences(settings);
  }
  assert.deepEqual(parsed, before, "reading defaults does not materialize saved preferences");
});

test("connection preferences round-trip through ordinary and All-view operations", () => {
  for (const viewId of ["main", ALL_VIEW_ID]) {
    const before = fixture();
    const settings = {
      caption: "both" as const,
      direction: "up" as const,
      relationDirection: "forward" as const,
      connectionRouting: "perpendicular" as const,
      edgeOverlap: "by-type" as const,
      minimumEdgeDistance: 24.5,
    };
    const next = applyOperations(before, profile, [{ kind: "updateViewLayout", viewId, settings }]);
    const parsed = parseDocument(JSON.parse(JSON.stringify(next)));
    assert.deepEqual(
      viewId === ALL_VIEW_ID ? parsed.allLayout?.layout : parsed.views.main.layout,
      settings,
    );
    assert.deepEqual(parsed.entities, before.entities);
    assert.deepEqual(parsed.relationships, before.relationships);
    assert.equal(before.views.main.layout, undefined);
    assert.equal(before.allLayout, undefined);
  }
});

test("document and operation boundaries reject unsupported connection preferences", () => {
  const valid: ConnectionLayoutPreferences[] = [
    { relationDirection: "forward" },
    { relationDirection: "reverse" },
    { connectionRouting: "smooth" },
    { connectionRouting: "direct" },
    { connectionRouting: "perpendicular" },
    { edgeOverlap: "all" },
    { edgeOverlap: "by-type" },
    { edgeOverlap: "none" },
    { minimumEdgeDistance: MIN_EDGE_DISTANCE },
    { minimumEdgeDistance: MAX_EDGE_DISTANCE },
    { minimumEdgeDistance: 18.25 },
  ];
  for (const settings of valid) {
    assert(
      operationSchema.safeParse({ kind: "updateViewLayout", viewId: "main", settings }).success,
    );
    const document = fixture();
    document.views.main.layout = settings;
    assert.deepEqual(parseDocument(document).views.main.layout, settings);
  }
  for (const settings of [
    { relationDirection: "left" },
    { connectionRouting: "curved" },
    { minimumEdgeDistance: MIN_EDGE_DISTANCE - 0.01 },
    { minimumEdgeDistance: MAX_EDGE_DISTANCE + 0.01 },
    { minimumEdgeDistance: NaN },
    { minimumEdgeDistance: Infinity },
    { minimumEdgeDistance: "18" },
    { minimumEdgeDistance: null },
    { edgeOverlap: "same-type" },
    { edgeOverlap: false },
    { edgeOverlap: null },
  ]) {
    assert(
      !operationSchema.safeParse({ kind: "updateViewLayout", viewId: "main", settings }).success,
    );
    const document = fixture();
    assert.throws(() =>
      parseDocument({ ...document, views: { main: { ...document.views.main, layout: settings } } }),
    );
  }
  for (const minimumEdgeDistance of [0, 121, NaN, Infinity])
    assert.throws(
      () => resolveConnectionPreferences({ minimumEdgeDistance }),
      /Minimum connection gap/,
    );
  assert.throws(
    () =>
      resolveConnectionPreferences({
        edgeOverlap: "trunks" as ConnectionLayoutPreferences["edgeOverlap"],
      }),
    /near-node connection overlap/,
  );
});

test("an explicit edge shape overrides the view default without materializing inherited routing", () => {
  const inherited = Object.freeze({});
  assert.equal(effectiveEdgeRouting(inherited), "smooth");
  for (const [connectionRouting, effective] of [
    ["smooth", "smooth"],
    ["direct", "polyline"],
    ["perpendicular", "orthogonal-rounded"],
  ] as const) {
    const saved = Object.freeze({ connectionRouting });
    assert.equal(effectiveEdgeRouting(inherited, saved), effective);
    for (const routing of ["smooth", "polyline", "orthogonal-rounded"] as const)
      assert.equal(effectiveEdgeRouting(Object.freeze({ routing }), saved), routing);
  }
  assert(!Object.hasOwn(inherited, "routing"));
});
