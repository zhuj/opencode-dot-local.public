import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import { GEdge, GGraph, type RenderingContext } from "@eclipse-glsp/client";
import type { VNode } from "snabbdom";
import {
  connectionEndpoint,
  reconnection,
  validateConnection,
} from "../client/connection-gesture.js";
import { updateNamedPortGeometry } from "../client/named-ports.js";
import type { GeometryElement } from "../client/optimistic-geometry.js";
import {
  getDisplayOptions,
  getPresentationMode,
  setNodeSlotDisplay,
  setPresentationMode,
} from "../client/presentation-state.js";
import {
  WorkspaceNode,
  WorkspaceNodeView,
  WorkspacePort,
  WorkspacePortView,
} from "../client/profile-views.js";
import { slotToggleBounds } from "../client/slot-toggle.js";
import { WorkingGraph } from "../client/working-graph.js";
import type { ModelSnapshot, Profile } from "../contracts.js";
import { edgeType, nodeType, portKey } from "../glsp/wire.js";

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
    checksum: "unchanged",
    document: {
      schemaVersion: 1,
      id: "slots",
      name: "Slots",
      revision: 1,
      profile: { id: "test", version: "1" },
      entities: {
        a: {
          id: "a",
          type: "item",
          label: "A",
          properties: {},
          ports: [{ id: "out", label: "Output", direction: "out", side: "right" }],
        },
        b: {
          id: "b",
          type: "item",
          label: "B",
          properties: {},
          ports: [{ id: "in", label: "Input", direction: "in", side: "left" }],
        },
      },
      relationships: {
        ab: {
          id: "ab",
          type: "link",
          sourceId: "a",
          targetId: "b",
          sourcePortId: "out",
          targetPortId: "in",
          properties: {},
        },
      },
      views: {
        main: {
          id: "main",
          name: "Main",
          layout: { representation: "structree" },
          nodes: {
            a: { id: "a", entityId: "a", x: 0, y: 0, width: 180, height: 80 },
            b: { id: "b", entityId: "b", x: 300, y: 140, width: 180, height: 80 },
          },
          edges: {
            ab: {
              id: "ab",
              relationshipId: "ab",
              sourceOccurrenceId: "a",
              targetOccurrenceId: "b",
              routing: "polyline",
              routeMode: "manual",
              routingPoints: [
                { x: 230, y: 40 },
                { x: 250, y: 180 },
              ],
            },
          },
        },
      },
    },
  };
}
const child = (root: ReturnType<WorkingGraph["project"]>, id: string) =>
  root.children!.find((item) => item.id === id)!;
const edge = (root: ReturnType<WorkingGraph["project"]>, id: string) =>
  child(root, id) as unknown as { sourceId: string; targetId: string; routingPoints: unknown };

test("browser display starts in Subsystem and ignores saved view display preferences", () => {
  assert.equal(getPresentationMode(), "subsystem");
  assert.equal(getDisplayOptions("slots").mode, "subsystem");
  assert.equal(getDisplayOptions("slots"), getDisplayOptions("slots"));
  assert(Object.isFrozen(getDisplayOptions("slots")));
  const graph = new WorkingGraph("main").project(fixture(), profile);
  assert.equal(child(graph, "node:a").children?.length, 0);
  assert.equal(child(graph, "node:b").children?.length, 0);
  assert.equal(edge(graph, "edge:ab").sourceId, "node:a");
  assert.equal(edge(graph, "edge:ab").targetId, "node:b");
});

