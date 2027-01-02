import assert from "node:assert/strict";
import test from "node:test";
import { updateNamedPortGeometry } from "../client/named-ports.js";
import type { GeometryElement } from "../client/optimistic-geometry.js";
import { composeModelProfile } from "../composition.js";
import type { DiagramView, Operation } from "../contracts.js";
import { applyOperations, createDocument, parseDocument } from "../domain.js";
import { DiagramProjectionCache, projectDiagram } from "../glsp/diagram-projection.js";
import { portKey } from "../glsp/wire.js";
import { nodePortLayoutBounds, portTabs } from "../port-geometry.js";
import { portsForView } from "../port-placement.js";
import { ProfileRegistry } from "../profiles.js";
import { projectView } from "../projections.js";

function fixture() {
  const registry = new ProfileRegistry();
  const base = registry.get("universal");
  const profile = composeModelProfile(
    { profile: { id: base.id, version: base.version } },
    registry.list(),
  );
  let document = createDocument(
    { id: "ports", name: "Port layout", profileId: "universal" },
    profile,
  );
  const apply = (operations: Operation[]) =>
    (document = applyOperations(document, profile, operations));
  apply([
    {
      kind: "createEntity",
      entity: {
        id: "source",
        type: "concept",
        label: "Source",
        properties: {},
        ports: [
          {
            id: "out",
            label: "Connection",
            direction: "out",
            side: "top",
            offset: 0.9,
            edgeTypes: ["relates"],
          },
        ],
      },
    },
    {
      kind: "createEntity",
      entity: { id: "target", type: "concept", label: "Target", properties: {} },
    },
    {
      kind: "createRelationship",
      relationship: {
        id: "link",
        type: "relates",
        sourceId: "source",
        targetId: "target",
        sourcePortId: "out",
        properties: {},
      },
    },
    { kind: "createView", viewId: "other", name: "Other presentation" },
    ...["main", "other"].flatMap((viewId): Operation[] => [
      {
        kind: "addNodeOccurrence",
        viewId,
        includeRelations: false,
        occurrence: { id: "source-node", entityId: "source", x: 0, y: 0, width: 180, height: 120 },
      },
      {
        kind: "addNodeOccurrence",
        viewId,
        includeRelations: false,
        occurrence: {
          id: "target-node",
          entityId: "target",
          x: 350,
          y: 0,
          width: 180,
          height: 120,
        },
      },
      {
        kind: "addEdgeOccurrence",
        viewId,
        occurrence: {
          id: "link-edge",
          relationshipId: "link",
          sourceOccurrenceId: "source-node",
          targetOccurrenceId: "target-node",
        },
      },
    ]),
  ]);
  return {
    get document() {
      return document;
    },
    profile,
    apply,
    view: (id: string) => projectView(document, profile, id),
  };
}

test("one canonical port has independent side and position in each view without changing its semantic source", () => {
  const f = fixture(),
    before = structuredClone(f.document.entities);
  f.apply([
    {
      kind: "updateViewLayout",
      viewId: "main",
      nodeHints: {
        "source-node": { pinned: true, ports: { out: { side: "left", offset: 0.25 } } },
      },
    },
    {
      kind: "updateViewLayout",
      viewId: "other",
      nodeHints: { "source-node": { ports: { out: { side: "top", offset: 0.75 } } } },
    },
  ]);
  const first = portsForView(f.document, f.profile, f.view("main"), {
    mode: "structree-with-slots",
  }).get("source-node")!;
  const second = portsForView(f.document, f.profile, f.view("other"), {
    mode: "structree-with-slots",
  }).get("source-node")!;
  assert.equal(first[0]!.side, "left");
  assert.equal(first[0]!.offset, 0.25);
  assert.equal(second[0]!.side, "top");
  assert.equal(second[0]!.offset, 0.75);
  assert.equal(portTabs(first, { width: 180, height: 120 })[0]!.attachment.y, 30);
  assert.equal(portTabs(second, { width: 180, height: 120 })[0]!.attachment.x, 135);
  const bounds = { x: 0, y: 0, width: 180, height: 120 };
  assert.equal(nodePortLayoutBounds(bounds, before.source!.ports).y, 0);
  assert(nodePortLayoutBounds(bounds, second).y < 0);
  assert.deepEqual(f.document.entities, before);
  assert.deepEqual(parseDocument(f.document), f.document);

  f.apply([
    {
      kind: "updateViewLayout",
      viewId: "main",
      nodeHints: { "source-node": { pinned: true, ports: { out: { side: "auto" } } } },
    },
  ]);
  assert.equal(
    portsForView(f.document, f.profile, f.view("main"), { mode: "structree-with-slots" }).get(
      "source-node",
    )![0]!.side,
    "right",
  );
  assert.equal(
    portsForView(f.document, f.profile, f.view("other"), { mode: "structree-with-slots" }).get(
      "source-node",
    )![0]!.side,
    "top",
  );
  assert.deepEqual(f.document.entities, before);
});

