import assert from "node:assert/strict";
import { test } from "node:test";
import { historyTransitionTarget } from "../client/history-transition.js";
import {
  mergeGroupProblem,
  ObjectMergePreviewFence,
  objectMergeCandidateGroups,
  parseMergeCustomValue,
  selectedMergeObjectIds,
} from "../client/object-merge-state.js";
import { projectOptimisticOperations } from "../client/optimistic-projection.js";
import type { ModelSnapshot, Profile } from "../contracts.js";
import { createDocument } from "../domain.js";
import { ProfileRegistry } from "../profiles.js";

const profile = new ProfileRegistry().get("mindmap");
function fixture(): ModelSnapshot {
  const document = createDocument(
    { id: "merge-review", name: "Merge review", profileId: profile.id },
    profile,
  );
  document.entities = {
    a: { id: "a", type: "topic", label: "Order record", properties: { owner: "A" } },
    b: { id: "b", type: "topic", label: "Duplicate order record", properties: { owner: "B" } },
    imported: { id: "imported", type: "legacy:topic", label: "Imported topic", properties: {} },
  };
  document.views.main.nodes = {
    a1: { id: "a1", entityId: "a", x: 0, y: 0, width: 180, height: 80 },
    a2: { id: "a2", entityId: "a", x: 300, y: 0, width: 180, height: 80 },
    b: { id: "b", entityId: "b", x: 0, y: 200, width: 180, height: 80 },
  };
  return { document, checksum: "confirmed-checksum" };
}

test("merge selection deduplicates repeated placements and ignores edges or removed occurrences", () => {
  const snapshot = fixture();
  assert.deepEqual(
    selectedMergeObjectIds(snapshot.document.views.main, [
      "node:a1",
      "node:a2",
      "edge:ab",
      "node:gone",
      "node:b",
    ]),
    ["a", "b"],
  );
  assert.match(mergeGroupProblem(snapshot.document, ["a", "a"], "a")!, /distinct/);
});

test("same-named types from different origins remain separate merge groups", () => {
  const snapshot = fixture();
  const composed: Profile = {
    ...profile,
    nodeTypes: [
      ...profile.nodeTypes,
      { ...profile.nodeTypes[0], id: "legacy:topic", label: "Topic", systemLabel: "Imported" },
    ],
  };
  const groups = objectMergeCandidateGroups(snapshot.document, composed, [
    "a",
    "imported",
    "b",
    "a",
    "missing",
  ]);
  assert.equal(groups.length, 2);
  assert.deepEqual(groups.find((group) => group.typeId === "topic")?.memberIds, ["b", "a"]);
  assert.deepEqual(groups.find((group) => group.typeId === "legacy:topic")?.memberIds, [
    "imported",
  ]);
  assert.match(
    mergeGroupProblem(snapshot.document, ["a", "imported"], "a")!,
    /same exact node type/,
  );
  assert.equal(mergeGroupProblem(snapshot.document, ["a", "b"], "a"), undefined);
  assert.match(mergeGroupProblem(snapshot.document, ["a", "b"], "imported")!, /survive/);
  assert.match(mergeGroupProblem(snapshot.document, ["a", "missing"], "a")!, /no longer/);
});

test("late preview results cannot re-enable apply after a new survivor or resolution is chosen", () => {
  const snapshot = fixture(),
    fence = new ObjectMergePreviewFence();
  const first = fence.begin(snapshot);
  fence.invalidate();
  assert.equal(fence.current(first, snapshot), false);
  const second = fence.begin(snapshot),
    third = fence.begin(snapshot);
  assert.equal(fence.current(second, snapshot), false);
  assert.equal(fence.current(third, structuredClone(snapshot)), true);
});

test("preview guards reject optimistic edits with the old checksum and external version changes", () => {
  const snapshot = fixture(),
    fence = new ObjectMergePreviewFence(),
    ticket = fence.begin(snapshot);
  const optimistic = structuredClone(snapshot);
  optimistic.document.entities.a.properties.owner = "Unsaved edit";
  assert.equal(fence.current(ticket, optimistic), false);
  assert.equal(fence.current(ticket, { ...snapshot, checksum: "new-checksum" }), false);
  assert.equal(
    fence.current(ticket, {
      ...snapshot,
      document: { ...snapshot.document, revision: snapshot.document.revision + 1 },
    }),
    false,
  );
  assert.equal(
    fence.current(ticket, { ...snapshot, document: { ...snapshot.document, id: "another-model" } }),
    false,
  );
  assert.equal(fence.current(ticket, undefined), false);
  const reordered = structuredClone(snapshot);
  reordered.document.entities = Object.fromEntries(
    Object.entries(reordered.document.entities).reverse(),
  );
  assert.equal(fence.current(ticket, reordered), true);
});

test("custom values preserve text versus typed JSON and reject ambiguous invalid JSON", () => {
  assert.equal(parseMergeCustomValue("0012", "text"), "0012");
  assert.equal(parseMergeCustomValue("12", "json"), 12);
  assert.equal(parseMergeCustomValue("false", "json"), false);
  assert.deepEqual(parseMergeCustomValue('{"tags":["a","b"]}', "json"), { tags: ["a", "b"] });
  assert.throws(() => parseMergeCustomValue("{broken", "json"), /valid JSON/);
});

test("exact merge history restores aliases together with identities and preserves unrelated edits", () => {
  const before = fixture().document,
    after = structuredClone(before);
  delete after.entities.b;
  after.identityAliases = { version: 1, entities: { b: "a" }, relationships: { consumed: null } };
  after.views.main.nodes.b.entityId = "a";
  const current = structuredClone(after);
  current.entities.a.properties.note = "Concurrent note";
  const undone = historyTransitionTarget(current, after, before);
  assert.equal(undone.identityAliases, undefined);
  assert.equal(undone.entities.b.id, "b");
  assert.equal(undone.entities.a.properties.note, "Concurrent note");
  assert.equal(undone.views.main.nodes.b.entityId, "b");
  const redone = historyTransitionTarget(undone, before, after);
  assert.deepEqual(redone.identityAliases, after.identityAliases);
  assert.equal(redone.entities.b, undefined);
  const optimistic = projectOptimisticOperations(
    before,
    [{ kind: "restoreIdentityAliases", aliases: after.identityAliases }],
    profile,
  );
  assert.deepEqual(optimistic.document.identityAliases, after.identityAliases);
  assert.equal(
    before.identityAliases,
    undefined,
    "Optimistic alias restoration must not mutate the confirmed document.",
  );
  assert.equal(
    projectOptimisticOperations(
      optimistic.document,
      [{ kind: "restoreIdentityAliases", aliases: null }],
      profile,
    ).document.identityAliases,
    undefined,
  );
  const conflicted = structuredClone(after);
  conflicted.identityAliases!.entities.b = "imported";
  assert.throws(() => historyTransitionTarget(conflicted, after, before), /changed elsewhere/);
});
