import assert from "node:assert/strict";
import test from "node:test";
import { EditorUI } from "../client/editor-ui.js";
import { LAYOUT_DIRECTIONS, type ModelDocument } from "../contracts.js";
import { applyOperations, createDocument } from "../domain.js";
import { planFiniteLayout } from "../finite-layout.js";
import { defaultLayoutOptions, layoutActionOptions } from "../layout-actions.js";
import { layoutPrimary } from "../layout-direction.js";
import { planSnapshotLayout } from "../layout-planning.js";
import { ProfileRegistry } from "../profiles.js";
import { placeAddedOccurrences } from "../view-evolution/placement.js";

const profile = new ProfileRegistry().get("archimate4");
const layoutId = "archimate.process-spine";
function chain(): ModelDocument {
  const doc = createDocument({ id: "chain", name: "Chain", profileId: profile.id }, profile);
  const view = doc.views.main;
  view.viewTypeId = "process";
  for (const [index, id] of ["receive", "check", "finish"].entries()) {
    doc.entities[id] = { id, type: "process", label: id, properties: {} };
    view.nodes[id] = { id, entityId: id, x: index * 310, y: 90, width: 120, height: 62 };
  }
  for (const [sourceId, targetId] of [
    ["receive", "check"],
    ["check", "finish"],
  ]) {
    const id = `to-${targetId}`;
    doc.relationships[id] = { id, sourceId, targetId, type: "triggering", properties: {} };
    view.edges[id] = {
      id,
      relationshipId: id,
      sourceOccurrenceId: sourceId,
      targetOccurrenceId: targetId,
    };
  }
  return doc;
}

test("new ArchiMate hierarchy follows Triggering and preserves semantic arrows", async () => {
  const doc = chain();
  const action = layoutActionOptions(doc, profile, "main", { preset: "hierarchy" });
  const plan = await planFiniteLayout(doc, profile, "main", action);
  const result = applyOperations(doc, profile, plan.operations);
  const { receive, check, finish } = result.views.main.nodes;
  assert(receive.x < check.x && check.x < finish.x);
  assert.deepEqual(result.relationships, doc.relationships);
  assert.equal(result.views.main.layout?.relationDirection, "forward");
  assert.equal(defaultLayoutOptions(doc, profile, "main").algorithm, "schematic");
});

test("ArchiMate actions protect geometry by default and accept explicit opt-outs", () => {
  const doc = chain();
  for (const preset of ["hierarchy", "flow", "route"] as const) {
    const action = layoutActionOptions(doc, profile, "main", { preset });
    assert.equal(action.respectPins, true);
    assert.equal(action.preserveManualRoutes, true);
    if (preset !== "route") assert.equal(action.preserveGroups, true);
    const explicit = layoutActionOptions(doc, profile, "main", {
      preset,
      preserveManualRoutes: false,
      respectPins: false,
      preserveGroups: false,
      relationDirection: "reverse",
      direction: "up",
    });
    assert.equal(explicit.respectPins, false);
    assert.equal(explicit.preserveManualRoutes, false);
    assert.equal(explicit.preserveGroups, false);
    assert.equal(explicit.relationDirection, "reverse");
    assert.equal(explicit.direction, "up");
  }
});

test("typed API respects saved order and protects manual endpoints and pins on omission", async () => {
  const doc = chain(),
    view = doc.views.main;
  view.layout = { direction: "up", relationDirection: "reverse" };
  view.nodeHints = { receive: { pinned: true } };
  view.edges["to-finish"].routeMode = "manual";
  view.edges["to-finish"].routingPoints = [{ x: 510, y: 121 }];
  const result = await planSnapshotLayout({ document: doc, checksum: "a".repeat(64) }, profile, {
    viewId: "main",
    options: { algorithm: "typed", layoutId, routeEdges: false },
  });
  const saved = applyOperations(doc, profile, result.plan.operations).views.main;
  assert.deepEqual(saved.nodes, view.nodes);
  assert.deepEqual(saved.edges["to-finish"], view.edges["to-finish"]);
  assert.equal(saved.layout?.direction, "up");
  assert.equal(saved.layout?.relationDirection, "reverse");
});

test("opening a fix with pending geometry does not flush live layout or submit changes", async () => {
  const snapshot = { document: chain(), checksum: "a".repeat(64) };
  const notices: string[] = [];
  const context = {
    snapshot: () => snapshot,
    profile: () => profile,
    viewId: () => "main",
    ready: () => true,
    pending: () => true,
    canvas: () => undefined,
    beforeNodeAction: () => assert.fail("Preview must not flush live positions"),
    submit: () => assert.fail("Preview must not submit changes"),
    notify: (message: string) => notices.push(message),
  };
  // Exercise the command boundary without mounting the editor or opening a dialog.
  const receiver = Object.create(EditorUI.prototype, { context: { value: context } });
  await Reflect.apply(EditorUI.prototype.previewFix, receiver, ["size-peers", "Match peers"]);
  assert.match(notices[0], /pending|live layout/i);
});

