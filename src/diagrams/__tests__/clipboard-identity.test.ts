import assert from "node:assert/strict";
import test from "node:test";
import { identityPage } from "../client/identity-picker-model.js";
import { projectOptimisticOperations } from "../client/optimistic-projection.js";
import { composeModelProfile } from "../composition.js";
import { applyOperations, createDocument } from "../domain.js";
import { cloneSelection, restoreOperations, reuseSelection } from "../editing.js";
import { ProfileRegistry } from "../profiles.js";

function fixture() {
  const registry = new ProfileRegistry(),
    base = registry.get("universal");
  const profile = composeModelProfile(
    { profile: { id: base.id, version: base.version } },
    registry.list(),
  );
  const type = profile.nodeTypes.find((type) => (type.localTypeId ?? type.id) === "concept")!.id;
  const edgeType = profile.edgeTypes.find((type) => type.universalKind === "relates")!.id;
  const document = applyOperations(
    createDocument({ id: "clipboard", name: "Clipboard", profileId: profile.id }, profile),
    profile,
    [
      { kind: "createEntity", entity: { id: "a", type, label: "Same label", properties: {} } },
      { kind: "createEntity", entity: { id: "b", type, label: "Same label", properties: {} } },
      {
        kind: "createRelationship",
        relationship: {
          id: "r",
          type: edgeType,
          sourceId: "a",
          targetId: "b",
          properties: {},
          assertion: {
            origin: "authored",
            reviewState: "proposed",
            evidence: [{ reference: "https://example.test/evidence", locator: "Section 2" }],
          },
        },
      },
      {
        kind: "addNodeOccurrence",
        viewId: "main",
        occurrence: { id: "a1", entityId: "a", x: 10, y: 20, width: 120, height: 60 },
        includeRelations: false,
      },
      {
        kind: "addNodeOccurrence",
        viewId: "main",
        occurrence: { id: "b1", entityId: "b", x: 300, y: 40, width: 120, height: 60 },
        includeRelations: false,
      },
      {
        kind: "addEdgeOccurrence",
        viewId: "main",
        occurrence: {
          id: "r1",
          relationshipId: "r",
          sourceOccurrenceId: "a1",
          targetOccurrenceId: "b1",
          routingPoints: [{ x: 150, y: 50 }],
        },
      },
      { kind: "createView", viewId: "second", name: "Second" },
    ],
  );
  let serial = 0;
  return { document, profile, id: (prefix: string) => `${prefix}-${++serial}` };
}

test("copy and cut/paste reuse source identities, current values, annotation and relation ownership", () => {
  const f = fixture();
  const latest = applyOperations(f.document, f.profile, [
    { kind: "updateEntity", entityId: "a", label: "Changed after copy" },
    { kind: "removeOccurrence", viewId: "main", occurrenceId: "a1" },
    { kind: "removeOccurrence", viewId: "main", occurrenceId: "b1" },
  ]);
  const plan = reuseSelection(
    f.document,
    f.profile,
    "main",
    ["node:a1", "node:b1"],
    { x: 20, y: 30 },
    f.id,
    { document: latest, viewId: "second", profile: f.profile },
  );
  assert(
    plan.operations.every((operation) =>
      ["addNodeOccurrence", "addEdgeOccurrence", "updateViewLayout"].includes(operation.kind),
    ),
  );
  const pasted = applyOperations(latest, f.profile, plan.operations);
  assert.deepEqual(pasted.entities, latest.entities);
  assert.deepEqual(pasted.relationships, latest.relationships);
  assert.equal(pasted.entities.a.label, "Changed after copy");
  assert.equal(Object.keys(pasted.views.main.nodes).length, 0);
  assert.deepEqual(
    Object.values(pasted.views.second.nodes)
      .map((node) => node.entityId)
      .sort(),
    ["a", "b"],
  );
  assert.equal(Object.values(pasted.views.second.edges)[0].relationshipId, "r");
  assert.deepEqual(Object.values(pasted.views.second.edges)[0].routingPoints, [{ x: 170, y: 80 }]);
});

