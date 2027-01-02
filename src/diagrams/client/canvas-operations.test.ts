import { describe, expect, test } from "bun:test";
import {
  ApplyLabelEditOperation,
  ChangeBoundsOperation,
  ChangeRoutingPointsOperation,
  CompoundOperation,
  CreateEdgeOperation,
  CreateNodeOperation,
  DeleteElementOperation,
  ReconnectEdgeOperation,
} from "@eclipse-glsp/protocol";
import { composeModelProfile } from "../composition.js";
import type { ModelSnapshot, Profile } from "../contracts.js";
import { applyOperations, createDocument } from "../domain.js";
import { edgeType, nodeType, portKey } from "../glsp/wire.js";
import { ProfileRegistry } from "../profiles.js";
import { ALL_VIEW_ID, projectView } from "../projections.js";
import { viewReferenceId } from "../view-references.js";
import { translateCanvasOperation } from "./canvas-operations.js";
import { nodeCenter, snapNodePosition } from "./grid.js";
import {
  getPresentationMode,
  setNodeSlotDisplay,
  setPresentationMode,
} from "./presentation-state.js";

const profile: Profile = {
  id: "test",
  version: "1.0.0",
  label: "Test",
  description: "Translation fixture",
  constraints: [],
  nodeTypes: [
    {
      id: "item",
      label: "Item",
      shape: "rect",
      color: "#123456",
      properties: { owner: { type: "string", label: "Owner", default: "Unassigned" } },
      ports: [{ id: "out", label: "Out", direction: "out", side: "right" }],
    },
    { id: "junction", label: "Junction", shape: "junction", color: "#123456" },
  ],
  edgeTypes: [
    {
      id: "link",
      label: "Link",
      sources: ["item"],
      targets: ["item"],
      properties: { weight: { type: "number", label: "Weight", default: 1 } },
    },
  ],
  viewTypes: [{ id: "restricted", label: "Restricted", nodeTypes: ["junction"], edgeTypes: [] }],
};

function fixture(): ModelSnapshot {
  return {
    checksum: "confirmed-revision",
    projectionGeneration: 3,
    document: {
      schemaVersion: 1,
      id: "model",
      name: "Model",
      revision: 7,
      profile: { id: profile.id, version: profile.version },
      entities: {
        a: {
          id: "a",
          type: "item",
          label: "A",
          properties: {},
          ports: structuredClone(profile.nodeTypes[0].ports),
        },
        b: { id: "b", type: "item", label: "B", properties: {} },
        c: { id: "c", type: "item", label: "C", properties: {} },
      },
      relationships: {
        ab: {
          id: "ab",
          type: "link",
          sourceId: "a",
          targetId: "b",
          sourcePortId: "out",
          properties: {},
        },
      },
      views: {
        main: {
          id: "main",
          name: "Main",
          nodes: {
            na: { id: "na", entityId: "a", x: 10, y: 20, width: 172, height: 62 },
            na2: { id: "na2", entityId: "a", x: 200, y: 20, width: 172, height: 62 },
            nb: { id: "nb", entityId: "b", x: 30, y: 40, width: 172, height: 62 },
            nc: { id: "nc", entityId: "c", x: 50, y: 60, width: 172, height: 62 },
          },
          edges: {
            eab: {
              id: "eab",
              relationshipId: "ab",
              sourceOccurrenceId: "na",
              targetOccurrenceId: "nb",
              routing: "polyline",
              routingPoints: [{ x: 21, y: 30 }],
            },
          },
        },
      },
    },
  };
}

const createEdge = (args: Record<string, string | number | boolean> = {}) =>
  CreateEdgeOperation.create({
    elementTypeId: edgeType("link"),
    sourceElementId: portKey("na", "out"),
    targetElementId: "node:nb",
    args,
  });

