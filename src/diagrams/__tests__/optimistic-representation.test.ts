import assert from "node:assert/strict";
import test from "node:test";
import {
  canRebaseOptimisticOperations,
  projectOptimisticOperations,
} from "../client/optimistic-projection.js";
import { getPresentationMode, setPresentationMode } from "../client/presentation-state.js";
import type { ModelDocument, Operation, Profile } from "../contracts.js";
import { applyOperations } from "../domain.js";
import { allNodeLayout } from "../projections.js";

const profile: Profile = {
  id: "test",
  version: "1.0.0",
  label: "Test",
  description: "",
  constraints: [],
  edgeTypes: [],
  nodeTypes: [{ id: "compact", label: "Compact", shape: "junction", color: "#123456" }],
};
const entity = (id: string) => ({ id, type: "compact", label: id, properties: {} });
function fixture(): ModelDocument {
  return {
    schemaVersion: 1,
    id: "model",
    name: "Model",
    revision: 1,
    profile: { id: "test", version: "1.0.0" },
    entities: { existing: entity("existing"), added: entity("added") },
    relationships: {},
    views: {
      main: {
        id: "main",
        name: "Main",
        layout: { representation: "structree" },
        nodes: { old: { id: "old", entityId: "existing", x: 0, y: 0, width: 45, height: 45 } },
        edges: {},
      },
    },
    allLayout: { nodes: { existing: { x: 0, y: 0, width: 45, height: 45 } }, edges: {} },
  };
}

test("optimistic include keeps canonical sizing independent of legacy view display settings", () => {
  const base = fixture(),
    before = structuredClone(base);
  const operations: Operation[] = [
    { kind: "includeObjects", viewId: "main", entityIds: ["added"], position: { x: 200, y: 80 } },
  ];
  const optimistic = projectOptimisticOperations(base, operations, profile).document;
  const saved = applyOperations(base, profile, operations);
  assert.deepEqual(optimistic.views.main.nodes, saved.views.main.nodes);
  assert.deepEqual(optimistic.views.main.nodes.added, {
    id: "added",
    entityId: "added",
    x: 200,
    y: 80,
    width: 30,
    height: 30,
  });
  assert.deepEqual(optimistic.views.main.nodes.old, base.views.main.nodes.old);
  assert.deepEqual(base, before);

  const changed = structuredClone(base);
  changed.views.main.layout = { representation: "presentation" };
  assert.equal(
    canRebaseOptimisticOperations(base, changed, operations, profile),
    true,
    "obsolete view display settings no longer affect canonical placement",
  );
  const captions = structuredClone(base);
  captions.views.main.layout = { representation: "structree", caption: "type" };
  assert.equal(canRebaseOptimisticOperations(base, captions, operations, profile), true);
});

test("global mode and obsolete All model display settings never materialize or resize canonical bounds", () => {
  const base = fixture(),
    originalLayout = allNodeLayout(base, profile);
  assert.equal(originalLayout.added.width, 30);
  const switchRepresentation: Operation[] = [
    { kind: "updateViewLayout", viewId: "@all", settings: { representation: "structree" } },
  ];
  const optimistic = projectOptimisticOperations(base, switchRepresentation, profile).document;
  const saved = applyOperations(base, profile, switchRepresentation);
  assert.deepEqual(optimistic.allLayout?.nodes, saved.allLayout?.nodes);
  assert.deepEqual(optimistic.allLayout?.nodes, base.allLayout?.nodes);
  assert.deepEqual(allNodeLayout(optimistic, profile), originalLayout);
  assert.deepEqual(base.allLayout?.nodes, { existing: { x: 0, y: 0, width: 45, height: 45 } });

  const previous = getPresentationMode();
  try {
    setPresentationMode("structree-with-slots");
    const create: Operation[] = [{ kind: "createEntity", entity: entity("new") }];
    const workingCreated = projectOptimisticOperations(optimistic, create, profile).document;
    const savedCreated = applyOperations(saved, profile, create);
    assert.deepEqual(workingCreated.allLayout?.nodes, savedCreated.allLayout?.nodes);
    assert.equal(workingCreated.allLayout?.nodes.new.width, 30);
    assert.equal(workingCreated.allLayout?.nodes.new.height, 30);
    assert.deepEqual(workingCreated.allLayout?.nodes.added, originalLayout.added);
  } finally {
    setPresentationMode(previous);
  }
});