test("same-view paste adds occurrences; All model reveals without moving; cross-model and missing identity fail", () => {
  const f = fixture();
  const plan = reuseSelection(f.document, f.profile, "main", ["edge:r1"], { x: 20, y: 30 }, f.id);
  const pasted = applyOperations(f.document, f.profile, plan.operations);
  assert.equal(Object.keys(pasted.entities).length, 2);
  assert.equal(Object.keys(pasted.relationships).length, 1);
  assert.equal(Object.keys(pasted.views.main.nodes).length, 4);
  assert.equal(Object.keys(pasted.views.main.edges).length, 2);
  const all = reuseSelection(f.document, f.profile, "main", ["edge:r1"], { x: 90, y: 90 }, f.id, {
    document: pasted,
    viewId: "@all",
  });
  assert.deepEqual(all.operations, []);
  assert.deepEqual(all.selection.sort(), ["edge:r", "node:a", "node:b"]);
  assert.throws(
    () =>
      reuseSelection(f.document, f.profile, "main", ["edge:r1"], { x: 0, y: 0 }, f.id, {
        document: { ...pasted, id: "other" },
        viewId: "main",
      }),
    /same model/,
  );
  const deleted = applyOperations(f.document, f.profile, [
    { kind: "deleteEntity", entityId: "a", cascade: true },
  ]);
  assert.throws(
    () =>
      reuseSelection(f.document, f.profile, "main", ["node:a1"], { x: 0, y: 0 }, f.id, {
        document: deleted,
        viewId: "main",
      }),
    /unavailable/,
  );
});

test("explicit duplicate makes new identities and assertion survives duplicate, optimistic patch, Undo and clear", () => {
  const f = fixture();
  const duplicate = cloneSelection(
    f.document,
    f.profile,
    "main",
    ["edge:r1"],
    { x: 20, y: 30 },
    f.id,
  );
  const cloned = applyOperations(f.document, f.profile, duplicate.operations);
  assert.equal(Object.keys(cloned.entities).length, 4);
  assert.equal(Object.keys(cloned.relationships).length, 2);
  const copy = Object.values(cloned.relationships).find((edge) => edge.id !== "r")!;
  assert.deepEqual(copy.assertion, f.document.relationships.r.assertion);
  assert.notEqual(copy.sourceId, "a");
  const annotation = {
    origin: "authored" as const,
    reviewState: "accepted" as const,
    reason: "Reviewed source",
  };
  const operations = [
    { kind: "updateRelationship" as const, relationshipId: "r", assertion: annotation },
  ];
  const optimistic = projectOptimisticOperations(f.document, operations, f.profile).document;
  assert.deepEqual(optimistic.relationships.r.assertion, annotation);
  const changed = applyOperations(f.document, f.profile, operations);
  const undo = restoreOperations(changed, f.document, f.profile);
  assert.deepEqual(
    applyOperations(changed, f.profile, undo).relationships.r.assertion,
    f.document.relationships.r.assertion,
  );
  assert.equal(
    projectOptimisticOperations(
      changed,
      [{ kind: "updateRelationship", relationshipId: "r", assertion: null }],
      f.profile,
    ).document.relationships.r.assertion,
    undefined,
  );
});

test("identity search distinguishes colliding labels and reaches objects beyond the first page", () => {
  const choices = Array.from({ length: 93 }, (_, index) => ({
    id: `id-${index}`,
    label: "Same label",
    type: index % 2 ? "Task" : "Memory",
    owner: "Example",
  }));
  assert.equal(identityPage(choices, "", 60, 30).items[0].id, "id-60");
  assert.equal(identityPage(choices, "", 90, 30).items.length, 3);
  assert.deepEqual(
    identityPage(choices, "id-91 task").items.map((item) => item.id),
    ["id-91"],
  );
  assert.equal(identityPage(choices, "memory").total, 47);
});
