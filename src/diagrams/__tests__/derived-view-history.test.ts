import assert from "node:assert/strict";
import { test } from "node:test";
import { EditHistory } from "../client/edit-history.js";
import type { IdleWorkScope } from "../client/idle-work.js";
import { projectOptimisticOperations } from "../client/optimistic-projection.js";
import type { ModelDocument, ModelSnapshot, Operation } from "../contracts.js";
import { applyOperations, createDocument } from "../domain.js";
import { ProfileRegistry } from "../profiles.js";
import { checksumDocument } from "../storage.js";

const profile = new ProfileRegistry().get("mindmap");
const work: IdleWorkScope = { schedule() {}, cancel() {}, dispose() {} };
const observed = (document: ModelDocument): ModelSnapshot => ({
  document,
  checksum: checksumDocument(document),
});
function fixture(): ModelSnapshot {
  return observed(
    applyOperations(
      createDocument(
        { id: "derived-history", name: "Derived history", profileId: profile.id },
        profile,
      ),
      profile,
      [
        { kind: "createEntity", entity: { id: "a", type: "topic", label: "A", properties: {} } },
        { kind: "createEntity", entity: { id: "b", type: "topic", label: "B", properties: {} } },
      ],
    ),
  );
}
const source: Operation = {
  kind: "setViewSources",
  viewId: "main",
  sources: [{ id: "source-a", expression: '{nodeIds:["a"],edgeIds:[]}' }],
};
const selection = new Map([["main", { entityIds: ["a"], relationshipIds: [] }]]);

test("Undo and Redo source save restore the server-derived occurrences omitted from optimistic projection", async () => {
  const before = fixture(),
    history = new EditHistory(
      () => {},
      () => {},
      work,
    );
  const local = {
    ...before,
    document: projectOptimisticOperations(before.document, [source], profile).document,
  };
  const receipt = observed(
    applyOperations(before.document, profile, [source], { viewSourceSelections: selection }),
  );
  assert.equal(Object.keys(local.document.views.main.nodes).length, 0);
  assert.equal(Object.keys(receipt.document.views.main.nodes).length, 1);
  history.observe(before);
  history.local("source-save", before, local, [source]);
  history.accept("source-save", before.checksum, receipt, before);
  history.observe(receipt);
  let current = receipt;
  const submit = async (operations: Operation[], base: ModelSnapshot) =>
    (current = observed(applyOperations(base.document, profile, operations)));
  await history.replay("undo", current, profile, submit);
  assert.deepEqual(current.document.views.main, before.document.views.main);
  await history.replay("redo", current, profile, submit);
  assert.deepEqual(current.document.views.main, receipt.document.views.main);
  assert.deepEqual(current.document.entities, before.document.entities);
});

test("derived refresh inverse captures geometry at actual command admission while preserving unrelated foreign edits", async () => {
  const before = observed(
    applyOperations(fixture().document, profile, [source], { viewSourceSelections: selection }),
  );
  const nodeId = Object.keys(before.document.views.main.nodes)[0];
  const operation: Operation = { kind: "refreshViewSources", viewId: "main" };
  const local = {
    ...before,
    document: projectOptimisticOperations(before.document, [operation], profile).document,
  };
  const actual = observed(
    applyOperations(before.document, profile, [
      {
        kind: "updateNodeOccurrence",
        viewId: "main",
        occurrenceId: nodeId,
        bounds: {
          x: 641,
          y: 287,
          width: before.document.views.main.nodes[nodeId].width,
          height: before.document.views.main.nodes[nodeId].height,
        },
      },
      { kind: "updateEntity", entityId: "b", label: "Edited elsewhere" },
    ]),
  );
  const receipt = observed(
    applyOperations(actual.document, profile, [operation], {
      viewSourceSelections: new Map([["main", { entityIds: [], relationshipIds: [] }]]),
    }),
  );
  const history = new EditHistory(
    () => {},
    () => {},
    work,
  );
  history.observe(before);
  history.local("refresh", before, local, [operation]);
  history.accept("refresh", actual.checksum, receipt, actual);
  history.observe(receipt);
  let restored: ModelSnapshot | undefined;
  await history.replay("undo", receipt, profile, async (operations, base) => {
    restored = observed(applyOperations(base.document, profile, operations));
    return restored;
  });
  assert(restored);
  assert.deepEqual(restored.document.views.main, actual.document.views.main);
  assert.equal(restored.document.entities.b.label, "Edited elsewhere");
});

test("exact external command receipts are undoable without adopting later unrelated changes", async () => {
  const before = fixture();
  const receipt = observed(
    applyOperations(before.document, profile, [source], { viewSourceSelections: selection }),
  );
  const current = observed(
    applyOperations(receipt.document, profile, [
      { kind: "updateEntity", entityId: "b", label: "Later edit" },
    ]),
  );
  const history = new EditHistory(
    () => {},
    () => {},
    work,
  );
  history.observe(before);
  history.committed(before, receipt, "reviewed view update");
  history.observe(current);
  assert.equal(history.undoLabel, "reviewed view update");
  let restored: ModelSnapshot | undefined;
  await history.replay("undo", current, profile, async (operations, base) => {
    restored = observed(applyOperations(base.document, profile, operations));
    return restored;
  });
  assert(restored);
  assert.deepEqual(restored.document.views.main, before.document.views.main);
  assert.equal(restored.document.entities.b.label, "Later edit");
});