test("global display modes invalidate working projection without changing bindings, bends, or source guards", () => {
  const previous = getPresentationMode();
  try {
    setPresentationMode("structree-with-slots");
    const snapshot = fixture(),
      original = structuredClone(snapshot),
      graph = new WorkingGraph("main");
    const expanded = graph.project(snapshot, profile);
    assert.equal(child(expanded, "node:a").children?.length, 1);
    assert.equal(edge(expanded, "edge:ab").sourceId, portKey("a", "out"));

    setPresentationMode("structree");
    const collapsed = graph.project(snapshot, profile);
    assert.equal(child(collapsed, "node:a").children?.length, 0);
    assert.equal(child(collapsed, "node:b").children?.length, 0);
    assert.equal(edge(collapsed, "edge:ab").sourceId, "node:a");
    assert.equal(edge(collapsed, "edge:ab").targetId, "node:b");
    assert.deepEqual(
      edge(collapsed, "edge:ab").routingPoints,
      snapshot.document.views.main.edges.ab.routingPoints,
    );
    assert.equal(child(graph.project(snapshot, profile), "node:a"), child(collapsed, "node:a"));
    updateNamedPortGeometry(collapsed as unknown as GeometryElement);
    assert.equal(
      child(collapsed, "node:a").children?.length,
      0,
      "live geometry cannot recreate collapsed slots",
    );

    setPresentationMode("structree-with-slots");
    const restored = graph.project(snapshot, profile);
    assert.equal(child(restored, "node:a").children?.length, 1);
    assert.equal(edge(restored, "edge:ab").sourceId, portKey("a", "out"));
    assert.deepEqual(snapshot, original);
    assert.equal(
      (restored as unknown as { args: { checksum: string } }).args.checksum,
      "unchanged",
    );
  } finally {
    setPresentationMode(previous);
  }
});

test("temporary object overrides update every occurrence and view, remain model scoped, and clear on mode changes", () => {
  const previous = getPresentationMode();
  try {
    setPresentationMode("structree");
    const snapshot = fixture();
    snapshot.document.views.main.layout = { representation: "structree", slotDisplay: "expanded" };
    snapshot.document.views.main.nodeHints = {
      a: { slotDisplay: "collapsed", pinned: true, ports: { out: { side: "bottom" } } },
    };
    snapshot.document.views.main.nodes.copy = {
      ...snapshot.document.views.main.nodes.a,
      id: "copy",
      y: 300,
    };
    snapshot.document.views.other = {
      ...structuredClone(snapshot.document.views.main),
      id: "other",
    };
    const original = structuredClone(snapshot);
    const projection = new WorkingGraph("main"),
      graph = projection.project(snapshot, profile);
    assert.equal(child(graph, "node:a").children?.length, 0);
    assert.equal(
      child(graph, "node:b").children?.length,
      0,
      "saved expanded view preference is ignored",
    );
    assert.equal(edge(graph, "edge:ab").sourceId, "node:a");
    const baseline = getDisplayOptions(snapshot.document.id),
      peerOptions = getDisplayOptions("peer");
    setNodeSlotDisplay(snapshot.document.id, "a", "expanded");
    const display = getDisplayOptions(snapshot.document.id);
    assert.notEqual(display, baseline);
    assert.equal(getDisplayOptions(snapshot.document.id), display);
    assert(Object.isFrozen(display));
    assert(Object.isFrozen(display.slotOverrides));
    assert.equal(baseline.slotOverrides, undefined);
    assert.equal(getDisplayOptions("peer"), peerOptions);
    const expanded = projection.project(snapshot, profile);
    assert.equal(child(expanded, "node:a").children?.length, 1);
    assert.equal(child(expanded, "node:copy").children?.length, 1);
    assert.equal(
      child(expanded, "node:b"),
      child(graph, "node:b"),
      "unaffected object rendering remains cached",
    );
    assert.equal(edge(expanded, "edge:ab").sourceId, portKey("a", "out"));
    assert.equal(edge(expanded, "edge:ab").targetId, "node:b");
    assert.equal(
      child(new WorkingGraph("other").project(snapshot, profile), "node:a").children?.length,
      1,
    );
    const peer = { ...snapshot, document: { ...snapshot.document, id: "peer" } };
    assert.equal(
      child(new WorkingGraph("main").project(peer, profile), "node:a").children?.length,
      0,
    );
    setNodeSlotDisplay(snapshot.document.id, "a", "expanded");
    setPresentationMode("structree");
    assert.equal(
      getDisplayOptions(snapshot.document.id),
      display,
      "no-op choices preserve temporary overrides and cache identity",
    );
    setNodeSlotDisplay(snapshot.document.id, "a", "collapsed");
    assert.equal(
      getDisplayOptions(snapshot.document.id),
      baseline,
      "returning to the mode default removes the override",
    );
    setNodeSlotDisplay(snapshot.document.id, "a", "expanded");
    setPresentationMode("structree-with-slots");
    assert.equal(getDisplayOptions(snapshot.document.id).slotOverrides, undefined);
    assert.equal(child(projection.project(snapshot, profile), "node:b").children?.length, 1);
    setNodeSlotDisplay(snapshot.document.id, "b", "collapsed");
    assert.equal(child(projection.project(snapshot, profile), "node:b").children?.length, 0);
    setPresentationMode("structree");
    assert.equal(getDisplayOptions(snapshot.document.id).slotOverrides, undefined);
    assert.equal(child(projection.project(snapshot, profile), "node:a").children?.length, 0);
    assert.deepEqual(snapshot, original);
  } finally {
    setPresentationMode(previous);
  }
});

