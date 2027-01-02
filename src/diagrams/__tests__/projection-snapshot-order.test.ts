import assert from "node:assert/strict";
import test from "node:test";
import { EditHistory } from "../client/edit-history.js";
import { rebaseModelConflict } from "../client/profile-load.js";
import type { ModelRepository, ModelSnapshot } from "../contracts.js";
import { createDocument } from "../domain.js";
import { ProfileRegistry } from "../profiles.js";
import { ModelService } from "../service.js";
import {
  compareSnapshotVersions,
  hasComparableProjectionOrder,
  isOlderSnapshot,
  snapshotVersion,
} from "../snapshot-order.js";

const profile = new ProfileRegistry().get("universal");
const document = createDocument(
  { id: "publication-order", name: "Publication order", profileId: profile.id },
  profile,
);
const snapshot = (
  revision: number,
  checksum: string,
  generation: number,
  epoch = "cache-a",
): ModelSnapshot => ({
  document: { ...document, revision },
  checksum,
  projectionGeneration: generation,
  projectionEpoch: epoch,
});

test("a newer database repair can restore an older domain revision without admitting an older publication", () => {
  const optimistic = snapshot(8, "uncommitted", 20),
    repaired = snapshot(7, "source", 21);
  assert.equal(isOlderSnapshot(repaired, optimistic), false);
  assert.equal(isOlderSnapshot(optimistic, repaired), true);
  assert.equal(compareSnapshotVersions(snapshotVersion(repaired), snapshotVersion(optimistic)), 1);
  assert.equal(
    isOlderSnapshot({ document: { ...document, revision: 6 }, checksum: "legacy" }, repaired),
    false,
  );
});

test("complete cache replacement has a new epoch and is accepted by current request sequencing", () => {
  const previous = snapshot(8, "old-cache", 100),
    replacement = snapshot(7, "source", 1, "cache-b");
  assert.equal(compareSnapshotVersions(snapshotVersion(replacement), snapshotVersion(previous)), 0);
  assert.equal(isOlderSnapshot(replacement, previous), false);
  assert.equal(hasComparableProjectionOrder(replacement, previous), false);
});

test("pending-index receipts cannot numerically order later database observations", () => {
  const committed: ModelSnapshot = {
    document: { ...document, revision: 8 },
    checksum: "source-only",
  };
  const repaired = snapshot(7, "source", 21);
  assert.equal(hasComparableProjectionOrder(committed, repaired), false);
  assert.equal(compareSnapshotVersions(snapshotVersion(committed), snapshotVersion(repaired)), 0);
  assert.equal(isOlderSnapshot(repaired, committed), false);
  assert.equal(
    isOlderSnapshot({ document: { ...document, revision: 6 }, checksum: "legacy" }, committed),
    true,
  );
});

test("a conflict refresh rebases against a later repair even when its file revision is lower", async () => {
  let displayed = snapshot(8, "uncommitted", 20);
  const repaired = snapshot(7, "source", 21);
  const result = await rebaseModelConflict({
    current: () => ({ snapshot: displayed, sequence: 1 }),
    readLatest: async () => ({ snapshot: repaired, profile }),
    accept: (observation) => {
      displayed = observation.snapshot;
    },
    rebase: (value) => {
      assert.equal(value, repaired);
      return [];
    },
  });
  assert.equal(result?.snapshot, repaired);
  assert.equal(displayed, repaired);
});

test("a delayed pre-repair response cannot overwrite the current observation during conflict rebasing", async () => {
  const optimistic = snapshot(8, "uncommitted", 20),
    repaired = snapshot(7, "source", 21);
  const result = await rebaseModelConflict({
    current: () => ({ snapshot: repaired, sequence: 1 }),
    readLatest: async () => ({ snapshot: optimistic, profile }),
    accept: () => assert.fail("The earlier publication must not be accepted"),
    rebase: (value) => {
      assert.equal(value, repaired);
      return [];
    },
  });
  assert.equal(result?.snapshot, repaired);
});