test("server and live port geometry preserve view overrides when neighboring nodes move", () => {
  const f = fixture();
  f.apply([
    {
      kind: "updateViewLayout",
      viewId: "main",
      nodeHints: { "source-node": { ports: { out: { side: "bottom", offset: 0.75 } } } },
    },
  ]);
  const graph = projectDiagram(
    { document: f.document, checksum: "ports" },
    f.view("main"),
    f.profile,
    undefined,
    { mode: "structree-with-slots" },
  ) as unknown as GeometryElement;
  const node = graph.children!.find((child) => child.id === "node:source-node")!;
  const port = node.children!.find((child) => child.id === portKey("source-node", "out"))!;
  const neighbor = graph.children!.find((child) => child.id === "node:target-node")!;
  const initial = structuredClone(port.position);
  assert.equal(port.args?.side, "bottom");
  assert.equal(port.args?.layoutOffset, 0.75);
  neighbor.position = { x: -500, y: 0 };
  updateNamedPortGeometry(graph);
  assert.equal(port.args?.side, "bottom");
  assert.deepEqual(port.position, initial);
  port.args!.layoutSide = "auto";
  delete port.args!.layoutOffset;
  assert.equal(updateNamedPortGeometry(graph), true);
  assert.equal(port.args?.side, "left");
});

test("projection cache distinguishes explicit port placement from an identical automatic placement", () => {
  const f = fixture(),
    cache = new DiagramProjectionCache();
  const base = f.view("main"),
    snapshot = { document: f.document, checksum: "ports" };
  const automatic = projectDiagram(snapshot, base, f.profile, cache, {
    mode: "structree-with-slots",
  });
  const explicit: DiagramView = {
    ...base,
    nodeHints: { "source-node": { ports: { out: { side: "right" } } } },
  };
  const pinned = projectDiagram(snapshot, explicit, f.profile, cache, {
    mode: "structree-with-slots",
  });
  const originalNode = automatic.children.find((child) => child.id === "node:source-node");
  const pinnedNode = pinned.children.find((child) => child.id === "node:source-node");
  assert.notEqual(pinnedNode, originalNode);
  assert.equal(
    pinnedNode?.children.find((child) => child.id === portKey("source-node", "out"))?.args
      ?.layoutSide,
    "right",
  );
});

test("view port hints reject unknown fields, unsafe IDs and out-of-range offsets", () => {
  const f = fixture();
  for (const ports of [
    { out: { offset: 2 } },
    { out: { side: "diagonal" } },
    { out: { x: 12 } },
    { "../out": { side: "left" } },
  ]) {
    const candidate = structuredClone(f.document);
    candidate.views.main!.nodeHints = {
      "source-node": { ports },
    } as unknown as DiagramView["nodeHints"];
    assert.throws(() => parseDocument(candidate));
  }
});