describe("optimistic graph operation translation", () => {
  test("view palette creation reuses canonical or legacy pointers and creates only new occurrences", () => {
    const registry = new ProfileRegistry(),
      pin = registry.get("universal");
    const mounted = composeModelProfile(
      { profile: { id: pin.id, version: pin.version } },
      registry.list(),
    );
    const type = mounted.nodeTypes.find((type) => type.special === "view")!.id;
    let document = createDocument(
      { id: "references", name: "References", profileId: pin.id },
      mounted,
    );
    let sequence = 0;
    const create = (viewId: string) =>
      translateCanvasOperation(
        CreateNodeOperation.create(nodeType(type), {
          args: { properties: JSON.stringify({ viewId }) },
        }),
        { document, checksum: "fixture" },
        mounted,
        "main",
        () => `occurrence-${++sequence}`,
      );
    const first = create("main");
    const id = viewReferenceId(document.id, "main");
    expect(first[0]).toMatchObject({
      kind: "createEntity",
      entity: { id, properties: { modelId: document.id, viewId: "main" } },
    });
    document = applyOperations(document, mounted, first);
    const repeated = create("main");
    expect(repeated).toHaveLength(1);
    expect(repeated[0]).toMatchObject({ kind: "addNodeOccurrence", occurrence: { entityId: id } });
    document = applyOperations(document, mounted, repeated);
    expect(Object.keys(document.entities)).toEqual([id]);
    expect(Object.keys(document.views.main.nodes)).toHaveLength(2);
    document = applyOperations(document, mounted, [
      { kind: "createView", viewId: "detail", name: "Detail" },
      {
        kind: "createEntity",
        entity: {
          id: "legacy-reference",
          type,
          label: "Legacy alias",
          properties: { viewId: "detail" },
        },
      },
    ]);
    const legacy = create("detail");
    expect(legacy).toHaveLength(1);
    expect(legacy[0]).toMatchObject({
      kind: "addNodeOccurrence",
      occurrence: { entityId: "legacy-reference" },
    });
    const remote = translateCanvasOperation(
      CreateNodeOperation.create(nodeType(type), {
        args: { properties: JSON.stringify({ modelId: "peer", viewId: "main" }) },
      }),
      { document, checksum: "fixture" },
      mounted,
      "main",
      () => `occurrence-${++sequence}`,
    );
    expect(remote[0]).toMatchObject({
      kind: "createEntity",
      entity: {
        id: viewReferenceId("peer", "main"),
        properties: { modelId: "peer", viewId: "main" },
      },
    });
  });

  test("creates stable node and occurrence IDs with defaults, copied ports, and rounded geometry", () => {
    const snapshot = fixture(),
      original = structuredClone(snapshot);
    const operations = translateCanvasOperation(
      CreateNodeOperation.create(nodeType("item"), {
        location: { x: 10.7, y: -2.4 },
        args: {
          clientEntityId: "pending",
          clientOccurrenceId: "pending-occurrence",
          properties: '{"owner":"Ada"}',
        },
      }),
      snapshot,
      profile,
      "main",
      () => {
        throw new Error("Stable IDs must be reused");
      },
    );
    expect(operations).toEqual([
      {
        kind: "createEntity",
        entity: {
          id: "pending",
          type: "item",
          label: "Item",
          properties: { owner: "Ada" },
          ports: profile.nodeTypes[0].ports,
        },
      },
      {
        kind: "addNodeOccurrence",
        viewId: "main",
        occurrence: {
          id: "pending-occurrence",
          entityId: "pending",
          x: 11,
          y: -2,
          width: 172,
          height: 62,
        },
      },
    ]);
    expect(snapshot).toEqual(original);
    if (operations[0].kind === "createEntity")
      expect(operations[0].entity.ports).not.toBe(profile.nodeTypes[0].ports);
  });

  test("creation retains center-snapped placements and precise grid coordinates", () => {
    const location = snapNodePosition(
      { x: 21, y: -13 },
      { width: 172, height: 62 },
      { enabled: true, visible: false, size: 20 },
    );
    const create = (position: { x: number; y: number }) =>
      translateCanvasOperation(
        CreateNodeOperation.create(nodeType("item"), {
          location: position,
          args: { clientEntityId: "centered", clientOccurrenceId: "centered-node", gridSnap: true },
        }),
        fixture(),
        profile,
        "main",
      );
    const placed = create(location)[1];
    expect(placed.kind).toBe("addNodeOccurrence");
    if (placed.kind === "addNodeOccurrence") {
      expect(placed.occurrence).toMatchObject({ x: 14, y: -11, width: 172, height: 62 });
      expect(nodeCenter(placed.occurrence)).toEqual({ x: 100, y: 20 });
    }
    expect(create({ x: -86.5, y: -31.25 })[1]).toMatchObject({
      occurrence: { x: -86.5, y: -31.25 },
    });
  });

  test("uses canonical entity identity and geometry in All model", () => {
    const operations = translateCanvasOperation(
      CreateNodeOperation.create(nodeType("junction"), {
        args: { clientEntityId: "pending", clientOccurrenceId: "pending" },
      }),
      fixture(),
      profile,
      ALL_VIEW_ID,
    );
    expect(operations[1]).toEqual({
      kind: "updateNodeOccurrence",
      viewId: ALL_VIEW_ID,
      occurrenceId: "pending",
      bounds: { x: 72, y: 72, width: 30, height: 30 },
    });
    expect(() =>
      translateCanvasOperation(
        CreateNodeOperation.create(nodeType("item"), {
          args: { clientEntityId: "pending", clientOccurrenceId: "different" },
        }),
        fixture(),
        profile,
        ALL_VIEW_ID,
      ),
    ).toThrow("all-model occurrence");
  });

  test("Structree creation sizes the visible object card while keeping its subsystem type", () => {
    const previous = getPresentationMode();
    try {
      setPresentationMode("structree");
      const snapshot = fixture(),
        before = structuredClone(snapshot);
      const operations = translateCanvasOperation(
        CreateNodeOperation.create(nodeType("junction"), {
          args: { clientEntityId: "junction-new", clientOccurrenceId: "junction-node" },
        }),
        snapshot,
        profile,
        "main",
      );
      expect(operations[0]).toMatchObject({ kind: "createEntity", entity: { type: "junction" } });
      expect(operations[1]).toMatchObject({
        kind: "addNodeOccurrence",
        occurrence: { width: 172, height: 62 },
      });
      expect(snapshot).toEqual(before);
    } finally {
      setPresentationMode(previous);
    }
  });

  test("resolves an immediately created working node as a port-aware edge endpoint", () => {
    const working = fixture();
    working.document.entities.pending = {
      id: "pending",
      type: "item",
      label: "Waiting",
      properties: {},
    };
    working.document.views.main.nodes.npending = {
      id: "npending",
      entityId: "pending",
      x: 80,
      y: 80,
      width: 172,
      height: 62,
    };
    const operation = createEdge({
      clientRelationshipId: "pending-link",
      clientEdgeOccurrenceId: "pending-edge",
      routing: "orthogonal-rounded",
      routingPoints: '[{"x":12,"y":24}]',
      properties: '{"weight":2}',
    });
    operation.targetElementId = "node:npending";
    expect(translateCanvasOperation(operation, working, profile, "main")).toEqual([
      {
        kind: "createRelationship",
        relationship: {
          id: "pending-link",
          type: "link",
          sourceId: "a",
          targetId: "pending",
          sourcePortId: "out",
          properties: { weight: 2 },
        },
      },
      {
        kind: "addEdgeOccurrence",
        viewId: "main",
        occurrence: {
          id: "pending-edge",
          relationshipId: "pending-link",
          sourceOccurrenceId: "na",
          targetOccurrenceId: "npending",
          routing: "orthogonal-rounded",
          routingPoints: [{ x: 12, y: 24 }],
        },
      },
    ]);
  });

  test("generated identities are assigned before queueing and All model needs no redundant edge occurrence", () => {
    let sequence = 0;
    const operation = CreateEdgeOperation.create({
      elementTypeId: edgeType("link"),
      sourceElementId: "node:a",
      targetElementId: "node:b",
    });
    const operations = translateCanvasOperation(
      operation,
      fixture(),
      profile,
      ALL_VIEW_ID,
      () => `id-${++sequence}`,
    );
    expect(operations).toEqual([
      {
        kind: "createRelationship",
        relationship: {
          id: "relationship-id-1",
          type: "link",
          sourceId: "a",
          targetId: "b",
          properties: { weight: 1 },
        },
      },
    ]);
    expect(sequence).toBe(1);
  });

  test("new connections keep View default and carry automatic ownership in saved and All views", () => {
    for (const viewId of ["main", ALL_VIEW_ID]) {
      const args = {
        clientRelationshipId: "inherited-link",
        clientEdgeOccurrenceId: "inherited-edge",
        routeMode: "auto",
      };
      const operation =
        viewId === "main"
          ? createEdge(args)
          : CreateEdgeOperation.create({
              elementTypeId: edgeType("link"),
              sourceElementId: "node:a",
              targetElementId: "node:c",
              args,
            });
      const operations = translateCanvasOperation(operation, fixture(), profile, viewId);
      expect(operations).toHaveLength(2);
      const occurrence = operations[1];
      const geometry = occurrence.kind === "addEdgeOccurrence" ? occurrence.occurrence : occurrence;
      expect(geometry).toMatchObject({ routeMode: "auto" });
      expect(Object.hasOwn(geometry, "routing")).toBe(false);
      expect(Object.hasOwn(geometry, "routingPoints")).toBe(false);
      if (viewId === ALL_VIEW_ID)
        expect(occurrence).toMatchObject({
          kind: "updateEdgeOccurrence",
          occurrenceId: "inherited-link",
        });
    }
  });

  test("authored connection bends inherit shape while retaining manual ownership", () => {
    const operations = translateCanvasOperation(
      createEdge({
        clientRelationshipId: "draft-link",
        clientEdgeOccurrenceId: "draft-edge",
        routeMode: "manual",
        routingPoints: '[{"x":260,"y":80}]',
      }),
      fixture(),
      profile,
      "main",
    );
    const occurrence = operations[1];
    expect(occurrence).toMatchObject({
      kind: "addEdgeOccurrence",
      occurrence: { routeMode: "manual", routingPoints: [{ x: 260, y: 80 }] },
    });
    if (occurrence.kind !== "addEdgeOccurrence") throw new Error("Expected an edge occurrence.");
    expect(Object.hasOwn(occurrence.occurrence, "routing")).toBe(false);
    expect(() =>
      translateCanvasOperation(createEdge({ routeMode: "invalid" }), fixture(), profile, "main"),
    ).toThrow("automatic or manual");
  });

  test("reconnection updates canonical endpoints, clears old ports, and preserves occurrence routing", () => {
    const operations = translateCanvasOperation(
      ReconnectEdgeOperation.create({
        edgeElementId: "edge:eab",
        sourceElementId: "node:na2",
        targetElementId: "node:nc",
      }),
      fixture(),
      profile,
      "main",
    );
    expect(operations).toEqual([
      {
        kind: "updateRelationship",
        relationshipId: "ab",
        sourceId: "a",
        targetId: "c",
        sourcePortId: null,
        targetPortId: null,
      },
      { kind: "removeOccurrence", viewId: "main", occurrenceId: "eab" },
      {
        kind: "addEdgeOccurrence",
        viewId: "main",
        occurrence: {
          id: "eab",
          relationshipId: "ab",
          sourceOccurrenceId: "na2",
          targetOccurrenceId: "nc",
          routing: "polyline",
          routingPoints: [{ x: 21, y: 30 }],
        },
      },
    ]);
  });

  test("reconnection to the same port and occurrences is a no-op", () => {
    expect(
      translateCanvasOperation(
        ReconnectEdgeOperation.create({
          edgeElementId: "edge:eab",
          sourceElementId: portKey("na", "out"),
          targetElementId: "node:nb",
        }),
        fixture(),
        profile,
        "main",
      ),
    ).toEqual([]);
  });

  test("reconnection preserves the unchanged collapsed port binding and saved bends", () => {
    const previous = getPresentationMode();
    try {
      setPresentationMode("structree");
      const snapshot = fixture();
      const before = structuredClone(snapshot);
      const reconnect = (sourceElementId: string, targetElementId: string) =>
        translateCanvasOperation(
          ReconnectEdgeOperation.create({
            edgeElementId: "edge:eab",
            sourceElementId,
            targetElementId,
          }),
          snapshot,
          profile,
          "main",
        );
      expect(reconnect("node:na", "node:nb")).toEqual([]);
      expect(reconnect("node:na", "node:nc")).toEqual([
        {
          kind: "updateRelationship",
          relationshipId: "ab",
          sourceId: "a",
          targetId: "c",
          sourcePortId: "out",
          targetPortId: null,
        },
        { kind: "removeOccurrence", viewId: "main", occurrenceId: "eab" },
        {
          kind: "addEdgeOccurrence",
          viewId: "main",
          occurrence: { ...snapshot.document.views.main.edges.eab, targetOccurrenceId: "nc" },
        },
      ]);
      expect(snapshot).toEqual(before);
      expect(reconnect("node:na2", "node:nb")[0]).toMatchObject({
        kind: "updateRelationship",
        sourcePortId: null,
      });
      setNodeSlotDisplay(snapshot.document.id, "a", "expanded");
      expect(reconnect("node:na", "node:nb")).toEqual([
        {
          kind: "updateRelationship",
          relationshipId: "ab",
          sourceId: "a",
          targetId: "b",
          sourcePortId: null,
          targetPortId: null,
        },
      ]);
    } finally {
      setPresentationMode(previous);
    }
  });

  test("moves and resizes preserve precise grid geometry and omit unchanged nodes", () => {
    const operation = ChangeBoundsOperation.create([
      { elementId: "node:na", newPosition: { x: 10, y: 20 }, newSize: { width: 172, height: 62 } },
      {
        elementId: "node:nb",
        newPosition: { x: 30.5, y: 41.25 },
        newSize: { width: 180, height: 70 },
      },
    ]);
    operation.args = { gridSnap: true };
    expect(translateCanvasOperation(operation, fixture(), profile, "main")).toEqual([
      {
        kind: "updateNodeOccurrence",
        viewId: "main",
        occurrenceId: "nb",
        bounds: { x: 30.5, y: 41.25, width: 180, height: 70 },
      },
    ]);
    operation.args = {};
    expect(translateCanvasOperation(operation, fixture(), profile, "main")[0]).toMatchObject({
      bounds: { x: 31, y: 41 },
    });
  });

  test("routing preserves manual mode and explicit edge label placement", () => {
    expect(
      translateCanvasOperation(
        ChangeRoutingPointsOperation.create(
          [{ elementId: "edge:eab", newRoutingPoints: [{ x: 2, y: 5 }] }],
          {
            args: { routeMode: "manual", labelSegment: 1, labelRatio: 0.4, labelOffset: 9 },
          },
        ),
        fixture(),
        profile,
        "main",
      ),
    ).toEqual([
      {
        kind: "updateEdgeOccurrence",
        viewId: "main",
        occurrenceId: "eab",
        routingPoints: [{ x: 2, y: 5 }],
        routeMode: "manual",
        labelPlacement: { segment: 1, ratio: 0.4, offset: 9 },
      },
    ]);
    expect(
      translateCanvasOperation(
        ChangeRoutingPointsOperation.create([{ elementId: "edge:eab", newRoutingPoints: [] }], {
          args: { clearLabelPlacement: true },
        }),
        fixture(),
        profile,
        "main",
      )[0],
    ).toMatchObject({ routingPoints: [], labelPlacement: null });
  });

  test("inline labels are trimmed, no-op aware, and never misdirected from a port", () => {
    expect(
      translateCanvasOperation(
        ApplyLabelEditOperation.create({ labelId: "node:na", text: "  Renamed  " }),
        fixture(),
        profile,
        "main",
      ),
    ).toEqual([{ kind: "updateEntity", entityId: "a", label: "Renamed" }]);
    expect(
      translateCanvasOperation(
        ApplyLabelEditOperation.create({ labelId: "node:na", text: " A " }),
        fixture(),
        profile,
        "main",
      ),
    ).toEqual([]);
    expect(() =>
      translateCanvasOperation(
        ApplyLabelEditOperation.create({ labelId: portKey("na", "out"), text: "Wrong" }),
        fixture(),
        profile,
        "main",
      ),
    ).toThrow("Adjust ports");
  });

  test("Delete removes deduplicated view occurrences, edges before nodes, and protects All model membership", () => {
    expect(
      translateCanvasOperation(
        DeleteElementOperation.create(["node:na", "edge:eab", "node:na"]),
        fixture(),
        profile,
        "main",
      ),
    ).toEqual([
      { kind: "removeOccurrence", viewId: "main", occurrenceId: "eab" },
      { kind: "removeOccurrence", viewId: "main", occurrenceId: "na" },
    ]);
    expect(() =>
      translateCanvasOperation(
        DeleteElementOperation.create(["node:a"]),
        fixture(),
        profile,
        ALL_VIEW_ID,
      ),
    ).toThrow("All model always includes");
  });

  test("compound edits translate atomically and reject oversized or deeply nested batches", () => {
    const rename = ApplyLabelEditOperation.create({ labelId: "node:na", text: "New" });
    expect(
      translateCanvasOperation(
        CompoundOperation.create([rename, DeleteElementOperation.create(["edge:eab"])]),
        fixture(),
        profile,
        "main",
      ),
    ).toHaveLength(2);
    expect(() =>
      translateCanvasOperation(
        CompoundOperation.create(Array.from({ length: 51 }, () => rename)),
        fixture(),
        profile,
        "main",
      ),
    ).toThrow("too large");
    expect(() =>
      translateCanvasOperation(
        CompoundOperation.create([
          CompoundOperation.create([
            CompoundOperation.create([CompoundOperation.create([rename])]),
          ]),
        ]),
        fixture(),
        profile,
        "main",
      ),
    ).toThrow("too large");
  });

  test("large geometry updates compact to one operation without losing any placements", () => {
    const snapshot = fixture();
    const bounds = Array.from({ length: 257 }, (_, i) => {
      const id = `copy-${i}`;
      snapshot.document.views.main.nodes[id] = {
        id,
        entityId: "a",
        x: 0,
        y: 0,
        width: 172,
        height: 62,
      };
      return {
        elementId: `node:${id}`,
        newPosition: { x: i + 1, y: 5 },
        newSize: { width: 172, height: 62 },
      };
    });
    const operations = translateCanvasOperation(
      ChangeBoundsOperation.create(bounds),
      snapshot,
      profile,
      "main",
    );
    expect(operations).toHaveLength(1);
    expect(operations[0].kind).toBe("updateViewLayout");
    if (operations[0].kind === "updateViewLayout")
      expect(Object.keys(operations[0].nodes!)).toHaveLength(257);
  });

  test("view type filters, missing endpoints, invalid stable IDs, and malformed routes reject locally", () => {
    const snapshot = fixture();
    snapshot.document.views.main.viewTypeId = "restricted";
    expect(() =>
      translateCanvasOperation(
        CreateNodeOperation.create(nodeType("item")),
        snapshot,
        profile,
        "main",
      ),
    ).toThrow("unavailable in the active view");
    expect(() =>
      translateCanvasOperation(
        CreateNodeOperation.create(nodeType("item"), { args: { clientEntityId: "__proto__" } }),
        fixture(),
        profile,
        "main",
      ),
    ).toThrow("stable identifier");
    expect(() =>
      translateCanvasOperation(
        CreateNodeOperation.create(nodeType("item"), { args: { properties: "[]" } }),
        fixture(),
        profile,
        "main",
      ),
    ).toThrow("property object");
    const missing = createEdge();
    missing.targetElementId = "node:not-in-view";
    expect(() => translateCanvasOperation(missing, fixture(), profile, "main")).toThrow(
      "no longer visible",
    );
    expect(() =>
      translateCanvasOperation(createEdge({ routing: "bogus" }), fixture(), profile, "main"),
    ).toThrow("Choose smooth");
    expect(() =>
      translateCanvasOperation(
        createEdge({ routingPoints: '[{"x":1,"y":2,"extra":3}]' }),
        fixture(),
        profile,
        "main",
      ),
    ).toThrow("finite routing points");
    expect(() =>
      translateCanvasOperation(
        CreateNodeOperation.create(nodeType("item")),
        fixture(),
        profile,
        "gone",
      ),
    ).toThrow("view no longer exists");
  });

  test("canonical All model geometry remains addressable using the working projection", () => {
    const snapshot = fixture(),
      view = projectView(snapshot.document, profile, ALL_VIEW_ID),
      node = view.nodes.a;
    expect(
      translateCanvasOperation(
        ChangeBoundsOperation.create([
          {
            elementId: "node:a",
            newPosition: { x: node.x + 10, y: node.y + 5 },
            newSize: { width: node.width, height: node.height },
          },
        ]),
        snapshot,
        profile,
        ALL_VIEW_ID,
      ),
    ).toEqual([
      {
        kind: "updateNodeOccurrence",
        viewId: ALL_VIEW_ID,
        occurrenceId: "a",
        bounds: { x: node.x + 10, y: node.y + 5, width: node.width, height: node.height },
      },
    ]);
  });
});
