import assert from "node:assert/strict";
import test from "node:test";
import { liveRoutingSignature } from "../client/live-routing-state.js";
import type { DiagramDisplayOptions, ModelDocument, Profile } from "../contracts.js";

function fixture() {
  const profile: Profile = {
    id: "test",
    version: "1",
    label: "Test",
    description: "",
    constraints: [],
    nodeTypes: [{ id: "box", label: "Box", shape: "rect", color: "#333" }],
    edgeTypes: [
      {
        id: "link",
        label: "Link",
        sources: ["box"],
        targets: ["box"],
        color: "#333",
        lineStyle: "solid",
        targetMarker: "triangle",
      },
    ],
  };
  const model: ModelDocument = {
    schemaVersion: 1,
    id: "model",
    name: "Model",
    revision: 1,
    profile: { id: profile.id, version: profile.version },
    entities: {
      a: { id: "a", type: "box", label: "A", properties: {} },
      b: { id: "b", type: "box", label: "B", properties: {} },
    },
    relationships: {
      link: {
        id: "link",
        type: "link",
        label: "Flow",
        sourceId: "a",
        targetId: "b",
        properties: {},
      },
    },
    views: {
      main: {
        id: "main",
        name: "Main",
        nodes: {
          a: { id: "a", entityId: "a", x: 0, y: 0, width: 100, height: 60 },
          b: { id: "b", entityId: "b", x: 300, y: 0, width: 100, height: 60 },
        },
        edges: {
          e: {
            id: "e",
            relationshipId: "link",
            sourceOccurrenceId: "a",
            targetOccurrenceId: "b",
            routeMode: "auto",
            routing: "orthogonal-rounded",
          },
        },
      },
    },
  };
  const display: DiagramDisplayOptions = { mode: "subsystem" };
  return {
    model,
    profile,
    display,
    signature: () => liveRoutingSignature(model, profile, "main", display),
  };
}

test("route quality expires for geometry, ports, route identity, type and display changes", () => {
  const changes: ((value: ReturnType<typeof fixture>) => void)[] = [
    (f) => {
      f.model.views.main.nodes.a.x += 1;
    },
    (f) => {
      f.model.views.main.nodes.a.width += 1;
    },
    (f) => {
      f.model.views.main.edges.e.routingPoints = [{ x: 170, y: 200 }];
    },
    (f) => {
      f.model.views.main.edges.e.routeMode = "manual";
    },
    (f) => {
      f.model.relationships.link.sourcePortId = "out";
    },
    (f) => {
      f.model.entities.a.ports = [{ id: "out", label: "Output", side: "right", direction: "out" }];
    },
    (f) => {
      f.model.relationships.link.label = "A different sharing group";
    },
    (f) => {
      f.profile.nodeTypes[0].shape = "ellipse";
    },
    (f) => {
      f.display.mode = "structree-with-slots";
    },
    (f) => {
      f.model.views.main.nodeHints = { a: { ports: { out: { side: "top", offset: 0.5 } } } };
    },
  ];
  for (const change of changes) {
    const f = fixture(),
      before = f.signature();
    change(f);
    assert.notEqual(f.signature(), before);
  }
});

test("revision changes and unrelated views do not invalidate measured routing inputs", () => {
  const f = fixture(),
    before = f.signature();
  f.model.revision++;
  f.model.views.other = { id: "other", name: "Other", nodes: {}, edges: {} };
  assert.equal(f.signature(), before);
});

test("routing input signatures survive serialized object key reordering", () => {
  const f = fixture(),
    before = f.signature();
  const reorder = (value: unknown): unknown =>
    Array.isArray(value)
      ? value.map(reorder)
      : value && typeof value === "object"
        ? Object.fromEntries(
            Object.entries(value)
              .reverse()
              .map(([key, entry]) => [key, reorder(entry)]),
          )
        : value;
  assert.equal(
    liveRoutingSignature(
      reorder(f.model) as ModelDocument,
      reorder(f.profile) as Profile,
      "main",
      f.display,
    ),
    before,
  );
});
