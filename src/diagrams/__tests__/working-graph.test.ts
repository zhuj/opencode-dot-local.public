import { describe, expect, test } from "bun:test";
import { OptimisticEdits } from "../client/optimistic-edits.js";
import { WorkingGraph } from "../client/working-graph.js";
import type { ModelSnapshot, Profile } from "../contracts.js";
import { applyGraphDelta, createGraphDelta } from "../graph-delta.js";

const profile: Profile = {
  id: "test",
  version: "1",
  label: "Test",
  description: "",
  constraints: [],
  nodeTypes: [{ id: "item", label: "Item", shape: "rect", color: "#123456" }],
  edgeTypes: [{ id: "link", label: "Link", sources: ["item"], targets: ["item"] }],
};
function fixture(): ModelSnapshot {
  return {
    checksum: "source-one",
    projectionEpoch: "cache",
    projectionGeneration: 1,
    document: {
      schemaVersion: 1,
      id: "model",
      name: "Model",
      revision: 1,
      profile: { id: "test", version: "1" },
      entities: {
        a: { id: "a", type: "item", label: "A", properties: {} },
        b: { id: "b", type: "item", label: "B", properties: {} },
      },
      relationships: {
        ab: { id: "ab", type: "link", sourceId: "a", targetId: "b", properties: {} },
      },
      views: {
        main: {
          id: "main",
          name: "Main",
          nodes: {
            a: { id: "a", entityId: "a", x: 0, y: 0, width: 172, height: 62 },
            b: { id: "b", entityId: "b", x: 300, y: 0, width: 172, height: 62 },
          },
          edges: {
            ab: {
              id: "ab",
              relationshipId: "ab",
              sourceOccurrenceId: "a",
              targetOccurrenceId: "b",
            },
          },
        },
      },
    },
  };
}
const child = (root: ReturnType<WorkingGraph["project"]>, id: string) =>
  root.children!.find((item) => item.id === id)!;
const args = (value: unknown) => (value as { args: Record<string, unknown> }).args;

describe("working graph projection", () => {
  test("patches one locally renamed object, keeps unrelated runtime schemas, and never fabricates source guards", () => {
    const base = fixture(),
      edits = new OptimisticEdits({ snapshot: base, profile }),
      graph = new WorkingGraph("main");
    const first = graph.project(base, profile, edits.state);
    edits.enqueue("rename", [{ kind: "updateEntity", entityId: "a", label: "Immediate A" }]);
    const next = graph.project(edits.state.snapshot, profile, edits.state);
    expect(child(next, "node:b")).toBe(child(first, "node:b"));
    expect(child(next, "edge:ab")).toBe(child(first, "edge:ab"));
    expect(args(child(next, "node:a")).label).toBe("Immediate A");
    expect(args(child(next, "node:a")).syncState).toBe("queued");
    expect(args(next).checksum).toBe(base.checksum);
    expect(args(next).domainRevision).toBe(base.document.revision);
    const delta = createGraphDelta(first, next)!;
    expect(delta.changed.map((item) => item.element.id)).toEqual(["node:a"]);
    expect(applyGraphDelta(first, delta)).toEqual(next);
    expect(() => JSON.stringify(next)).not.toThrow();
  });

  test("a corrected acknowledgement cannot replace a newer local label or remove its pending mark", () => {
    const base = fixture(),
      edits = new OptimisticEdits({ snapshot: base, profile }),
      graph = new WorkingGraph("main");
    edits.enqueue("one", [{ kind: "updateEntity", entityId: "a", label: "First" }]);
    edits.sending("one");
    edits.enqueue("two", [{ kind: "updateEntity", entityId: "a", label: "Latest" }]);
    const saved = structuredClone(base);
    saved.checksum = "source-two";
    saved.document.revision = 2;
    saved.document.entities.a.label = "First normalized";
    saved.projectionGeneration = 2;
    edits.confirm("one", saved);
    const pending = graph.project(edits.state.snapshot, profile, edits.state);
    expect(args(child(pending, "node:a")).label).toBe("Latest");
    expect(args(child(pending, "node:a")).syncState).toBe("queued");
    expect(args(pending).checksum).toBe("source-two");
    const final = structuredClone(saved);
    final.document.entities.a.label = "Latest";
    final.checksum = "source-three";
    final.document.revision = 3;
    edits.sending("two");
    edits.confirm("two", final);
    expect(
      args(child(graph.project(edits.state.snapshot, profile, edits.state), "node:a")).syncState,
    ).toBeUndefined();
  });

  test("new pending relationships are real graph edges and deletion removes them immediately", () => {
    const base = fixture(),
      edits = new OptimisticEdits({ snapshot: base, profile }),
      graph = new WorkingGraph("@all");
    edits.enqueue("create", [
      { kind: "createEntity", entity: { id: "c", type: "item", label: "C", properties: {} } },
    ]);
    edits.enqueue("link", [
      {
        kind: "createRelationship",
        relationship: { id: "ac", type: "link", sourceId: "a", targetId: "c", properties: {} },
      },
    ]);
    const pending = graph.project(edits.state.snapshot, profile, edits.state);
    expect(args(child(pending, "node:c")).syncState).toBe("queued");
    expect(args(child(pending, "edge:ac")).relationshipId).toBe("ac");
    expect(args(child(pending, "edge:ac")).syncState).toBe("queued");
    edits.enqueue("delete", [{ kind: "deleteEntity", entityId: "c", cascade: true }]);
    const removed = graph.project(edits.state.snapshot, profile, edits.state);
    expect(child(removed, "node:c")).toBeUndefined();
    expect(child(removed, "edge:ac")).toBeUndefined();
    expect(base.document.relationships.ab).toBeDefined();
  });
});
