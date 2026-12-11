import { describe, expect, test } from "bun:test";
import { OptimisticEdits } from "../client/optimistic-edits.js";
import {
  canRebaseOptimisticOperations,
  projectOptimisticOperations,
} from "../client/optimistic-projection.js";
import type { ModelSnapshot, Operation, Profile } from "../contracts.js";
import { allNodeLayout } from "../projections.js";

const profile: Profile = {
  id: "test",
  version: "1",
  label: "Test",
  description: "Optimistic editor tests",
  constraints: [],
  nodeTypes: [
    {
      id: "task",
      label: "Task",
      shape: "rect",
      color: "#000",
      properties: { points: { type: "number", label: "Points", default: 0 } },
    },
  ],
  edgeTypes: [{ id: "relates", label: "Relates", sources: ["task"], targets: ["task"] }],
};
const node = (id: string) => ({
  id,
  type: "task",
  label: id.toUpperCase(),
  properties: { points: 0 },
});
const bounds = { x: 0, y: 0, width: 172, height: 62 };
function snapshot(): ModelSnapshot {
  return {
    checksum: "source-1",
    projectionEpoch: "epoch",
    projectionGeneration: 1,
    persistence: { source: "committed", index: "fresh" },
    document: {
      schemaVersion: 1,
      id: "model",
      name: "Model",
      revision: 1,
      profile: { id: "test", version: "1" },
      entities: { a: node("a"), b: node("b"), c: node("c") },
      relationships: {
        ab: { id: "ab", type: "relates", sourceId: "a", targetId: "b", properties: {} },
      },
      views: {
        v: {
          id: "v",
          name: "View",
          nodes: {
            na: { ...bounds, id: "na", entityId: "a" },
            nb: { ...bounds, id: "nb", entityId: "b" },
          },
          edges: {
            eab: {
              id: "eab",
              relationshipId: "ab",
              sourceOccurrenceId: "na",
              targetOccurrenceId: "nb",
            },
          },
        },
      },
      allLayout: {
        nodes: { a: { ...bounds }, b: { ...bounds, x: 244 } },
        edges: { ab: { routing: "smooth" } },
      },
    },
  };
}
const rename = (entityId: string, label: string): Operation => ({
  kind: "updateEntity",
  entityId,
  label,
});
function receipt(
  base: ModelSnapshot,
  operations: Operation[],
  generation = base.projectionGeneration! + 1,
): ModelSnapshot {
  return {
    ...base,
    checksum: `source-${generation}`,
    projectionGeneration: generation,
    document: {
      ...projectOptimisticOperations(base.document, operations, profile).document,
      revision: base.document.revision + 1,
    },
  };
}
const coordinator = () => new OptimisticEdits({ snapshot: snapshot(), profile });

