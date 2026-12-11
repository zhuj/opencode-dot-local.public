import { describe, expect, test } from "bun:test";
import { EditHistory } from "../client/edit-history.js";
import type { IdleWorkScope } from "../client/idle-work.js";
import { OptimisticEdits } from "../client/optimistic-edits.js";
import { projectOptimisticOperations } from "../client/optimistic-projection.js";
import type { ModelSnapshot, Operation, Profile } from "../contracts.js";

const profile: Profile = {
  id: "test",
  version: "1",
  label: "Test",
  description: "History tests",
  constraints: [],
  nodeTypes: [{ id: "task", label: "Task", shape: "rect", color: "#000" }],
  edgeTypes: [],
};
const rename = (entityId: string, label: string): Operation => ({
  kind: "updateEntity",
  entityId,
  label,
});
const work: IdleWorkScope = { schedule() {}, cancel() {}, dispose() {} };
function source(): ModelSnapshot {
  return {
    checksum: "source-1",
    projectionEpoch: "epoch",
    projectionGeneration: 1,
    document: {
      schemaVersion: 1,
      id: "model",
      name: "Model",
      revision: 1,
      profile: { id: "test", version: "1" },
      entities: {
        a: { id: "a", type: "task", label: "A", properties: { points: 0 } },
        b: { id: "b", type: "task", label: "B", properties: { points: 0 } },
      },
      relationships: {},
      views: {},
    },
  };
}
function setup() {
  const edits = new OptimisticEdits({ snapshot: source(), profile }),
    history = new EditHistory(
      () => {},
      () => {},
      work,
    );
  history.observe(edits.state.snapshot);
  let serial = 0,
    submissions = 0;
  const observe = () => history.observe(edits.state.snapshot);
  const local = (id: string, operations: Operation[]) => {
    const before = edits.state.snapshot;
    edits.enqueue(id, operations);
    history.local(id, before, edits.state.snapshot, operations);
    observe();
  };
  const cancel = (id: string) => {
    if (!edits.cancel(id)) return;
    observe();
    return edits.state.snapshot;
  };
  const submit = async (operations: Operation[]) => {
    submissions++;
    const id = `replay-${++serial}`;
    edits.enqueue(id, operations);
    history.replayAccepted(id);
    observe();
    return edits.state.snapshot;
  };
  const replay = (direction: "undo" | "redo", canCancel = true) =>
    history.replay(
      direction,
      edits.state.snapshot,
      profile,
      submit,
      canCancel ? cancel : undefined,
    );
  const confirm = (id: string, operations: Operation[]) => {
    const before = edits.confirmed;
    const next = {
      ...before,
      checksum: `source-${before.projectionGeneration! + 1}`,
      projectionGeneration: before.projectionGeneration! + 1,
      document: {
        ...projectOptimisticOperations(before.document, operations, profile).document,
        revision: before.document.revision + 1,
      },
    };
    edits.confirm(id, next);
    history.accept(id, before.checksum, next);
    observe();
  };
  return { edits, history, local, replay, confirm, observe, submissions: () => submissions };
}

