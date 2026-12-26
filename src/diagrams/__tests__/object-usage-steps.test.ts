import assert from "node:assert/strict";
import test from "node:test";
import { infoUsage } from "../client/preview-neighborhood.js";
import type { ModelDocument, Profile } from "../contracts.js";
import { ALL_VIEW_ID, getObjectUsage, objectUsageSteps, projectView } from "../projections.js";

function fixture(): { model: ModelDocument; profile: Profile } {
  const profile: Profile = {
    id: "usage-fixture",
    version: "1.0.0",
    label: "Usage fixture",
    description: "Separate visible and hidden membership without a built-in vocabulary.",
    nodeTypes: [
      { id: "task", label: "Task", shape: "rect", color: "#52657C" },
      { id: "milestone", label: "Milestone", shape: "diamond", color: "#52657C" },
    ],
    edgeTypes: [
      { id: "dependsOn", label: "Depends on", sources: ["task"], targets: ["task", "milestone"] },
    ],
    viewTypes: [
      { id: "tasks-only", label: "Tasks only", nodeTypes: ["task"], edgeTypes: ["dependsOn"] },
    ],
    constraints: [],
  };
  const model: ModelDocument = {
    schemaVersion: 1,
    id: "usage",
    name: "Usage",
    revision: 1,
    profile: { id: profile.id, version: profile.version },
    entities: {
      a: { id: "a", type: "task", label: "A", properties: {} },
      b: { id: "b", type: "task", label: "B", properties: {} },
      m: { id: "m", type: "milestone", label: "M", properties: {} },
    },
    relationships: {
      ab: { id: "ab", type: "dependsOn", sourceId: "a", targetId: "b", properties: {} },
      am: { id: "am", type: "dependsOn", sourceId: "a", targetId: "m", properties: {} },
    },
    views: {},
  };
  for (const id of ["general", "filtered"])
    model.views[id] = {
      id,
      name: id,
      viewTypeId: id === "general" ? "general" : "tasks-only",
      nodes: {
        a1: { id: "a1", entityId: "a", x: 0, y: 0, width: 100, height: 40 },
        a2: { id: "a2", entityId: "a", x: 0, y: 80, width: 100, height: 40 },
        b1: { id: "b1", entityId: "b", x: 200, y: 0, width: 100, height: 40 },
        m1: { id: "m1", entityId: "m", x: 200, y: 80, width: 100, height: 40 },
      },
      edges: {
        ab1: {
          id: "ab1",
          relationshipId: "ab",
          sourceOccurrenceId: "a1",
          targetOccurrenceId: "b1",
        },
        ab2: {
          id: "ab2",
          relationshipId: "ab",
          sourceOccurrenceId: "a2",
          targetOccurrenceId: "b1",
        },
        am1: {
          id: "am1",
          relationshipId: "am",
          sourceOccurrenceId: "a1",
          targetOccurrenceId: "m1",
        },
      },
    };
  return { model, profile };
}

test("usage retains duplicate occurrences, hidden membership and per-view relationship visibility", () => {
  const { model, profile } = fixture();
  const usage = getObjectUsage(model, profile, "a");
  assert.deepEqual(
    usage.views.map((view) => view.viewId),
    [ALL_VIEW_ID, "general", "filtered"],
  );
  assert.deepEqual(usage.views[1].occurrenceIds, ["a1", "a2"]);
  assert.deepEqual(
    usage.views[2].related.map((edge) => [edge.relationshipId, edge.visible]),
    [
      ["ab", true],
      ["am", false],
    ],
  );
  for (const id of ["a", "b", "m", "ab", "am"])
    for (const view of getObjectUsage(model, profile, id).views) {
      const projection = projectView(model, profile, view.viewId);
      const visible = id in model.entities ? projection.nodes : projection.edges;
      assert.deepEqual(
        view.visibleOccurrenceIds,
        view.occurrenceIds.filter((id) => Object.hasOwn(visible, id)),
      );
    }
  const hidden = getObjectUsage(model, profile, "m").views[2];
  assert.deepEqual(hidden.occurrenceIds, ["m1"]);
  assert.deepEqual(hidden.visibleOccurrenceIds, []);
});

test("Info only offers All model when it adds direct connections to the current view", () => {
  const { model, profile } = fixture();
  const general = projectView(model, profile, "general");
  const filtered = projectView(model, profile, "filtered");
  const usage = getObjectUsage(model, profile, "a");
  const saved = ["general", "filtered"];
  const views = (id: string, view = general) =>
    infoUsage(getObjectUsage(model, profile, id), view).views.map((entry) => entry.viewId);
  assert.deepEqual(views("a"), saved);
  assert.deepEqual(views("a", projectView(model, profile, ALL_VIEW_ID)), saved);
  assert.deepEqual(views("a", filtered), [ALL_VIEW_ID, ...saved]);
  assert.deepEqual(views("b", filtered), saved, "unrelated omissions do not count");
  assert.deepEqual(views("ab", filtered), saved, "the edge already shows both endpoints");
  assert.deepEqual(views("am", filtered), [ALL_VIEW_ID, ...saved]);
  const onlyAB = { ...general, edges: filtered.edges };
  assert.deepEqual(views("a", onlyAB), [ALL_VIEW_ID, ...saved], "missing edge, both nodes present");
  assert.deepEqual(views("m", onlyAB), [ALL_VIEW_ID, ...saved], "incoming edge");
  const info = infoUsage(usage, onlyAB);
  assert.equal(info.views[1].related[1].visible, false);
  assert.equal(usage.views[1].related[1].visible, true);
  assert.equal(usage.views.length, 3, "other usage surfaces retain All model");
});

test("membership queries never read or compute model layout", () => {
  const { model, profile } = fixture();
  Object.defineProperty(model, "allLayout", {
    get() {
      throw new Error("Geometry must not be read for usage.");
    },
  });
  assert.equal(getObjectUsage(model, profile, "a").views.length, 3);
  assert.equal(getObjectUsage(model, profile, "ab").views.length, 3);
});

test("large view membership can pause in bounded batches and resume with equivalent results", () => {
  const { model, profile } = fixture();
  for (let index = 0; index < 4096; index++) {
    const id = `copy-${index}`;
    model.views.general.nodes[id] = { ...model.views.general.nodes.a1, id };
  }
  const steps = objectUsageSteps(model, profile, "a");
  let next = steps.next(),
    pauses = 0;
  while (!next.done) {
    pauses++;
    next = steps.next();
  }
  assert.ok(pauses >= 32);
  assert.deepEqual(next.value, getObjectUsage(model, profile, "a"));
});