describe("optimistic multi-edit coordinator", () => {
  test("accepts several independent edits while a request is held and preserves real source metadata", () => {
    const edits = coordinator(),
      base = edits.confirmed;
    edits.enqueue("first", [rename("a", "First")]);
    edits.sending("first");
    edits.enqueue("second", [rename("b", "Second")]);
    edits.enqueue("third", [{ kind: "updateEntity", entityId: "c", properties: { points: 8 } }]);
    expect(edits.state.snapshot.document.entities.a.label).toBe("First");
    expect(edits.state.snapshot.document.entities.b.label).toBe("Second");
    expect(edits.state.snapshot.document.entities.c.properties.points).toBe(8);
    expect(edits.state.snapshot.checksum).toBe(base.checksum);
    expect(edits.state.snapshot.document.revision).toBe(base.document.revision);
    expect(edits.state.snapshot.projectionGeneration).toBe(base.projectionGeneration);
    expect(edits.state.marks.entities.get("a")?.status).toBe("sending");
    expect(edits.state.marks.entities.get("b")?.status).toBe("queued");
    expect(edits.prepare("second")).toBeUndefined();
    edits.confirm("first", receipt(base, [rename("a", "First")]));
    expect(edits.state.snapshot.document.entities.b.label).toBe("Second");
    expect(edits.prepare("second")?.snapshot).toBe(edits.confirmed);
    expect(edits.prepare("second")?.snapshot.document.entities.b.label).toBe("B");
    expect(edits.state.marks.entities.has("a")).toBe(false);
  });
  test("repeated edits preserve latest intent over a corrected earlier result", () => {
    const edits = coordinator(),
      base = edits.confirmed;
    edits.enqueue("first", [rename("a", " first ")]);
    edits.sending("first");
    edits.enqueue("second", [rename("a", "Second")]);
    edits.enqueue("third", [rename("a", "Third")]);
    edits.confirm("first", receipt(base, [rename("a", "FIRST")]));
    expect(edits.state.snapshot.document.entities.a.label).toBe("Third");
    expect(edits.state.marks.entities.get("a")?.mutationIds).toEqual(["second", "third"]);
    expect(edits.prepare("second")?.snapshot.document.entities.a.label).toBe("FIRST");
    expect(edits.prepare("third")).toBeUndefined();
    edits.sending("second");
    edits.confirm("second", receipt(edits.confirmed, [rename("a", "SECOND")]));
    expect(edits.prepare("third")).toBeDefined();
    expect(edits.state.snapshot.document.entities.a.label).toBe("Third");
  });
  test("stable-ID create, edit and link dependencies dispatch in order", () => {
    const edits = coordinator(),
      base = edits.confirmed;
    const create: Operation = { kind: "createEntity", entity: node("new") };
    const link: Operation = {
      kind: "createRelationship",
      relationship: {
        id: "new-edge",
        type: "relates",
        sourceId: "new",
        targetId: "b",
        properties: {},
      },
    };
    edits.enqueue("create", [create]);
    edits.sending("create");
    edits.enqueue("edit", [rename("new", "Edited immediately")]);
    edits.enqueue("link", [link]);
    expect(edits.state.snapshot.document.entities.new.label).toBe("Edited immediately");
    expect(edits.state.snapshot.document.relationships["new-edge"].sourceId).toBe("new");
    expect(edits.get("edit")?.dependsOn).toContain("create");
    expect(edits.get("link")?.dependsOn).toContain("create");
    edits.confirm("create", receipt(base, [create]));
    expect(edits.prepare("edit")).toBeDefined();
    expect(edits.prepare("link")).toBeDefined();
    expect(edits.state.marks.relationships.get("new-edge")?.status).toBe("queued");
    expect(edits.state.marks.entities.get("b")?.status).toBe("queued");
  });
  test("a rejected edit drops only its effect and keeps later same-object intent", () => {
    const edits = coordinator();
    edits.enqueue("bad", [rename("a", "Rejected")]);
    edits.sending("bad");
    edits.enqueue("later", [rename("a", "Keep this")]);
    edits.enqueue("independent", [rename("b", "Also keep")]);
    edits.reject("bad", "Validation failed");
    expect(edits.state.snapshot.document.entities.a.label).toBe("Keep this");
    expect(edits.state.snapshot.document.entities.b.label).toBe("Also keep");
    expect(edits.prepare("later")).toBeDefined();
    expect(edits.prepare("independent")).toBeDefined();
    expect(edits.get("bad")?.status).toBe("failed");
    expect(edits.state.marks.entities.get("a")?.message).toContain("Validation");
  });
  test("rejected creation blocks dependent updates and links, while unrelated work remains eligible", () => {
    const edits = coordinator();
    edits.enqueue("create", [{ kind: "createEntity", entity: node("new") }]);
    edits.sending("create");
    edits.enqueue("edit", [rename("new", "Keep draft")]);
    edits.enqueue("link", [
      {
        kind: "createRelationship",
        relationship: {
          id: "new-edge",
          type: "relates",
          sourceId: "new",
          targetId: "b",
          properties: {},
        },
      },
    ]);
    edits.enqueue("other", [rename("c", "Independent")]);
    edits.reject("create", "No permission");
    expect(edits.state.snapshot.document.entities.new).toBeUndefined();
    expect(edits.state.snapshot.document.relationships["new-edge"]).toBeUndefined();
    expect(edits.get("edit")?.status).toBe("blocked");
    expect(edits.get("link")?.status).toBe("blocked");
    expect(edits.get("edit")?.operations).toEqual([rename("new", "Keep draft")]);
    expect(edits.prepare("other")).toBeDefined();
  });
  test("unknown outcomes retain intent without retry and let independent fields proceed after read reconciliation", () => {
    const edits = coordinator(),
      base = edits.confirmed;
    edits.enqueue("unknown", [rename("a", "Unknown result")]);
    edits.sending("unknown");
    edits.enqueue("dependent", [rename("a", "Later label")]);
    edits.enqueue("independent", [
      { kind: "updateEntity", entityId: "a", properties: { points: 5 } },
    ]);
    edits.uncertain("unknown", "Connection lost after sending");
    edits.observe({ ...base, projectionGeneration: 2 });
    expect(edits.prepare("unknown")).toBeUndefined();
    expect(edits.prepare("dependent")).toBeUndefined();
    expect(edits.get("dependent")?.status).toBe("blocked");
    expect(edits.prepare("independent")).toBeDefined();
    expect(edits.state.snapshot.document.entities.a.label).toBe("Later label");
    expect(edits.state.snapshot.document.entities.a.properties.points).toBe(5);
    expect(edits.cancel("unknown")).toBe(false);
  });
  test("a read that includes an uncertain stable-ID creation does not erase the draft or send it twice", () => {
    const edits = coordinator(),
      base = edits.confirmed;
    const create: Operation = { kind: "createEntity", entity: node("new") };
    edits.enqueue("create", [create]);
    edits.sending("create");
    edits.enqueue("edit", [rename("new", "Later")]);
    edits.uncertain("create", "Missing acknowledgement");
    edits.observe(receipt(base, [create]));
    expect(edits.get("create")?.status).toBe("uncertain");
    expect(edits.prepare("create")).toBeUndefined();
    expect(edits.state.snapshot.document.entities.new.label).toBe("Later");
    expect(edits.prepare("edit")).toBeDefined();
  });
  test("an own creation event before its HTTP acknowledgement keeps subsequent edits eligible after normalization", () => {
    const edits = coordinator(),
      base = edits.confirmed;
    const create: Operation = { kind: "createEntity", entity: { ...node("new"), label: " new " } };
    edits.enqueue("create", [create]);
    edits.sending("create");
    edits.enqueue("edit", [rename("new", "Next local title")]);
    const saved = receipt(base, [
      { kind: "createEntity", entity: { ...node("new"), label: "NEW" } },
    ]);
    edits.observe(saved);
    expect(edits.get("edit")?.status).toBe("queued");
    expect(edits.state.snapshot.document.entities.new.label).toBe("Next local title");
    edits.confirm("create", saved);
    expect(edits.prepare("edit")).toBeDefined();
  });
  test("stale local drafts are checked by touched values even when their server checksum has not changed", () => {
    const edits = coordinator(),
      displayed = edits.state.snapshot;
    edits.enqueue("newer", [rename("a", "Newer")]);
    const current = edits.state.snapshot;
    expect(displayed.checksum).toBe(current.checksum);
    expect(
      canRebaseOptimisticOperations(
        displayed.document,
        current.document,
        [rename("a", "Stale")],
        profile,
      ),
    ).toBe(false);
    expect(
      canRebaseOptimisticOperations(
        displayed.document,
        current.document,
        [rename("b", "Independent")],
        profile,
      ),
    ).toBe(true);
  });
  test("foreign field conflicts are explicit and independent mutations continue", () => {
    const edits = coordinator(),
      base = edits.confirmed;
    edits.enqueue("local", [rename("a", "Local draft")]);
    edits.enqueue("independent", [rename("b", "Other draft")]);
    edits.observe(receipt(base, [rename("a", "Remote label")]));
    expect(edits.get("local")?.status).toBe("conflict");
    expect(edits.prepare("local")).toBeUndefined();
    expect(edits.state.snapshot.document.entities.a.label).toBe("Local draft");
    expect(edits.prepare("independent")).toBeDefined();
    expect(edits.rebase("local")).toBe(true);
    expect(edits.prepare("local")?.snapshot.document.entities.a.label).toBe("Remote label");
  });
  test("unrelated changes and unrelated properties of the same node merge underneath local intent", () => {
    const edits = coordinator(),
      base = edits.confirmed;
    edits.enqueue("local", [rename("a", "Local")]);
    edits.observe(
      receipt(base, [
        { kind: "updateEntity", entityId: "a", properties: { points: 13 } },
        rename("b", "Remote"),
      ]),
    );
    expect(edits.get("local")?.status).toBe("queued");
    expect(edits.prepare("local")).toBeDefined();
    expect(edits.state.snapshot.document.entities.a.properties.points).toBe(13);
    expect(edits.state.snapshot.document.entities.b.label).toBe("Remote");
  });
  test("late and duplicate receipts never regress a newer observation or settle a different mutation", () => {
    const edits = coordinator(),
      base = edits.confirmed;
    edits.enqueue("first", [rename("a", "First")]);
    edits.sending("first");
    edits.enqueue("later", [rename("b", "Later")]);
    const first = receipt(base, [rename("a", "First")], 2),
      newer = receipt(first, [rename("c", "External")], 3);
    edits.observe(newer);
    expect(edits.confirm("first", first)).toBe(true);
    expect(edits.confirmed).toBe(newer);
    expect(edits.state.snapshot.document.entities.c.label).toBe("External");
    expect(edits.state.snapshot.document.entities.b.label).toBe("Later");
    expect(edits.get("later")).toBeDefined();
    const generation = edits.state.generation;
    expect(edits.confirm("first", first)).toBe(false);
    expect(edits.state.generation).toBe(generation);
    edits.observe(base);
    expect(edits.confirmed).toBe(newer);
  });
  test("a source-only receipt cannot overtake a repair or replacement cache observed after dispatch", () => {
    for (const epoch of ["epoch", "replacement"]) {
      const edits = coordinator(),
        base = edits.confirmed;
      edits.enqueue("first", [rename("a", "First")]);
      edits.sending("first");
      edits.enqueue("later", [rename("b", "Later")]);
      const repaired = { ...base, projectionEpoch: epoch, projectionGeneration: 9 };
      edits.observe(repaired);
      const saved = receipt(base, [rename("a", "First")]);
      delete saved.projectionEpoch;
      delete saved.projectionGeneration;
      saved.persistence = { source: "committed", index: "pending" };
      edits.confirm("first", saved);
      expect(edits.confirmed).toBe(repaired);
      expect(edits.state.snapshot.document.entities.b.label).toBe("Later");
      expect(edits.get("first")).toBeUndefined();
    }
  });
  test("a working snapshot passed back during navigation cannot become confirmed data", () => {
    const edits = coordinator(),
      base = edits.confirmed;
    edits.enqueue("local", [rename("a", "Draft")]);
    const previousWorking = edits.state.snapshot;
    edits.enqueue("next", [rename("b", "Next")]);
    edits.observe(previousWorking);
    expect(edits.confirmed).toBe(base);
    expect(edits.state.snapshot.document.entities.b.label).toBe("Next");
    expect(edits.get("local")?.status).toBe("queued");
  });
  test("cancel only removes unsent intent and compensation remains optimistic behind a held request", () => {
    const edits = coordinator(),
      base = edits.confirmed;
    edits.enqueue("first", [rename("a", "First")]);
    edits.sending("first");
    edits.enqueue("cancel", [rename("b", "Cancelled")]);
    expect(edits.cancel("cancel")).toBe(true);
    expect(edits.state.snapshot.document.entities.b.label).toBe("B");
    expect(edits.cancel("first")).toBe(false);
    edits.compensate("first", "undo", [rename("a", "A")]);
    expect(edits.state.snapshot.document.entities.a.label).toBe("A");
    expect(edits.prepare("undo")).toBeUndefined();
    edits.confirm("first", receipt(base, [rename("a", "First")]));
    expect(edits.prepare("undo")).toBeDefined();
    expect(edits.state.snapshot.document.entities.a.label).toBe("A");
  });
  test("guards destructive closures against newly attached foreign relationships", () => {
    const edits = coordinator(),
      base = edits.confirmed;
    edits.enqueue("remove", [{ kind: "deleteEntity", entityId: "a", cascade: true }]);
    edits.observe(
      receipt(base, [
        {
          kind: "createRelationship",
          relationship: { id: "ac", type: "relates", sourceId: "a", targetId: "c", properties: {} },
        },
      ]),
    );
    expect(edits.get("remove")?.status).toBe("conflict");
    expect(edits.prepare("remove")).toBeUndefined();
  });
  test("admission is atomic, bounded, and does not retain full prior snapshots per layer", () => {
    const base = snapshot(),
      edits = new OptimisticEdits({ snapshot: base, profile, maxPending: 2, maxIssues: 1 });
    expect(() =>
      edits.enqueue("invalid", [rename("a", "Partial"), rename("missing", "No")]),
    ).toThrow();
    expect(edits.state.snapshot).toBe(base);
    expect(edits.size).toBe(0);
    edits.enqueue("first", [rename("a", "One")]);
    edits.enqueue("second", [rename("b", "Two")]);
    expect(() => edits.enqueue("overflow", [rename("c", "Three")])).toThrow("queue is full");
    expect(edits.state.snapshot.document.entities.c).toBe(base.document.entities.c);
    expect(edits.state.snapshot.document.relationships).toBe(base.document.relationships);
    expect(edits.state.snapshot.document.views).toBe(base.document.views);
    expect(
      edits.state.pending.every((entry) => !("snapshot" in entry) && !("before" in entry)),
    ).toBe(true);
    edits.reject("first", "One failure");
    edits.reject("second", "Second failure");
    expect(edits.state.pending.map((entry) => entry.id)).toEqual(["second"]);
    expect(edits.dismiss("second")).toBe(true);
    expect(edits.state.pending).toHaveLength(0);
  });
});

