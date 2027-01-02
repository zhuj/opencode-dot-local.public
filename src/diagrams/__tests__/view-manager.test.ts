import assert from "node:assert/strict";
import test from "node:test";
import {
  groupManagedViews,
  hierarchyManagedViews,
  managedViews,
  sameViewPropertyDraft,
  viewDeletionConfirmation,
  viewDirectionOptions,
  viewLayoutLabel,
  viewPropertyDraft,
  viewPropertyOperations,
} from "../client/view-manager-state.js";
import { isDynamicView, layoutWarningsForView } from "../client/view-presentation.js";
import type { ModelSnapshot, Profile } from "../contracts.js";
import { applyOperations, createDocument } from "../domain.js";
import { ALL_VIEW_ID } from "../projections.js";

const profile: Profile = {
  id: "mixed",
  version: "1.0.0",
  label: "Mixed model",
  description: "",
  constraints: [],
  edgeTypes: [],
  nodeTypes: [
    { id: "idea", label: "Idea", shape: "rounded", color: "#123456", systemId: "mindmap" },
    { id: "actor", label: "Actor", shape: "rounded", color: "#123456", systemId: "archimate" },
  ],
  viewTypes: [
    {
      id: "ideas",
      label: "Ideas",
      systemId: "mindmap",
      systemLabel: "Mind Map",
      nodeTypes: ["idea"],
    },
    {
      id: "actors",
      label: "Actors",
      systemId: "archimate",
      systemLabel: "ArchiMate",
      nodeTypes: ["actor"],
      group: "Business",
    },
  ],
};

function fixture(): ModelSnapshot {
  const document = createDocument({ id: "manager-test", name: "Workspace" }, profile);
  document.entities = {
    a: { id: "a", type: "idea", label: "Idea", properties: {} },
    b: { id: "b", type: "actor", label: "Actor", properties: {} },
  };
  document.views.main.name = "Shared view";
  document.views.main.nodes = {
    a: { id: "a", entityId: "a", x: 10, y: 20, width: 100, height: 60 },
    b: { id: "b", entityId: "b", x: 140, y: 20, width: 100, height: 60 },
  };
  document.views.ideas10 = {
    ...structuredClone(document.views.main),
    id: "ideas10",
    name: "Ideas 10",
    viewTypeId: "ideas",
  };
  document.views.ideas2 = {
    ...structuredClone(document.views.main),
    id: "ideas2",
    name: "Ideas 2",
    viewTypeId: "ideas",
    parentViewId: "main",
    sources: [{ id: "enabled" }, { id: "disabled", enabled: false }],
  };
  document.views.actors = {
    ...structuredClone(document.views.main),
    id: "actors",
    name: "Business actors",
    viewTypeId: "actors",
  };
  return { document, checksum: "base" };
}

test("view table groups by subsystem identity and reports visible/hidden membership without dropping the automatic view", () => {
  const groups = groupManagedViews(managedViews(fixture(), profile));
  assert.deepEqual(
    groups.map((group) => group.id),
    ["@general", "archimate", "mindmap"],
  );
  assert.deepEqual(
    groups[0].views.map((view) => view.id),
    [ALL_VIEW_ID, "main"],
  );
  assert.deepEqual(
    groups[2].views.map((view) => view.id),
    ["ideas2", "ideas10"],
  );
  const view = groups[2].views[0];
  assert.equal(view.nodeCount, 1);
  assert.equal(view.hiddenNodeCount, 1);
  assert.equal(view.parentName, "Shared view");
  assert.equal(view.sourceCount, 2);
  assert.equal(view.enabledSourceCount, 1);
  assert.deepEqual(
    groupManagedViews(managedViews(fixture(), profile), "mind map 2").flatMap((group) =>
      group.views.map((view) => view.id),
    ),
    ["ideas2"],
  );
  assert.equal(groupManagedViews(managedViews(fixture(), profile), "does not exist").length, 0);
});

test("view hierarchy keeps cross-subsystem descendants together, naturally sorts siblings, and preserves independent roots", () => {
  const snapshot = fixture();
  snapshot.document.views.ideas10.parentViewId = "main";
  snapshot.document.views.actors.parentViewId = "ideas2";
  snapshot.document.views.allChild = {
    id: "allChild",
    name: "All detail",
    parentViewId: ALL_VIEW_ID,
    nodes: {},
    edges: {},
  };
  snapshot.document.views.independent = {
    id: "independent",
    name: "Independent root",
    nodes: {},
    edges: {},
  };
  const hierarchy = hierarchyManagedViews(managedViews(snapshot, profile));
  assert.equal(hierarchy.matchCount, 7);
  assert.deepEqual(
    hierarchy.rows.map((row) => [row.view.id, row.depth, row.parentId, row.hasChildren]),
    [
      [ALL_VIEW_ID, 0, undefined, true],
      ["allChild", 1, ALL_VIEW_ID, false],
      ["independent", 0, undefined, false],
      ["main", 0, undefined, true],
      ["ideas2", 1, "main", true],
      ["actors", 2, "ideas2", false],
      ["ideas10", 1, "main", false],
    ],
  );
  assert.equal(new Set(hierarchy.rows.map((row) => row.view.id)).size, 7);
  assert(hierarchy.rows.every((row) => row.matches));
});

