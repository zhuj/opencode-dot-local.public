import "reflect-metadata";
import { describe, expect, test } from "bun:test";
import {
  CompoundOperation,
  CreateEdgeOperation,
  ReconnectEdgeOperation,
} from "@eclipse-glsp/protocol";
import { composeModelProfile } from "../composition.js";
import type { ModelSnapshot, Operation } from "../contracts.js";
import { applyOperations, createDocument } from "../domain.js";
import { edgeLabelOccurrenceId } from "../edge-label-endpoints.js";
import { edgeKey, edgeType, nodeKey, nodeType } from "../glsp/wire.js";
import { ProfileRegistry } from "../profiles.js";
import { relationObjectId } from "../relation-object-identity.js";
import { translateCanvasOperation } from "./canvas-operations.js";
import { connectionEndpoint, creationType, validateConnection } from "./connection-gesture.js";
import { projectOptimisticOperations } from "./optimistic-projection.js";
import { WorkspaceNode } from "./profile-views.js";
import { checkWorkingConnection } from "./working-connections.js";

function fixture() {
  const registry = new ProfileRegistry();
  const profile = composeModelProfile(
    { profile: { id: "universal", version: "1.0.0" } },
    registry.list(),
  );
  const concept = profile.nodeTypes.find((type) => type.localTypeId === "concept")!.id;
  const note = profile.nodeTypes.find((type) => type.special === "annotation")!.id;
  const relates = profile.edgeTypes.find((type) => type.universalKind === "relates")!;
  const annotates = profile.edgeTypes.find((type) => type.universalKind === "annotates")!;
  const document = createDocument(
    { id: "edge-label-connections", name: "Edge label connections" },
    profile,
  );
  for (const [index, id] of ["a", "b", "c", "d", "note"].entries()) {
    document.entities[id] = { id, type: id === "note" ? note : concept, label: id, properties: {} };
    document.views.main.nodes[`n${id}`] = {
      id: `n${id}`,
      entityId: id,
      x: index * 220,
      y: 80,
      width: 172,
      height: 62,
    };
  }
  for (const [id, sourceId, targetId] of [
    ["ab", "a", "b"],
    ["cd", "c", "d"],
  ]) {
    document.relationships[id] = {
      id,
      type: relates.id,
      sourceId,
      targetId,
      label: `Label ${id}`,
      properties: {},
    };
    document.views.main.edges[`e${id}`] = {
      id: `e${id}`,
      relationshipId: id,
      sourceOccurrenceId: `n${sourceId}`,
      targetOccurrenceId: `n${targetId}`,
    };
  }
  return {
    profile,
    relates,
    annotates,
    snapshot: { document, checksum: "edge-label-fixture" } as ModelSnapshot,
  };
}

function create(type: string, source: string, target: string, id = "new-link") {
  return CreateEdgeOperation.create({
    elementTypeId: edgeType(type),
    sourceElementId: source,
    targetElementId: target,
    args: { clientRelationshipId: id, clientEdgeOccurrenceId: `e${id}`, routeMode: "auto" },
  });
}