describe("copy-on-write optimistic projection", () => {
  test("implicit All positions stay stable while nodes are added or deleted", () => {
    const base = snapshot();
    delete base.document.allLayout;
    const original = allNodeLayout(base.document, profile);
    const removed = projectOptimisticOperations(
      base.document,
      [{ kind: "deleteEntity", entityId: "a", cascade: true }],
      profile,
    );
    expect(removed.document.allLayout?.nodes.b).toEqual(original.b);
    expect(removed.document.allLayout?.nodes.c).toEqual(original.c);
    const added = projectOptimisticOperations(
      base.document,
      [{ kind: "createEntity", entity: node("00-first") }],
      profile,
    );
    expect(added.document.allLayout?.nodes.a).toEqual(original.a);
    expect(added.document.allLayout?.nodes.b).toEqual(original.b);
    expect(base.document.allLayout).toBeUndefined();
  });
  test("properties, nullable attributes, ports and geometry are projected without mutating the source", () => {
    const base = snapshot(),
      serialized = JSON.stringify(base);
    base.document.entities.a.metadata = { note: "Before" };
    base.document.entities.a.tags = { team: "A" };
    const before = JSON.stringify(base),
      result = projectOptimisticOperations(
        base.document,
        [
          {
            kind: "updateEntity",
            entityId: "a",
            label: "Changed",
            properties: { size: 3 },
            unsetProperties: ["points"],
            metadata: null,
            tags: { team: "B" },
          },
          {
            kind: "setEntityPorts",
            entityId: "a",
            ports: [{ id: "out", label: "Out", direction: "out", side: "right" }],
          },
          {
            kind: "updateNodeOccurrence",
            viewId: "v",
            occurrenceId: "na",
            bounds: { ...bounds, x: 99 },
          },
          {
            kind: "updateEdgeOccurrence",
            viewId: "@all",
            occurrenceId: "ab",
            routing: null,
            routeMode: "manual",
            routingPoints: [{ x: 1, y: 2 }],
          },
        ],
        profile,
      );
    expect(JSON.stringify(base)).toBe(before);
    expect(before).not.toBe(serialized);
    expect(result.document.entities.a.properties).toEqual({ size: 3 });
    expect(result.document.entities.a.metadata).toBeUndefined();
    expect(result.document.entities.a.ports?.[0].id).toBe("out");
    expect(result.document.views.v.nodes.na.x).toBe(99);
    expect(result.document.views.v.nodes.nb).toBe(base.document.views.v.nodes.nb);
    expect(result.document.entities.b).toBe(base.document.entities.b);
    expect(result.document.allLayout?.edges.ab).toEqual({
      routeMode: "manual",
      routingPoints: [{ x: 1, y: 2 }],
    });
    expect(result.affected.entityIds).toContain("a");
    expect(result.affected.relationshipIds).toContain("ab");
  });
  test("cascade deletion and occurrence removal immediately remove dependent rendered edges", () => {
    const base = snapshot();
    const remove = projectOptimisticOperations(
      base.document,
      [{ kind: "deleteEntity", entityId: "a", cascade: true }],
      profile,
    );
    expect(remove.document.entities.a).toBeUndefined();
    expect(remove.document.relationships.ab).toBeUndefined();
    expect(remove.document.views.v.nodes.na).toBeUndefined();
    expect(remove.document.views.v.edges.eab).toBeUndefined();
    expect(remove.document.allLayout?.nodes.a).toBeUndefined();
    expect(base.document.entities.a).toBeDefined();
    const hide = projectOptimisticOperations(
      base.document,
      [{ kind: "removeOccurrence", viewId: "v", occurrenceId: "na" }],
      profile,
    );
    expect(hide.document.views.v.edges.eab).toBeUndefined();
    expect(hide.document.entities.a).toBe(base.document.entities.a);
  });
  test("inclusion exposes canonical nodes and relationships with stable occurrences before confirmation", () => {
    const base = snapshot();
    base.document.views.empty = { id: "empty", name: "Empty", nodes: {}, edges: {} };
    const result = projectOptimisticOperations(
      base.document,
      [{ kind: "includeObjects", viewId: "empty", relationshipIds: ["ab"] }],
      profile,
    );
    expect(result.document.views.empty.nodes.a.entityId).toBe("a");
    expect(result.document.views.empty.nodes.b.entityId).toBe("b");
    expect(result.document.views.empty.edges.ab).toMatchObject({
      relationshipId: "ab",
      sourceOccurrenceId: "a",
      targetOccurrenceId: "b",
    });
    expect(result.affected.relationshipIds).toContain("ab");
    expect(result.affected.entityIds).toContain("a");
  });
  test("reparenting updates semantic relationship and unique occurrence endpoints immediately", () => {
    const base = snapshot();
    base.document.views.v.nodes.nc = { ...bounds, id: "nc", entityId: "c" };
    const result = projectOptimisticOperations(
      base.document,
      [{ kind: "updateRelationship", relationshipId: "ab", sourceId: "c" }],
      profile,
    );
    expect(result.document.relationships.ab.sourceId).toBe("c");
    expect(result.document.views.v.edges.eab.sourceOccurrenceId).toBe("nc");
    expect(base.document.views.v.edges.eab.sourceOccurrenceId).toBe("na");
    expect(new Set(result.affected.entityIds)).toEqual(new Set(["a", "b", "c"]));
  });
});