for (const step of ["planning", "confirmation"] as const)
  test(`a change during fix ${step} prevents stale submission`, async () => {
    const document = chain();
    document.views.main.nodes.check.width = 140;
    const snapshot = { document, checksum: "a".repeat(64) };
    const notices: string[] = [];
    let pending = false;
    let confirmed = false;
    const context = {
      snapshot: () => snapshot,
      profile: () => profile,
      viewId: () => "main",
      ready: () => true,
      pending: () => pending,
      canvas: () => undefined,
      submit: () => assert.fail("Stale fix submitted"),
      notify: (message: string) => notices.push(message),
    };
    const receiver = Object.create(EditorUI.prototype, {
      context: { value: context },
      confirmLayoutFix: {
        value: async () => {
          confirmed = true;
          pending = true;
          return true;
        },
      },
    });
    const preview = Reflect.apply(EditorUI.prototype.previewFix, receiver, [
      "size-peers",
      "Match peers",
      { document, viewId: "main", nodeIds: ["receive", "check"] },
    ]);
    if (step === "planning") pending = true;
    await preview;
    assert.equal(confirmed, step === "confirmation");
    assert.match(notices[0], /changed/i);
  });

for (const placement of [
  { preset: "typed", typedLayout: { id: layoutId, version: 2 } },
  { preset: "layered-enhanced" },
  {},
] as const)
  test(`routing alone retains saved ${"preset" in placement ? placement.preset : "classic"} placement preferences on apply`, async () => {
    const doc = chain();
    const layout = {
      ...placement,
      direction: "right",
      relationDirection: "reverse",
      minimumNodeDistance: 64,
      spacing: 120,
      layerWrapping: false,
      maxLayerSpan: 800,
      edgeLengthPriority: "total-first",
    } as const;
    doc.views.main.layout = layout;
    const options = layoutActionOptions(doc, profile, "main", {
      preset: "route",
      spacing: 70,
      relationDirection: "forward",
      minimumNodeDistance: 32,
      connectionRouting: "perpendicular",
    });
    const plan = await planFiniteLayout(doc, profile, "main", options);
    const saved = applyOperations(doc, profile, plan.operations).views.main;
    assert.deepEqual(saved.nodes, doc.views.main.nodes);
    assert.equal(saved.layout?.preset, "preset" in placement ? placement.preset : undefined);
    assert.equal(saved.layout?.connectionRouting, "perpendicular");
    for (const [key, value] of Object.entries(layout))
      assert.deepEqual(saved.layout?.[key as keyof typeof layout], value, key);
  });

test("readability mode reports whole-view metrics and uses only presentation changes", async () => {
  const doc = chain();
  doc.views.main.nodes.receive.x = 950;
  doc.views.main.layout = { spacing: 106 };
  const result = await planSnapshotLayout({ document: doc, checksum: "a".repeat(64) }, profile, {
    viewId: "main",
    options: { algorithm: "typed", layoutId, readabilityFirst: true },
  });
  assert.equal(result.readability?.before.backwards, 1);
  assert.equal(result.readability?.after.backwards, 0);
  assert.equal(result.readability?.complete, true);
  const saved = applyOperations(doc, profile, result.changeSet.operations);
  assert.deepEqual(saved.relationships, doc.relationships);
  assert.equal(saved.views.main.layout?.minimumNodeDistance, 40);
  assert.equal(saved.views.main.layout?.spacing, 106);
  assert.equal(saved.views.main.layout?.connectionRouting, "perpendicular");
  assert.equal(doc.views.main.nodes.receive.x, 950);
});

for (const direction of LAYOUT_DIRECTIONS)
  for (const relationDirection of ["reverse", "forward"] as const)
    test(`stable insertion matches full typed layout: ${direction}, ${relationDirection}`, async () => {
      const doc = chain(),
        view = doc.views.main;
      view.layout = {
        preset: "typed",
        typedLayout: { id: layoutId, version: 2 },
        direction,
        relationDirection,
      };
      view.nodes.receive.x = 1600;
      const before = structuredClone(view);
      delete before.nodes.finish;
      delete before.edges["to-finish"];
      const inserted = placeAddedOccurrences(doc, profile, before, view).view;
      assert.deepEqual(inserted.nodes.check, before.nodes.check);
      const options = defaultLayoutOptions(doc, profile, "main");
      const plan = await planFiniteLayout(doc, profile, "main", options);
      const tidy = applyOperations(doc, profile, plan.operations).views.main;
      for (const { nodes } of [tidy, inserted])
        assert.equal(
          layoutPrimary(nodes.finish, direction) > layoutPrimary(nodes.check, direction),
          relationDirection === "forward",
        );
    });