describe("edge label connection interactions", () => {
  test("annotation creation through a label creates a joined occurrence and one semantic relationship atomically", () => {
    const { profile, annotates, snapshot } = fixture(),
      before = structuredClone(snapshot);
    const operations = translateCanvasOperation(
      create(annotates.id, "node:nnote", nodeKey(edgeLabelOccurrenceId("eab"))),
      snapshot,
      profile,
      "main",
    );
    expect(operations.some((operation) => operation.kind === "createEntity")).toBe(false);
    expect(operations.filter((operation) => operation.kind === "addNodeOccurrence")).toHaveLength(
      1,
    );
    const authoritative = applyOperations(snapshot.document, profile, operations);
    const optimistic = projectOptimisticOperations(snapshot.document, operations, profile).document;
    const joined = edgeLabelOccurrenceId("eab");
    expect(authoritative.relationships["new-link"]).toMatchObject({
      sourceId: "note",
      targetId: relationObjectId("ab"),
    });
    expect(authoritative.views.main.nodeHints?.[joined]).toEqual({ edgeOccurrenceId: "eab" });
    expect(authoritative.views.main.edges["enew-link"]).toMatchObject({
      sourceOccurrenceId: "nnote",
      targetOccurrenceId: joined,
    });
    expect(optimistic.views.main).toEqual(authoritative.views.main);
    expect(optimistic.relationships).toEqual(authoritative.relationships);
    expect(snapshot).toEqual(before);
    const repeated = translateCanvasOperation(
      create(annotates.id, "node:nnote", "edge:eab", "another-link"),
      { ...snapshot, document: authoritative },
      profile,
      "main",
    );
    expect(repeated.filter((operation) => operation.kind === "addNodeOccurrence")).toHaveLength(0);
  });

  test("edge to node and edge to edge connections use the same canonical pointer identities", () => {
    for (const target of ["node:nc", "edge:ecd"]) {
      const { profile, relates, snapshot } = fixture();
      const operations = translateCanvasOperation(
        create(relates.id, "edge:eab", target),
        snapshot,
        profile,
        "main",
      );
      const next = applyOperations(snapshot.document, profile, operations);
      expect(next.relationships["new-link"]).toMatchObject({
        sourceId: relationObjectId("ab"),
        targetId: target === "node:nc" ? "c" : relationObjectId("cd"),
      });
      expect(operations.filter((operation) => operation.kind === "addNodeOccurrence")).toHaveLength(
        target === "node:nc" ? 1 : 2,
      );
      expect(Object.keys(next.relationships).sort()).toEqual(["ab", "cd", "new-link"]);
    }
  });

  test("All model accepts raw edge and virtual label keys without persisting synthetic nodes", () => {
    for (const target of [
      edgeKey("ab"),
      nodeKey(edgeLabelOccurrenceId("ab")),
      nodeKey(relationObjectId("ab")),
    ]) {
      const { profile, annotates, snapshot } = fixture();
      const operations = translateCanvasOperation(
        create(annotates.id, "node:note", target),
        snapshot,
        profile,
        "@all",
      );
      expect(
        operations.filter(
          (operation) =>
            operation.kind === "addNodeOccurrence" || operation.kind === "createEntity",
        ),
      ).toHaveLength(0);
      const next = applyOperations(snapshot.document, profile, operations);
      expect(next.relationships["new-link"].targetId).toBe(relationObjectId("ab"));
      expect(next.views.main).toEqual(snapshot.document.views.main);
    }
  });

  test("a compound edit reuses a shared label join and stale label keys are rejected", () => {
    const { profile, relates, snapshot } = fixture();
    const operation = CompoundOperation.create([
      create(relates.id, "node:na", "edge:ecd", "first-link"),
      create(relates.id, "node:nb", nodeKey(edgeLabelOccurrenceId("ecd")), "second-link"),
    ]);
    const operations = translateCanvasOperation(operation, snapshot, profile, "main");
    expect(operations.filter((operation) => operation.kind === "addNodeOccurrence")).toHaveLength(
      1,
    );
    const next = applyOperations(snapshot.document, profile, operations);
    expect(next.relationships["first-link"].targetId).toBe(
      next.relationships["second-link"].targetId,
    );
    delete snapshot.document.views.main.edges.ecd;
    expect(() =>
      translateCanvasOperation(
        create(relates.id, "node:na", nodeKey(edgeLabelOccurrenceId("ecd"))),
        snapshot,
        profile,
        "main",
      ),
    ).toThrow("no longer visible");
  });

  test("reconnecting to a label keeps authored bends and updates semantic and visual endpoints together", () => {
    const { profile, relates, snapshot } = fixture();
    const initial: Operation[] = [
      {
        kind: "createRelationship",
        relationship: {
          id: "loose",
          type: relates.id,
          sourceId: "note",
          targetId: "c",
          properties: {},
        },
      },
      {
        kind: "addEdgeOccurrence",
        viewId: "main",
        occurrence: {
          id: "eloose",
          relationshipId: "loose",
          sourceOccurrenceId: "nnote",
          targetOccurrenceId: "nc",
          routing: "polyline",
          routeMode: "manual",
          routingPoints: [{ x: 170, y: 40 }],
          labelPlacement: { segment: 0, ratio: 0.5, offset: 20 },
        },
      },
    ];
    snapshot.document = applyOperations(snapshot.document, profile, initial);
    const previous = structuredClone(snapshot.document.views.main.edges.eloose);
    const changes = translateCanvasOperation(
      ReconnectEdgeOperation.create({
        edgeElementId: "edge:eloose",
        sourceElementId: "node:nnote",
        targetElementId: "edge:eab",
      }),
      snapshot,
      profile,
      "main",
    );
    const next = applyOperations(snapshot.document, profile, changes);
    expect(next.relationships.loose.targetId).toBe(relationObjectId("ab"));
    expect(next.views.main.edges.eloose).toEqual({
      ...previous,
      targetOccurrenceId: edgeLabelOccurrenceId("eab"),
    });
  });

  test("working guidance resolves fresh labels while enforcing allowed annotation directions and missing sources", async () => {
    const { profile, annotates, snapshot } = fixture();
    const pointer = relationObjectId("ab"),
      before = structuredClone(snapshot);
    expect(snapshot.document.entities[pointer]).toBeUndefined();
    expect(
      checkWorkingConnection(snapshot.document, profile, {
        viewId: "main",
        edgeTypeId: annotates.id,
        sourceId: "note",
        targetId: pointer,
      }),
    ).toEqual({ allowed: true });
    expect(
      checkWorkingConnection(snapshot.document, profile, {
        viewId: "main",
        edgeTypeId: annotates.id,
        sourceId: pointer,
        targetId: "note",
      }).allowed,
    ).toBe(false);
    expect(
      checkWorkingConnection(snapshot.document, profile, {
        viewId: "main",
        edgeTypeId: annotates.id,
        sourceId: "note",
        targetId: relationObjectId("missing"),
      }).allowed,
    ).toBe(false);
    const relation = profile.nodeTypes.find((type) => type.localTypeId === "relation")!;
    const node = Object.assign(new WorkspaceNode(), {
      id: nodeKey(edgeLabelOccurrenceId("eab")),
      type: nodeType(relation.id),
      position: { x: 210, y: 55 },
      size: { width: 80, height: 20 },
      args: {
        edgeLabelAnchor: true,
        edgeOccurrenceId: "eab",
        entityId: pointer,
        occurrenceId: edgeLabelOccurrenceId("eab"),
      },
    });
    const target = connectionEndpoint(node, { x: 999, y: 999 })!;
    expect(target.point).toEqual({ x: 250, y: 65 });
    expect(creationType(profile, "general", target, annotates.id)).toBeUndefined();
    const note = Object.assign(new WorkspaceNode(), {
      id: "node:nnote",
      type: nodeType(snapshot.document.entities.note.type),
      position: { x: 0, y: 0 },
      size: { width: 100, height: 60 },
      args: { entityId: "note", occurrenceId: "nnote" },
    });
    const source = connectionEndpoint(note)!;
    expect(
      await validateConnection(
        snapshot.document.id,
        "main",
        { kind: "create", endpoint: source, type: annotates },
        target,
        { revision: snapshot.document.revision, checksum: snapshot.checksum },
        new AbortController().signal,
        snapshot,
        profile,
      ),
    ).toEqual({ allowed: true });
    expect(snapshot).toEqual(before);
  });

  test("remote reconnection preview includes a new label placement and retains the displayed version guard", async () => {
    const { profile, relates, snapshot } = fixture();
    snapshot.document = applyOperations(snapshot.document, profile, [
      {
        kind: "createRelationship",
        relationship: {
          id: "loose",
          type: relates.id,
          sourceId: "note",
          targetId: "c",
          properties: {},
        },
      },
      {
        kind: "addEdgeOccurrence",
        viewId: "main",
        occurrence: {
          id: "eloose",
          relationshipId: "loose",
          sourceOccurrenceId: "nnote",
          targetOccurrenceId: "nc",
        },
      },
    ]);
    const endpoint = (id: string) =>
      connectionEndpoint(
        Object.assign(new WorkspaceNode(), {
          id: nodeKey(`n${id}`),
          type: nodeType(snapshot.document.entities[id].type),
          position: { x: 0, y: 0 },
          size: { width: 100, height: 60 },
          args: { entityId: id, occurrenceId: `n${id}` },
        }),
      )!;
    const occurrenceId = edgeLabelOccurrenceId("eab");
    const relationType = profile.nodeTypes.find((type) => type.localTypeId === "relation")!;
    const label = connectionEndpoint(
      Object.assign(new WorkspaceNode(), {
        id: nodeKey(occurrenceId),
        type: nodeType(relationType.id),
        position: { x: 200, y: 50 },
        size: { width: 80, height: 24 },
        args: {
          entityId: relationObjectId("ab"),
          occurrenceId,
          edgeLabelAnchor: true,
          edgeLabelVirtual: true,
          edgeOccurrenceId: "eab",
        },
      }),
    )!;
    const previousFetch = globalThis.fetch;
    let captured:
      | { expectedRevision: number; expectedChecksum: string; operations: Operation[] }
      | undefined;
    globalThis.fetch = (async (_url, init) => {
      captured = JSON.parse(String(init?.body));
      return new Response(JSON.stringify({ valid: true, diagnostics: [] }));
    }) as typeof fetch;
    try {
      const version = { revision: snapshot.document.revision, checksum: snapshot.checksum };
      const result = await validateConnection(
        snapshot.document.id,
        "main",
        {
          kind: "reconnect",
          type: relates,
          side: "target",
          source: endpoint("note"),
          target: endpoint("c"),
          edge: {
            args: { relationshipId: "loose", occurrenceId: "eloose" },
            routingPoints: [],
          } as never,
        },
        label,
        version,
        new AbortController().signal,
      );
      expect(result).toEqual({ allowed: true });
      expect(captured).toMatchObject({
        expectedRevision: version.revision,
        expectedChecksum: version.checksum,
      });
      const next = applyOperations(snapshot.document, profile, captured!.operations);
      expect(next.views.main.nodeHints?.[occurrenceId]?.edgeOccurrenceId).toBe("eab");
      expect(next.relationships.loose.targetId).toBe(relationObjectId("ab"));
    } finally {
      globalThis.fetch = previousFetch;
    }
  });
});
