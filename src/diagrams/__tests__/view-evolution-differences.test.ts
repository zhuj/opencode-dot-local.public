import assert from "node:assert/strict";
import { test } from "node:test";
import type { DiagramView, ModelDocument, Profile } from "../contracts.js";
import { describeViewDifferences } from "../view-evolution/differences.js";
import { resolveViewGeneration } from "../view-evolution/state.js";

const profile: Profile = {
  id: "review-types",
  version: "1.0.0",
  label: "Review types",
  description: "Mixed subsystem view fixture",
  constraints: [],
  nodeTypes: [
    { id: "sequence:event", label: "Event", shape: "ellipse", color: "#475c7c" },
    { id: "estimation:task", label: "Task", shape: "rect", color: "#475c7c" },
  ],
  edgeTypes: [
    {
      id: "universal:relates",
      label: "Relates to",
      sources: ["sequence:event", "estimation:task"],
      targets: ["sequence:event", "estimation:task"],
    },
    {
      id: "sequence:precedes",
      label: "Precedes",
      sources: ["sequence:event"],
      targets: ["sequence:event"],
    },
  ],
  viewTypes: [
    {
      id: "sequence:interaction",
      label: "Sequence interaction",
      nodeTypes: ["sequence:event"],
      edgeTypes: ["universal:relates"],
    },
  ],
};

function fixture(): { document: ModelDocument; view: DiagramView } {
  const document: ModelDocument = {
    schemaVersion: 1,
    id: "review",
    name: "Review",
    revision: 1,
    profile: { id: profile.id, version: profile.version },
    entities: Object.fromEntries(
      ["send", "receive", "estimate", "other-estimate"].map((id) => [
        id,
        {
          id,
          label: id,
          type: id.includes("estimate") ? "estimation:task" : "sequence:event",
          properties: {},
        },
      ]),
    ),
    relationships: {
      compatible: {
        id: "compatible",
        type: "universal:relates",
        sourceId: "send",
        targetId: "receive",
        properties: {},
      },
      "foreign-source": {
        id: "foreign-source",
        type: "universal:relates",
        sourceId: "estimate",
        targetId: "send",
        properties: {},
      },
      "foreign-target": {
        id: "foreign-target",
        type: "universal:relates",
        sourceId: "send",
        targetId: "estimate",
        properties: {},
      },
      "foreign-type": {
        id: "foreign-type",
        type: "sequence:precedes",
        sourceId: "send",
        targetId: "receive",
        properties: {},
      },
    },
    views: {},
  };
  const view: DiagramView = {
    id: "main",
    name: "Sequence interaction",
    viewTypeId: "sequence:interaction",
    sources: [{ id: "all", name: "All objects", viewTypeId: "general" }],
    nodes: Object.fromEntries(
      Object.keys(document.entities).map((id) => [
        id,
        { id, entityId: id, x: 0, y: 0, width: 120, height: 60 },
      ]),
    ),
    edges: Object.fromEntries(
      Object.values(document.relationships).map((edge) => [
        edge.id,
        {
          id: edge.id,
          relationshipId: edge.id,
          sourceOccurrenceId: edge.sourceId,
          targetOccurrenceId: edge.targetId,
        },
      ]),
    ),
    sourceMembership: {
      nodeIds: Object.keys(document.entities),
      edgeIds: Object.keys(document.relationships),
    },
  };
  view.generation = resolveViewGeneration(view);
  view.generation.policy = "review";
  document.views.main = view;
  return { document, view };
}

test("type-hidden generated members are retained without offering invalid manual promotion", () => {
  const { document, view } = fixture();
  const original = structuredClone(document);
  const { differences } = describeViewDifferences(document, profile, view, view);
  const hidden = differences.find(
    (change) => change.kind === "node" && change.objectId === "estimate",
  )!;
  assert.equal(hidden.action, "hidden");
  assert.equal(hidden.canKeep, false);
  assert.equal(hidden.canExclude, true);
  assert(hidden.reasons.some((reason) => reason.code === "type-hidden"));
  assert.equal(differences.find((change) => change.objectId === "send")?.canKeep, true);
  assert.deepEqual(
    document,
    original,
    "reviewing choices preserves canonical objects, source support and retained occurrences",
  );
});

test("manual relationship choices require the relationship type and both endpoint types to fit the view", () => {
  const { document, view } = fixture();
  const { differences } = describeViewDifferences(document, profile, view, view);
  const canKeep = (id: string) =>
    differences.find((change) => change.kind === "edge" && change.objectId === id)?.canKeep;
  assert.equal(canKeep("compatible"), true);
  assert.equal(canKeep("foreign-source"), false);
  assert.equal(canKeep("foreign-target"), false);
  assert.equal(canKeep("foreign-type"), false);

  const general = { ...view, viewTypeId: "general" };
  const all = describeViewDifferences(document, profile, general, general).differences;
  assert(
    all.every((change) => change.canKeep),
    "General still allows promotion of every available generated member",
  );
});

test("excluded objects without occurrences obey the same manual membership restrictions", () => {
  const { document, view } = fixture();
  view.nodes = {};
  view.edges = {};
  view.sourceMembership = { nodeIds: [], edgeIds: [] };
  delete view.generation;
  view.generation = resolveViewGeneration(view);
  view.generation.overrides = {
    excludedEntityIds: ["send", "estimate"],
    excludedRelationshipIds: ["compatible", "foreign-target", "foreign-type"],
  };
  const { differences } = describeViewDifferences(document, profile, view, view);
  assert(differences.every((change) => change.action === "exclude" && !change.canExclude));
  assert.deepEqual(
    Object.fromEntries(differences.map((change) => [change.objectId, change.canKeep])),
    {
      send: true,
      estimate: false,
      compatible: true,
      "foreign-target": false,
      "foreign-type": false,
    },
  );
});

test("compatible members removed by a source filter can still be kept manually", () => {
  const { document, view } = fixture();
  const after = structuredClone(view);
  delete after.nodes.send;
  after.edges = {};
  after.sourceMembership = { nodeIds: Object.keys(after.nodes), edgeIds: [] };
  delete after.generation!.support.nodes.send;
  after.generation!.support.edges = {};
  const { differences } = describeViewDifferences(document, profile, view, after);
  const removed = differences.find(
    (change) => change.kind === "node" && change.objectId === "send",
  )!;
  assert.equal(removed.action, "remove");
  assert.equal(removed.canKeep, true);
  assert(removed.reasons.some((reason) => reason.code === "unmatched"));
  assert.equal(
    differences.find((change) => change.objectId === "compatible")?.canKeep,
    true,
    "a compatible relationship can restore its compatible endpoint occurrences",
  );
});