test("repair to the last confirmed checksum is still broadcast after an optimistic query", async () => {
  let current = snapshot(7, "source", 19);
  let notify!: Parameters<NonNullable<ModelRepository["watchChanges"]>>[0];
  const noWrite = async (): Promise<never> => {
    throw new Error("Unexpected write");
  };
  const repository: ModelRepository = {
    list: async () => [],
    get: async () => current,
    create: noWrite,
    transact: noWrite,
    watchChanges: async (listener) => {
      notify = listener;
      return () => {};
    },
  };
  const service = new ModelService(repository, undefined, { dynamicViews: false });
  const received: ModelSnapshot[] = [];
  const stop = service.subscribe((_id, value) => received.push(value));
  try {
    await service.startWatching();
    notify(document.id, current);
    current = snapshot(8, "uncommitted", 20);
    assert.equal((await service.getModel(document.id)).checksum, "uncommitted");
    current = snapshot(7, "source", 21);
    notify(document.id, current);
    notify(document.id, snapshot(8, "uncommitted", 20));
    notify(document.id, current);
    assert.deepEqual(
      received.map((value) => [value.checksum, value.projectionGeneration]),
      [
        ["source", 19],
        ["source", 21],
      ],
    );
    current = snapshot(7, "source", 1, "cache-b");
    notify(document.id, current);
    assert.equal(received.length, 3);
    assert.equal(received.at(-1)?.projectionEpoch, "cache-b");
    current = { document: { ...document, revision: 8 }, checksum: "source-only" };
    notify(document.id, current);
    current = snapshot(7, "source", 1, "cache-b");
    notify(document.id, current);
    assert.equal(received.length, 5);
    assert.deepEqual(
      received.at(-1),
      current,
      "A source-only receipt cannot suppress the later authoritative repair",
    );
  } finally {
    stop();
    service.dispose();
  }
});

test("late acknowledgements cannot create undo history for an observation superseded by a repair", () => {
  const history = new EditHistory(
    () => {},
    () => {},
    { schedule() {}, cancel() {}, dispose() {} },
  );
  const before = snapshot(7, "source", 19),
    optimistic = snapshot(8, "uncommitted", 20),
    repaired = snapshot(7, "source", 21);
  try {
    history.observe(before);
    history.begin("old", before);
    history.observe(optimistic);
    history.observe(repaired);
    history.accept("old", before.checksum, optimistic);
    assert.equal(history.canUndo, false);
    const saved = snapshot(8, "new-saved-edit", 22);
    history.begin("new", repaired);
    history.accept("new", repaired.checksum, saved);
    assert.equal(history.canUndo, true);
  } finally {
    history.reset();
  }
});

test("a delayed acknowledgement from a replaced cache cannot create phantom undo history", () => {
  const history = new EditHistory(
    () => {},
    () => {},
    { schedule() {}, cancel() {}, dispose() {} },
  );
  const before = snapshot(7, "source", 19),
    saved = snapshot(8, "saved", 20);
  const replacement = snapshot(7, "source", 1, "cache-b");
  try {
    history.observe(before);
    history.begin("old-cache-write", before);
    history.observe(replacement);
    history.accept("old-cache-write", before.checksum, saved);
    assert.equal(history.canUndo, false);
    const next = snapshot(8, "new-saved", 2, "cache-b");
    history.begin("new-cache-write", replacement);
    history.accept("new-cache-write", replacement.checksum, next);
    assert.equal(history.canUndo, true);
  } finally {
    history.reset();
  }
});

test("a delayed source-only receipt cannot create undo history after a database repair", () => {
  const history = new EditHistory(
    () => {},
    () => {},
    { schedule() {}, cancel() {}, dispose() {} },
  );
  const before = snapshot(7, "source", 19),
    repaired = snapshot(7, "source", 20);
  const committed: ModelSnapshot = {
    document: { ...document, revision: 8 },
    checksum: "source-only",
  };
  try {
    history.observe(before);
    history.begin("pending-index-write", before);
    history.observe(repaired);
    history.accept("pending-index-write", before.checksum, committed);
    assert.equal(history.canUndo, false);
  } finally {
    history.reset();
  }
});

for (const epoch of ["cache-a", "cache-b"])
  test(`an outstanding undo settles against a repair in ${epoch}`, async () => {
    const history = new EditHistory(
      () => {},
      () => {},
      { schedule() {}, cancel() {}, dispose() {} },
    );
    const before = snapshot(7, "before", 19),
      saved = snapshot(8, "saved", 20);
    saved.document = {
      ...saved.document,
      entities: { item: { id: "item", type: "concept", label: "Saved", properties: {} } },
    };
    const repaired = snapshot(7, "repair", epoch === "cache-a" ? 22 : 1, epoch);
    let finish!: (value: ModelSnapshot) => void;
    const result = new Promise<ModelSnapshot>((resolve) => {
      finish = resolve;
    });
    try {
      history.observe(before);
      history.begin("save", before);
      history.accept("save", before.checksum, saved);
      assert.equal(history.canUndo, true);
      const replay = history.replay("undo", saved, profile, async (operations) => {
        assert(operations.length > 0);
        return result;
      });
      history.observe(repaired);
      finish(snapshot(9, "old-undo-result", 21));
      await replay;
      assert.equal(history.canUndo, false);
      assert.equal(history.canRedo, false);
    } finally {
      history.reset();
    }
  });