test("reconnection guidance retains hidden slot semantics instead of validating a different body relationship", async () => {
  const snapshot = fixture();
  snapshot.document.entities.c = { id: "c", type: "item", label: "C", properties: {} };
  snapshot.document.views.main.nodes.c = {
    id: "c",
    entityId: "c",
    x: 600,
    y: 0,
    width: 180,
    height: 80,
  };
  snapshot.document.relationships.ac = {
    id: "ac",
    type: "link",
    sourceId: "a",
    targetId: "c",
    properties: {},
  };
  const graph = Object.assign(new GGraph(), { id: "graph", type: "graph" });
  const nodes = ["a", "b", "c"].map((id) =>
    Object.assign(new WorkspaceNode(), {
      id: `node:${id}`,
      type: nodeType("item"),
      position: { x: 0, y: 0 },
      size: { width: 180, height: 80 },
      args: { entityId: id, occurrenceId: id, slotDisplay: "collapsed" },
    }),
  );
  for (const node of nodes) graph.add(node);
  const edge = Object.assign(new GEdge(), {
    id: "edge:ab",
    type: edgeType("link"),
    sourceId: "node:a",
    targetId: "node:b",
    args: { relationshipId: "ab", occurrenceId: "ab", sourcePortId: "out", targetPortId: "in" },
  });
  graph.add(edge);
  const connection = reconnection(profile, edge, "target")!;
  const result = await validateConnection(
    "slots",
    "main",
    connection,
    connectionEndpoint(nodes[2])!,
    { revision: snapshot.document.revision, checksum: snapshot.checksum },
    new AbortController().signal,
    snapshot,
    profile,
  );
  assert.equal(result.allowed, true, result.reason);
  assert.equal(snapshot.document.relationships.ab.sourcePortId, "out");
});