describe("optimistic history", () => {
  test("Undo and Redo remain available during a held request and cancel unsent intent locally", async () => {
    const s = setup();
    s.local("held", [rename("a", "Held")]);
    s.edits.sending("held");
    s.local("next", [rename("b", "Next")]);
    expect(s.history.canUndo).toBe(true);
    await s.replay("undo");
    expect(s.edits.get("next")).toBeUndefined();
    expect(s.edits.state.snapshot.document.entities.b.label).toBe("B");
    expect(s.submissions()).toBe(0);
    expect(s.history.canRedo).toBe(true);
    expect(s.history.canUndo).toBe(true);
    await s.replay("redo");
    expect(s.edits.state.snapshot.document.entities.b.label).toBe("Next");
    expect(s.submissions()).toBe(1);
    await s.replay("undo");
    expect(s.edits.state.snapshot.document.entities.b.label).toBe("B");
    expect(s.submissions()).toBe(1);
    expect(s.edits.state.snapshot.document.entities.a.label).toBe("Held");
  });
  test("Undo of a sent edit is an immediately visible compensation; Redo cancels the unsent compensation", async () => {
    const s = setup();
    s.local("held", [rename("a", "Held")]);
    s.edits.sending("held");
    await s.replay("undo");
    expect(s.edits.state.snapshot.document.entities.a.label).toBe("A");
    expect(s.edits.get("held")?.status).toBe("sending");
    expect(s.edits.get("replay-1")?.dependsOn).toContain("held");
    expect(s.history.canRedo).toBe(true);
    await s.replay("redo");
    expect(s.edits.get("replay-1")).toBeUndefined();
    expect(s.edits.state.snapshot.document.entities.a.label).toBe("Held");
    expect(s.submissions()).toBe(1);
    expect(s.history.canUndo).toBe(true);
  });
  test("own authoritative normalization rebases the inverse of later same-field history", async () => {
    const s = setup();
    s.local("first", [rename("a", " first ")]);
    s.edits.sending("first");
    s.local("second", [rename("a", "Second")]);
    s.confirm("first", [rename("a", "FIRST")]);
    s.edits.sending("second");
    s.confirm("second", [rename("a", "SECOND")]);
    await s.replay("undo", false);
    expect(s.edits.state.snapshot.document.entities.a.label).toBe("FIRST");
    expect(s.history.canUndo).toBe(true);
    expect(s.history.canRedo).toBe(true);
  });
  test("Undo preserves unrelated foreign changes including properties of the same node", async () => {
    const s = setup();
    s.local("first", [rename("a", "Local")]);
    s.edits.sending("first");
    s.confirm("first", [rename("a", "Local")]);
    const base = s.edits.confirmed;
    s.edits.observe({
      ...base,
      checksum: "foreign",
      projectionGeneration: 10,
      document: {
        ...base.document,
        revision: 10,
        entities: {
          ...base.document.entities,
          a: { ...base.document.entities.a, properties: { points: 13 } },
          b: { ...base.document.entities.b, label: "Foreign" },
        },
      },
    });
    s.observe();
    await s.replay("undo");
    expect(s.edits.state.snapshot.document.entities.a.label).toBe("A");
    expect(s.edits.state.snapshot.document.entities.a.properties.points).toBe(13);
    expect(s.edits.state.snapshot.document.entities.b.label).toBe("Foreign");
  });
  test("Undo refuses a conflicting foreign value instead of restoring a whole old model", async () => {
    const s = setup();
    s.local("first", [rename("a", "Local")]);
    s.edits.sending("first");
    s.confirm("first", [rename("a", "Local")]);
    const base = s.edits.confirmed;
    s.edits.observe({
      ...base,
      checksum: "foreign",
      projectionGeneration: 10,
      document: {
        ...base.document,
        revision: 10,
        entities: {
          ...base.document.entities,
          a: { ...base.document.entities.a, label: "Foreign" },
        },
      },
    });
    s.observe();
    await expect(s.replay("undo")).rejects.toThrow("changed elsewhere");
    expect(s.submissions()).toBe(0);
    expect(s.edits.state.snapshot.document.entities.a.label).toBe("Foreign");
    expect(s.history.canUndo).toBe(true);
  });
  test("known rejection removes only failed history and fixes later inverse values", async () => {
    const s = setup();
    s.local("bad", [rename("a", "Failed")]);
    s.edits.sending("bad");
    s.local("later", [rename("a", "Keep")]);
    s.edits.reject("bad", "Rejected");
    s.history.reject("bad");
    s.observe();
    await s.replay("undo", false);
    expect(s.edits.state.snapshot.document.entities.a.label).toBe("A");
    expect(s.history.canUndo).toBe(false);
    expect(s.history.canRedo).toBe(true);
  });
  test("a failed compensation restores the history cursor when no newer replay superseded it", async () => {
    const s = setup();
    s.local("first", [rename("a", "Local")]);
    s.edits.sending("first");
    s.confirm("first", [rename("a", "Local")]);
    await s.replay("undo");
    expect(s.history.canUndo).toBe(false);
    expect(s.history.canRedo).toBe(true);
    s.edits.reject("replay-1", "Rejected inverse");
    s.history.reject("replay-1");
    s.observe();
    expect(s.edits.state.snapshot.document.entities.a.label).toBe("Local");
    expect(s.history.canUndo).toBe(true);
    expect(s.history.canRedo).toBe(false);
  });
  test("an unchanged source checksum does not clear sequential local history", async () => {
    const s = setup();
    s.local("first", [rename("a", "First")]);
    s.local("second", [rename("b", "Second")]);
    expect(s.edits.state.snapshot.checksum).toBe("source-1");
    await s.replay("undo");
    await s.replay("undo");
    expect(s.edits.state.snapshot.document.entities.a.label).toBe("A");
    expect(s.edits.state.snapshot.document.entities.b.label).toBe("B");
    expect(s.history.canRedo).toBe(true);
    expect(s.submissions()).toBe(0);
  });
});