test("hierarchy search retains the complete ancestor path while counting only direct matches", () => {
  const snapshot = fixture();
  snapshot.document.views.actors.parentViewId = "ideas2";
  const views = managedViews(snapshot, profile);
  const result = hierarchyManagedViews(views, "business actors");
  assert.equal(result.matchCount, 1);
  assert.deepEqual(
    result.rows.map((row) => [row.view.id, row.depth, row.matches, row.hasChildren]),
    [
      ["main", 0, false, true],
      ["ideas2", 1, false, true],
      ["actors", 2, true, false],
    ],
  );
  assert.deepEqual(
    result.rows.filter((row) => row.matches).map((row) => row.view.id),
    groupManagedViews(views, "business actors").flatMap((group) =>
      group.views.map((view) => view.id),
    ),
  );
  assert.deepEqual(hierarchyManagedViews(views, "no-such-view"), { rows: [], matchCount: 0 });
});

test("hierarchy retains every view once when a live snapshot has missing, cyclic, or self parents", () => {
  const snapshot = fixture();
  snapshot.document.views.main.parentViewId = "ideas2";
  snapshot.document.views.ideas10.parentViewId = "missing";
  snapshot.document.views.actors.parentViewId = "actors";
  const views = managedViews(snapshot, profile),
    rows = hierarchyManagedViews(views).rows;
  assert.equal(rows.length, views.length);
  assert.equal(new Set(rows.map((row) => row.view.id)).size, views.length);
  assert.equal(rows.find((row) => row.view.id === "ideas10")?.depth, 0);
  assert.equal(rows.find((row) => row.view.id === "actors")?.depth, 0);
  for (const [index, row] of rows.entries())
    if (row.parentId) {
      const parentIndex = rows.findIndex((candidate) => candidate.view.id === row.parentId);
      assert(parentIndex < index && parentIndex >= 0);
      assert.equal(rows[parentIndex].depth + 1, row.depth);
    }
});

test("dynamic count presentation covers automatic and paused source views without changing their underlying counts", () => {
  const snapshot = fixture();
  snapshot.document.views.ideas2.sources = [{ id: "paused", enabled: false }];
  const views = managedViews(snapshot, profile);
  assert.equal(views.find((view) => view.id === ALL_VIEW_ID)?.dynamic, true);
  assert.equal(views.find((view) => view.id === "ideas2")?.dynamic, true);
  assert.equal(views.find((view) => view.id === "main")?.dynamic, false);
  assert.equal(views.find((view) => view.id === "ideas2")?.nodeCount, 1);
  assert.equal(views.find((view) => view.id === "ideas2")?.hiddenNodeCount, 1);
  snapshot.document.views.ideas2.sources = [];
  assert.equal(isDynamicView(snapshot.document, "ideas2"), false);
});

test("dynamic layout notices omit totals while preserving object identities and actionable details", () => {
  const snapshot = fixture();
  const warnings = [
    "1 manual route keeps its saved bends as endpoints move.",
    "12 manual routes keep their saved bends as endpoints move.",
    "4 manual routes preserved; their endpoints stay fixed while other selected nodes are arranged.",
    "Arrangement left 3 connections without a clear corridor. Node positions were kept and routing was retried at their current positions.",
    "Edge edge-42: no clear distinct endpoint fan; existing route kept.",
  ];
  assert.deepEqual(layoutWarningsForView(snapshot.document, "main", warnings), warnings);
  const expected = [
    "Manual routes keep their saved bends as endpoints move.",
    "Manual routes keep their saved bends as endpoints move.",
    "Manual routes preserved; their endpoints stay fixed while other selected nodes are arranged.",
    "The arrangement left connections without a clear corridor. Node positions were kept and routing was retried at their current positions.",
    warnings[4],
  ];
  assert.deepEqual(layoutWarningsForView(snapshot.document, "ideas2", warnings), expected);
  assert.deepEqual(layoutWarningsForView(snapshot.document, ALL_VIEW_ID, warnings), expected);
  assert.deepEqual(layoutWarningsForView(snapshot.document, "main", warnings, true), expected);
});