test("Subsystem graph omits slots despite legacy expansion preferences or stale toggle actions", () => {
  const previous = getPresentationMode();
  try {
    setPresentationMode("subsystem");
    for (const representation of [undefined, "presentation", "structree"] as const) {
      const snapshot = fixture();
      snapshot.document.views.main.layout = {
        slotDisplay: "expanded",
        ...(representation ? { representation } : {}),
      };
      snapshot.document.views.main.nodeHints = {
        a: { slotDisplay: "expanded" },
        b: { slotDisplay: "expanded" },
      };
      const display = getDisplayOptions(snapshot.document.id);
      setNodeSlotDisplay(snapshot.document.id, "a", "expanded");
      assert.equal(getDisplayOptions(snapshot.document.id), display);
      const before = structuredClone(snapshot);
      const graph = new WorkingGraph("main").project(snapshot, profile);
      for (const id of ["node:a", "node:b"]) {
        assert.equal(child(graph, id).children?.length, 0);
        assert.equal(
          (child(graph, id) as unknown as { args: { hasNamedSlots: boolean } }).args.hasNamedSlots,
          true,
        );
      }
      assert.equal(edge(graph, "edge:ab").sourceId, "node:a");
      assert.equal(edge(graph, "edge:ab").targetId, "node:b");
      updateNamedPortGeometry(graph as unknown as GeometryElement);
      assert.equal(child(graph, "node:a").children?.length, 0);
      assert.deepEqual(snapshot, before);
    }
  } finally {
    setPresentationMode(previous);
  }
});

function find(vnode: VNode, predicate: (node: VNode) => boolean): VNode | undefined {
  if (predicate(vnode)) return vnode;
  for (const child of vnode.children ?? [])
    if (typeof child === "object") {
      const match = find(child, predicate);
      if (match) return match;
    }
  return undefined;
}

test("slot toggle is accessible and changes its glyph without changing the node caption", () => {
  const graph = Object.assign(new GGraph(), { id: "graph", type: "graph", zoom: 1 });
  const node = Object.assign(new WorkspaceNode(), {
    id: "node:a",
    type: "node:item",
    size: { width: 180, height: 80 },
    args: {
      occurrenceId: "a",
      label: "A",
      shape: "rect",
      representation: "structree",
      hasNamedSlots: true,
      slotDisplay: "expanded",
    },
  });
  graph.add(node);
  const renderer = new WorkspaceNodeView(),
    context = { renderChildren: () => [] } as unknown as RenderingContext;
  const render = () => renderer.render(node, context);
  const expanded = find(render(), (item) => item.data?.attrs?.["data-slot-toggle"] === "a")!;
  assert.equal(expanded.data?.attrs?.role, "button");
  assert.equal(expanded.data?.attrs?.tabindex, 0);
  assert.equal(expanded.data?.attrs?.["aria-label"], "Collapse slots for A");
  assert.equal(expanded.data?.attrs?.["aria-expanded"], "true");
  const minus = find(expanded, (item) => item.sel === "path")!.data?.attrs?.d;
  node.args!.slotDisplay = "collapsed";
  const collapsed = find(render(), (item) => item.data?.attrs?.["data-slot-toggle"] === "a")!;
  assert.equal(collapsed.data?.attrs?.["aria-label"], "Expand slots for A");
  assert.equal(collapsed.data?.attrs?.["aria-expanded"], "false");
  assert.notEqual(find(collapsed, (item) => item.sel === "path")!.data?.attrs?.d, minus);
  assert.equal(node.args!.label, "A");
  Reflect.deleteProperty(node.args!, "slotDisplay");
  const inherited = find(render(), (item) => item.data?.attrs?.["data-slot-toggle"] === "a")!;
  assert.equal(inherited.data?.attrs?.["aria-expanded"], "false");
  assert.equal(
    find(inherited, (item) => item.sel === "path")!.data?.attrs?.d,
    find(collapsed, (item) => item.sel === "path")!.data?.attrs?.d,
  );
  node.args!.hasNamedSlots = false;
  assert.equal(
    find(render(), (item) => item.data?.attrs?.["data-slot-toggle"] !== undefined),
    undefined,
  );
});

