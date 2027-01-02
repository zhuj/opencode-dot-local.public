import { describe, expect, test } from "bun:test";
import type { GModelRootSchema } from "@eclipse-glsp/protocol";
import type { ModelSnapshot } from "../contracts.js";
import { applyGraphDelta, createGraphDelta } from "../graph-delta.js";
import {
  applySnapshotDelta,
  createSnapshotDelta,
  isSnapshotDelta,
  type SnapshotDelta,
} from "../snapshot-delta.js";

function fixture(): ModelSnapshot {
  return {
    checksum: "a".repeat(64),
    projectionEpoch: "cache-one",
    projectionGeneration: 10,
    document: {
      schemaVersion: 1,
      id: "example",
      name: "Example",
      revision: 1,
      profile: { id: "mindmap", version: "1.0.0" },
      entities: {
        a: {
          id: "a",
          type: "topic",
          label: "A",
          properties: { description: "unchanged ".repeat(1000) },
        },
        b: { id: "b", type: "topic", label: "B", properties: {} },
      },
      relationships: {
        ab: { id: "ab", type: "parent", sourceId: "a", targetId: "b", properties: {} },
      },
      views: {
        main: {
          id: "main",
          name: "Main",
          nodes: {
            a: { id: "a", entityId: "a", x: 1, y: 2, width: 100, height: 50 },
            b: { id: "b", entityId: "b", x: 200, y: 2, width: 100, height: 50 },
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

describe("versioned authoritative snapshot deltas", () => {
  test("cascade deletion includes all server consequences, preserves unchanged identities and never edits the base", () => {
    const base = fixture(),
      next = structuredClone(base);
    next.checksum = "b".repeat(64);
    next.document.revision++;
    next.projectionGeneration = 11;
    delete next.document.entities.b;
    delete next.document.relationships.ab;
    delete next.document.views.main.nodes.b;
    delete next.document.views.main.edges.ab;
    const receipt = JSON.parse(JSON.stringify(createSnapshotDelta(base, next)));
    expect(isSnapshotDelta(receipt)).toBe(true);
    const applied = applySnapshotDelta(base, receipt)!;
    expect(applied).toEqual(next);
    expect(applied.document.entities.a).toBe(base.document.entities.a);
    expect(base.document.entities.b).toBeDefined();
    expect(base.document.views.main.edges.ab).toBeDefined();
    expect(JSON.stringify(receipt).length).toBeLessThan(2000);
  });

  test("wrong revision/checksum/cache incarnation cannot apply a delta; full baseline is accepted", () => {
    const base = fixture(),
      next = { ...base, checksum: "b".repeat(64), document: { ...base.document, revision: 2 } };
    const receipt = createSnapshotDelta(base, next);
    expect(applySnapshotDelta({ ...base, checksum: "c".repeat(64) }, receipt)).toBeUndefined();
    expect(applySnapshotDelta({ ...base, projectionEpoch: "new-cache" }, receipt)).toBeUndefined();
    expect(applySnapshotDelta({ ...base, projectionGeneration: 11 }, receipt)).toBeUndefined();
    expect(applySnapshotDelta(undefined, next)).toBe(next);
  });

  test("pending source receipt and later index publication retain correct ordering metadata", () => {
    const base = fixture();
    const next: ModelSnapshot = {
      document: { ...base.document, revision: 2 },
      checksum: "b".repeat(64),
      persistence: { source: "committed", index: "pending" },
    };
    const pending = applySnapshotDelta(base, createSnapshotDelta(base, next))!;
    expect(pending).toEqual(next);
    expect(Object.hasOwn(pending, "projectionGeneration")).toBe(false);
    const fresh: ModelSnapshot = {
      ...next,
      projectionEpoch: "cache-one",
      projectionGeneration: 11,
      persistence: { source: "committed", index: "fresh" },
    };
    expect(applySnapshotDelta(pending, createSnapshotDelta(pending, fresh))).toEqual(fresh);
  });

  test("opaque metadata keys cannot modify object prototypes", () => {
    const base = fixture(),
      next = structuredClone(base);
    base.document.entities.a.metadata = {};
    next.document.entities.a.metadata = JSON.parse(
      '{"__proto__":{"polluted":true},"constructor":"literal"}',
    );
    next.checksum = "b".repeat(64);
    next.document.revision++;
    const result = applySnapshotDelta(base, createSnapshotDelta(base, next))!;
    expect(Object.hasOwn(result.document.entities.a.metadata!, "__proto__")).toBe(true);
    expect(({} as { polluted?: boolean }).polluted).toBeUndefined();
    const malicious = createSnapshotDelta(base, next) as SnapshotDelta;
    malicious.changes = [{ path: ["constructor", "prototype", "polluted"], value: true }];
    expect(applySnapshotDelta(base, malicious)).toBeUndefined();
  });

  test("profile changes and broad edits use the full snapshot fallback", () => {
    const base = fixture(),
      next = structuredClone(base);
    next.document.profile.version = "2.0.0";
    expect(createSnapshotDelta(base, next)).toBe(next);
    expect(createSnapshotDelta(undefined, next)).toBe(next);
  });
});

describe("incremental GLSP graph wire format", () => {
  const base = (): GModelRootSchema => {
    const children = [
      { id: "edge:ab", type: "edge", sourceId: "node:a", targetId: "node:b" },
      { id: "node:a", type: "node", position: { x: 10, y: 20 } },
      { id: "node:b", type: "node", position: { x: 30, y: 40 } },
    ];
    return {
      id: "view:main",
      type: "graph",
      revision: 4,
      args: { checksum: "a" },
      children,
    } as GModelRootSchema;
  };

  test("insert, update, cascade removal and reorder reconstruct the complete graph", () => {
    const before = base();
    const moved = { ...before.children![2], position: { x: 90, y: 40 } };
    const next = {
      ...before,
      revision: 5,
      args: { checksum: "b" },
      children: [before.children![1], { id: "node:c", type: "node" }, moved],
    } as GModelRootSchema;
    const delta = createGraphDelta(before, next)!;
    const result = applyGraphDelta(before, JSON.parse(JSON.stringify(delta)))!;
    expect(result).toEqual(next);
    expect(result.children![0]).toBe(before.children![1]);
    expect(delta.removed).toEqual(["edge:ab"]);
    expect(delta.changed.map((item) => item.element.id)).toEqual(["node:c", "node:b"]);
    expect(applyGraphDelta({ ...before, revision: 3 }, delta)).toBeUndefined();
    const reordered = {
      ...next,
      revision: 6,
      children: [next.children![2], next.children![0], next.children![1]],
    };
    expect(applyGraphDelta(next, createGraphDelta(next, reordered)!)).toEqual(reordered);
    expect(
      createGraphDelta(next, { ...next, cssClasses: ["different-root-style"] } as GModelRootSchema),
    ).toBeUndefined();
  });
});