test("saving properties changes the selected view atomically while preserving members, geometry, sources, and advanced settings", () => {
  const base = fixture();
  base.document.views.ideas2.layout = {
    preset: "schematic",
    spacing: 72,
    edgeRoles: { reference: { role: "traceability" } },
    routingSpace: "compact",
  };
  const draft = {
    ...viewPropertyDraft(base.document.views.ideas2),
    name: " Renamed ideas ",
    viewTypeId: "actors",
    caption: "both",
    spacing: "",
  };
  const operations = viewPropertyOperations(base, base, "ideas2", draft, profile);
  const updated = applyOperations(base.document, profile, operations);
  const view = updated.views.ideas2;
  assert.equal(view.name, "Renamed ideas");
  assert.equal(view.viewTypeId, "actors");
  assert.deepEqual(view.nodes, base.document.views.ideas2.nodes);
  assert.deepEqual(view.sources, base.document.views.ideas2.sources);
  assert.equal(view.parentViewId, "main");
  assert.deepEqual(view.layout, {
    preset: "schematic",
    edgeRoles: { reference: { role: "traceability" } },
    routingSpace: "compact",
    caption: "both",
  });
  assert.deepEqual(updated.views.main, base.document.views.main);
  assert.deepEqual(updated.entities, base.document.entities);
});

test("saving a draft preserves unrelated concurrent changes, and refuses to overwrite a concurrently edited property", () => {
  const base = fixture(),
    latest = structuredClone(base);
  latest.document.views.main.layout = { direction: "right", spacing: 92 };
  latest.document.views.main.name = "Changed elsewhere";
  latest.checksum = "latest";
  const original = viewPropertyDraft(base.document.views.main);
  const operations = viewPropertyOperations(
    base,
    latest,
    "main",
    { ...original, caption: "hidden" },
    profile,
  );
  assert.deepEqual(operations, [
    {
      kind: "updateViewLayout",
      viewId: "main",
      settings: { direction: "right", spacing: 92, caption: "hidden" },
    },
  ]);
  assert.throws(
    () => viewPropertyOperations(base, latest, "main", { ...original, name: "My name" }, profile),
    /changed elsewhere: name/,
  );
  assert.deepEqual(
    viewPropertyOperations(
      base,
      latest,
      "main",
      { ...original, name: "Changed elsewhere" },
      profile,
    ),
    [],
  );
  latest.document.views.main.layout.caption = "type";
  assert.throws(
    () => viewPropertyOperations(base, latest, "main", { ...original, caption: "hidden" }, profile),
    /changed elsewhere: caption/,
  );
});

test("view properties omit display choices while retaining legacy settings on an ordinary edit", () => {
  const base = fixture();
  const view = base.document.views.ideas2;
  view.layout = {
    caption: "both",
    spacing: 72,
    representation: "structree",
    slotDisplay: "expanded",
    edgeRoles: { reference: { role: "traceability" } },
  };
  view.nodeHints = { a: { pinned: true, slotDisplay: "collapsed" } };
  const initial = viewPropertyDraft(view);
  assert.equal("slotDisplay" in initial, false);
  assert.equal("representation" in initial, false);
  const operations = viewPropertyOperations(
    base,
    base,
    view.id,
    { ...initial, caption: "type" },
    profile,
  );
  const updated = applyOperations(base.document, profile, operations);
  assert.deepEqual(updated.views.ideas2.layout, { ...view.layout, caption: "type" });
  assert.deepEqual(updated.views.ideas2.nodes, view.nodes);
  assert.deepEqual(updated.views.ideas2.nodeHints, view.nodeHints);
  assert.deepEqual(updated.views.ideas2.sources, view.sources);
  assert.deepEqual(updated.entities, base.document.entities);
  assert.deepEqual(updated.relationships, base.document.relationships);
  assert.deepEqual(updated.views.main, base.document.views.main);
  assert.equal(viewLayoutLabel(updated.views.ideas2.layout ?? {}), "Labels: type");
  assert.equal(
    viewLayoutLabel({ representation: "structree", slotDisplay: "expanded" }),
    "Automatic",
  );
});

test("legacy display changes do not create property conflicts or leak back through stale drafts", () => {
  const base = fixture(),
    latest = structuredClone(base),
    initial = viewPropertyDraft(base.document.views.main);
  latest.document.views.main.layout = { slotDisplay: "expanded", representation: "structree" };
  latest.document.views.main.nodeHints = { a: { slotDisplay: "collapsed" } };
  assert(sameViewPropertyDraft(initial, viewPropertyDraft(latest.document.views.main)));
  assert.deepEqual(
    viewPropertyOperations(base, latest, "main", { ...initial, caption: "hidden" }, profile),
    [
      {
        kind: "updateViewLayout",
        viewId: "main",
        settings: { ...latest.document.views.main.layout, caption: "hidden" },
      },
    ],
  );
  const staleDraft = { ...initial, slotDisplay: "collapsed", representation: "presentation" };
  assert.deepEqual(viewPropertyOperations(base, latest, "main", staleDraft, profile), []);
});