test("default and explicit Presentation hide stale expanded tabs and controls without reserving slot space", () => {
  const graph = Object.assign(new GGraph(), { id: "graph", type: "graph", zoom: 1 });
  const node = Object.assign(new WorkspaceNode(), {
    id: "node:a",
    type: "node:item",
    size: { width: 180, height: 80 },
    args: {
      occurrenceId: "a",
      label: "A",
      shape: "rect",
      icon: "object",
      hasNamedSlots: true,
      slotDisplay: "expanded",
    },
  });
  const port = Object.assign(new WorkspacePort(), {
    id: "port:a",
    size: { width: 30, height: 18 },
    args: { namedTab: true, portId: "out", label: "Output", direction: "out", side: "right" },
  });
  graph.add(node);
  node.add(port);
  let childRenders = 0;
  const context = {
    renderChildren: () => {
      childRenders++;
      return [];
    },
  } as unknown as RenderingContext;
  for (const representation of [undefined, "presentation"] as const) {
    if (representation) node.args!.representation = representation;
    else delete node.args!.representation;
    const rendered = new WorkspaceNodeView().render(node, context);
    assert.equal(
      find(rendered, (item) => item.data?.attrs?.["data-slot-toggle"] !== undefined),
      undefined,
    );
    const glyph = find(rendered, (item) => item.data?.attrs?.["data-node-part"] === "glyph-object");
    assert(glyph, "the object identity glyph remains visible");
    assert.equal(glyph.data?.attrs?.transform, "translate(18 32.4) scale(0.9)");
    const args = node.args!;
    node.args = { ...args, hasNamedSlots: false };
    const withoutSlots = new WorkspaceNodeView().render(node, context);
    node.args = args;
    assert.deepEqual(
      rendered.children,
      withoutSlots.children,
      "stale slots reserve no glyph, caption, or body space",
    );
    assert.equal(rendered.data?.attrs?.["data-slot-display"], "collapsed");
    assert.equal(new WorkspacePortView().render(port), undefined);
    assert.equal(node.args!.hasNamedSlots, true);
    assert.equal(node.args!.slotDisplay, "expanded");
  }
  assert.equal(childRenders, 0);
});

test("view references show the separate dynamic marker only when resolved dynamic", () => {
  const graph = Object.assign(new GGraph(), { id: "graph", type: "graph", zoom: 1 });
  const node = Object.assign(new WorkspaceNode(), {
    id: "node:view",
    type: "node:view",
    size: { width: 180, height: 80 },
    args: {
      label: "Roadmap",
      shape: "rounded",
      special: "view",
      referencedViewName: "Roadmap",
      dynamicView: true,
    },
  });
  graph.add(node);
  const renderer = new WorkspaceNodeView(),
    context = { renderChildren: () => [] } as unknown as RenderingContext;
  const marker = find(
    renderer.render(node, context),
    (item) => item.data?.attrs?.["data-dynamic-view"] === "true",
  )!;
  assert.equal(marker.data?.attrs?.["aria-label"], "Dynamic view");
  assert.equal(find(marker, (item) => item.sel === "text")?.text, "*");
  assert.equal(node.args!.label, "Roadmap");
  node.args!.dynamicView = false;
  assert.equal(
    find(
      renderer.render(node, context),
      (item) => item.data?.attrs?.["data-dynamic-view"] === "true",
    ),
    undefined,
  );
});

test("slot controls remain inside rectangular, diamond, and elliptic bodies", () => {
  for (const [width, height] of [
    [180, 64],
    [36, 36],
    [80, 140],
  ])
    for (const shape of ["rect", "diamond", "ellipse", "junction"] as const) {
      const { x, y, size } = slotToggleBounds(width, height, shape);
      assert(x >= 0 && y >= 0 && x + size <= width && y + size <= height);
      for (const dx of [0, size])
        for (const dy of [0, size]) {
          const nx = Math.abs((x + dx - width / 2) / (width / 2));
          const ny = Math.abs((y + dy - height / 2) / (height / 2));
          if (shape === "diamond") assert(nx + ny <= 1);
          if (shape === "ellipse") assert(nx ** 2 + ny ** 2 <= 1);
          if (shape === "junction")
            assert(
              Math.hypot(x + dx - width / 2, y + dy - height / 2) <= Math.min(width, height) / 2,
            );
        }
    }
});