test("properties guard computed, removed, and replaced views and validate numeric preferences before submission", () => {
  const base = fixture(),
    draft = viewPropertyDraft(base.document.views.main);
  assert.throws(
    () => viewPropertyOperations(base, base, ALL_VIEW_ID, draft, profile),
    /computed automatically/,
  );
  const removed = structuredClone(base);
  delete removed.document.views.main;
  assert.throws(() => viewPropertyOperations(base, removed, "main", draft, profile), /removed/);
  const other = structuredClone(base);
  other.document.id = "another-model";
  assert.throws(() => viewPropertyOperations(base, other, "main", draft, profile), /model changed/);
  for (const spacing of ["0", "-1", "401", "Infinity", "invalid"])
    assert.throws(
      () => viewPropertyOperations(base, base, "main", { ...draft, spacing }, profile),
      /between 1 and 400/,
    );
  assert.throws(
    () => viewPropertyOperations(base, base, "main", { ...draft, name: "  " }, profile),
    /view name/,
  );
  assert.throws(
    () => viewPropertyOperations(base, base, "main", { ...draft, viewTypeId: "missing" }, profile),
    /available view type/,
  );
  assert.throws(
    () => viewPropertyOperations(base, base, "main", { ...draft, direction: "diagonal" }, profile),
    /valid direction/,
  );
});

test("all four layout directions round-trip through property edits and readable table summaries", () => {
  const base = fixture(),
    draft = viewPropertyDraft(base.document.views.main);
  for (const [direction, label] of viewDirectionOptions) {
    const operations = viewPropertyOperations(base, base, "main", { ...draft, direction }, profile);
    const updated = operations.length
      ? applyOperations(base.document, profile, operations)
      : base.document;
    assert.equal(updated.views.main.layout?.direction ?? "", direction);
    assert.equal(viewPropertyDraft(updated.views.main).direction, direction);
    assert.equal(viewLayoutLabel(updated.views.main.layout ?? {}), label);
    assert.deepEqual(
      updated.views.main.nodes,
      base.document.views.main.nodes,
      "Preferences alone never move nodes.",
    );
  }
  assert.equal(
    viewLayoutLabel({ arrangement: "banded", direction: "up", caption: "both" }),
    "banded · Bottom → top · Labels: both",
  );
});

test("view deletion confirmation names the target, explains child retention, and only warns about that view’s unsaved draft", () => {
  const base = fixture();
  const message = viewDeletionConfirmation(base, "main", true);
  assert.match(message, /“Shared view”/);
  assert.match(message, /All shared objects and relationships remain/);
  assert.match(message, /1 child view will remain without a parent view/);
  assert.match(message, /Unsaved property changes for this view will be discarded/);
  const plain = viewDeletionConfirmation(base, "ideas10");
  assert.doesNotMatch(plain, /Unsaved|child/);
  assert.throws(() => viewDeletionConfirmation(base, ALL_VIEW_ID), /cannot be deleted/);
  assert.throws(() => viewDeletionConfirmation(base, "missing"), /already removed/);
});

test("deleting a saved view retains canonical graph and other occurrences and detaches its child views", () => {
  const base = fixture();
  const linkedProfile = {
    ...profile,
    edgeTypes: [{ id: "reference", label: "Reference", sources: ["idea"], targets: ["actor"] }],
  };
  base.document.relationships.r = {
    id: "r",
    type: "reference",
    sourceId: "a",
    targetId: "b",
    properties: {},
  };
  base.document.views.main.edges.r = {
    id: "r",
    relationshipId: "r",
    sourceOccurrenceId: "a",
    targetOccurrenceId: "b",
  };
  base.document.views.ideas10.edges.r = structuredClone(base.document.views.main.edges.r);
  const next = applyOperations(base.document, linkedProfile, [
    { kind: "deleteView", viewId: "main" },
  ]);
  assert.equal(next.views.main, undefined);
  assert.equal(next.views.ideas2.parentViewId, undefined);
  assert.deepEqual(next.views.ideas2.nodes, base.document.views.ideas2.nodes);
  assert.deepEqual(next.views.ideas10, base.document.views.ideas10);
  assert.deepEqual(next.entities, base.document.entities);
  assert.deepEqual(next.relationships, base.document.relationships);
  assert(Object.keys(next.views).length > 0);
});
