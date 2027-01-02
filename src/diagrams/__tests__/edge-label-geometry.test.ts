import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import { GEdge, GGraph } from "@eclipse-glsp/client";
import { bendDragOperation } from "../client/canvas-gesture.js";
import { translateCanvasOperation } from "../client/canvas-operations.js";
import { edgePositionGeometry } from "../client/edge-layout-geometry.js";
import { WorkspaceEdgeRouter } from "../client/edge-router.js";
import { WorkspaceNode, WorkspaceNodeView } from "../client/profile-views.js";
import { routePath, routeSegments } from "../client/routing.js";
import { composeModelProfile } from "../composition.js";
import type { Bounds, Point } from "../contracts.js";
import { applyOperations, createDocument } from "../domain.js";
import { edgeLabelOccurrenceId } from "../edge-label-endpoints.js";
import {
  edgeLabelAttachmentPoint,
  edgeLabelBounds,
  resolveEdgeLabelGeometry,
} from "../edge-label-geometry.js";
import { presentEdgeCaption } from "../edge-labels.js";
import { projectDiagram } from "../glsp/diagram-projection.js";
import { edgeKey, nodeKey } from "../glsp/wire.js";
import { ProfileRegistry } from "../profiles.js";
import { projectView } from "../projections.js";
import { projectRelationObjects, relationObjectId } from "../relation-objects.js";
import { renderViewSvg } from "../svg-preview.js";

function fixture() {
  const registry = new ProfileRegistry();
  const profile = composeModelProfile(
    { profile: { id: "universal", version: "1.0.0" } },
    registry.list(),
  );
  const concept = profile.nodeTypes.find((type) => type.localTypeId === "concept")!.id;
  const annotation = profile.nodeTypes.find((type) => type.special === "annotation")!.id;
  const relates = profile.edgeTypes.find((type) => type.universalKind === "relates")!.id;
  const annotates = profile.edgeTypes.find((type) => type.universalKind === "annotates")!.id;
  const document = createDocument({ id: "label-joins", name: "Label joins" }, profile),
    view = document.views.main!;
  for (const [id, x, y] of [
    ["a", 0, 250],
    ["b", 600, 250],
    ["c", 600, 500],
    ["note-card", 250, 0],
  ] as const) {
    document.entities[id] = {
      id,
      type: id === "note-card" ? annotation : concept,
      label: id,
      properties: {},
    };
    view.nodes[id] = { id, entityId: id, x, y, width: 160, height: 80 };
  }
  document.relationships.base = {
    id: "base",
    type: relates,
    label: "Delivers request\nwith context",
    sourceId: "a",
    targetId: "b",
    properties: {},
  };
  document.relationships.note = {
    id: "note",
    type: annotates,
    sourceId: "note-card",
    targetId: relationObjectId("base"),
    properties: {},
  };
  Object.assign(
    document.entities,
    Object.fromEntries(
      projectRelationObjects({ ...document, profile }).entities.map((entity) => [
        entity.id,
        entity,
      ]),
    ),
  );
  const anchor = edgeLabelOccurrenceId("base");
  view.nodes[anchor] = {
    id: anchor,
    entityId: relationObjectId("base"),
    x: 4000,
    y: 4000,
    width: 12,
    height: 12,
  };
  view.nodeHints = { [anchor]: { edgeOccurrenceId: "base" } };
  view.edges.base = {
    id: "base",
    relationshipId: "base",
    sourceOccurrenceId: "a",
    targetOccurrenceId: "b",
    routing: "polyline",
  };
  view.edges.note = {
    id: "note",
    relationshipId: "note",
    sourceOccurrenceId: "note-card",
    targetOccurrenceId: anchor,
    routing: "polyline",
  };
  return { document, view, profile, anchor, relates };
}

function live(f: ReturnType<typeof fixture>) {
  const schema = projectDiagram(
    { document: f.document, checksum: "geometry" },
    projectView(f.document, f.profile, "main"),
    f.profile,
  );
  const graph = Object.assign(new GGraph(), {
    id: schema.id,
    type: "graph",
    zoom: 1,
    scroll: { x: 0, y: 0 },
  });
  for (const item of schema.children) {
    if (item.id.startsWith("node:")) {
      const value = item as typeof item & {
        position: Point;
        size: { width: number; height: number };
      };
      graph.add(
        Object.assign(new WorkspaceNode(), {
          id: item.id,
          type: item.type,
          args: item.args,
          position: { ...value.position },
          size: { ...value.size },
          strokeWidth: 0,
        }),
      );
    } else {
      const value = item as typeof item & {
        sourceId: string;
        targetId: string;
        routingPoints: Point[];
      };
      graph.add(
        Object.assign(new GEdge(), {
          id: value.id,
          type: value.type,
          args: { ...value.args },
          sourceId: value.sourceId,
          targetId: value.targetId,
          routingPoints: value.routingPoints.map((point) => ({ ...point })),
        }),
      );
    }
  }
  return {
    graph,
    router: new WorkspaceEdgeRouter(),
    edge: (id: string) => graph.index.getById(edgeKey(id)) as GEdge,
    node: (id: string) => graph.index.getById(nodeKey(id)) as WorkspaceNode,
  };
}

function onBorder(point: Point, box: Bounds): void {
  const dx = Math.abs((point.x - box.x - box.width / 2) / (box.width / 2));
  const dy = Math.abs((point.y - box.y - box.height / 2) / (box.height / 2));
  assert(
    Math.abs(Math.max(dx, dy) - 1) < 0.0001,
    `${JSON.stringify(point)} must meet ${JSON.stringify(box)}`,
  );
}

test("live connections and SVG meet multiline edge captions without drawing a relation card", () => {
  const f = fixture(),
    original = structuredClone(f.document),
    { graph, router, edge, node } = live(f);
  router.updateLabelAnchors(graph);
  const pure = resolveEdgeLabelGeometry(f.document, f.profile, f.view);
  assert.deepEqual(node(f.anchor).bounds, pure.anchors.get("base"));
  const route = router.route(edge("note")).map(({ x, y }) => ({ x, y }));
  assert.deepEqual(route, pure.routes.get("note"));
  onBorder(route.at(-1)!, pure.anchors.get("base")!);
  const svg = renderViewSvg(
    { document: f.document, checksum: "svg" },
    f.profile,
    projectView(f.document, f.profile, "main"),
  ).svg;
  assert(svg.includes(`d="${routePath(routeSegments(route, "polyline"))}"`));
  const anchorNode = node(f.anchor);
  const vnode = new WorkspaceNodeView().render(anchorNode, {} as never);
  assert.equal(vnode.data?.class?.["edge-label-node"], true);
  assert(!JSON.stringify(vnode).includes("node-shell"));
  assert.equal(edge("base").args?.edgeLabelEndpoint, nodeKey(f.anchor));
  assert.deepEqual(f.document, original);
});

for (const side of ["source", "target"] as const) {
  test(`a perpendicular connection meets the painted 45° caption at its ${side} endpoint`, () => {
    const f = fixture();
    const { base, note } = f.view.edges;
    const a = f.view.nodes.a;
    const b = f.view.nodes.b;
    assert(base && note && a && b);
    b.y = a.y + b.x - a.x;
    base.labelAppearance = { alignment: "tangent", background: "box" };
    base.labelPlacement = { segment: 0, ratio: 0.5, offset: 0 };
    // The two-line legacy caption has its painted pivot 11 units above the chord.
    note.routingPoints = [{ x: 580, y: 379 }];
    if (side === "source") {
      [note.sourceOccurrenceId, note.targetOccurrenceId] = [
        note.targetOccurrenceId,
        note.sourceOccurrenceId,
      ];
      const relation = f.document.relationships.note;
      assert(relation);
      [relation.sourceId, relation.targetId] = [relation.targetId, relation.sourceId];
      relation.type = f.relates;
    }
    const { graph, router, edge, node } = live(f);
    graph.zoom = 4;
    router.updateLabelAnchors(graph);
    const caption = edgePositionGeometry(edge("base"), router.route(edge("base"))).caption;
    assert(caption?.box && caption.angle === 45);
    const { box } = caption;
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;
    assert.deepEqual({ x: cx, y: cy }, { x: 380, y: 579 });
    const pure = resolveEdgeLabelGeometry(f.document, f.profile, f.view);
    const route = pure.routes.get("note");
    const tip = side === "source" ? route?.[0] : route?.at(-1);
    assert(tip && route);
    const dx = tip.x - cx;
    const dy = tip.y - cy;
    // Independently undo 45° rotation: the ray has no long-axis component.
    assert(Math.abs((dx + dy) / Math.SQRT2) < 0.0001);
    assert(
      Math.abs((dy - dx) / Math.SQRT2 + box.height / 2 + 0.5) < 0.0001,
      `tip ${JSON.stringify(tip)} must meet the middle of the painted side facing the bend`,
    );
    assert.deepEqual(
      router.route(edge("note")).map(({ x, y }) => ({ x, y })),
      route,
    );
    assert.deepEqual(router.draftLabelAnchor(node(f.anchor), note.routingPoints[0], graph), tip);
    assert.deepEqual(pure.anchors.get("base"), caption.bounds);
    const svg = renderViewSvg(
      { document: f.document, checksum: "rotated-caption" },
      f.profile,
      projectView(f.document, f.profile, "main"),
    ).svg;
    assert(svg.includes(`d="${routePath(routeSegments(route, "polyline"))}"`));
  });
}

test("a translated caption drag moves its rotated outline and pivot together", () => {
  const f = fixture();
  const { base, note } = f.view.edges;
  const { a, b } = f.view.nodes;
  assert(base && note && a && b);
  b.y = a.y + b.x - a.x;
  base.labelAppearance = { alignment: "tangent", background: "box" };
  base.labelPlacement = { segment: 0, ratio: 0.5, offset: 0 };
  note.routingPoints = [{ x: 580, y: 379 }];
  const { graph, router, edge } = live(f);
  const original = nodesSnapshot(graph);
  const moved = { x: 60, y: 60 };
  const routes = router.routesWithMovedLabel([edge("note")], edge("base"), moved);
  const caption = edgePositionGeometry(edge("base"), router.route(edge("base"))).caption;
  const tip = routes.get(edge("note"))?.at(-1);
  assert(caption?.box && tip);
  const dx = tip.x - caption.center.x - moved.x;
  const dy = tip.y - caption.center.y - moved.y;
  const local = { x: (dx + dy) / Math.SQRT2, y: (dy - dx) / Math.SQRT2 };
  assert(Math.abs(local.y + caption.box.height / 2 + 0.5) < 0.0001);
  assert(Math.abs(local.x) < caption.box.width / 2);
  assert.equal(nodesSnapshot(graph), original);
});

test("Smooth bend preview and guarded commit retain the curve placement and caption attachment", () => {
  const f = fixture();
  const { base } = f.view.edges;
  assert(base);
  base.routing = "smooth";
  base.routingPoints = [{ x: 365, y: 195 }];
  base.labelPlacement = { segment: 0, ratio: 0.55, offset: -22, basis: "curve" };
  base.labelAppearance = { alignment: "tangent", background: "box" };
  const { graph, router, edge, node } = live(f);
  router.updateLabelAnchors(graph);
  const oldTip = router.route(edge("note")).at(-1);
  const oldCaption = edgePositionGeometry(edge("base"), router.route(edge("base"))).caption;
  const points = [{ x: 295, y: 530 }];
  const route = router.routeWithBends(edge("base"), points, { manual: true });
  const geometry = edgePositionGeometry(edge("base"), route, "bend");
  const { caption } = geometry;
  assert(caption && oldCaption && oldCaption.angle !== caption.angle);
  const preview = router.routesWithMovedLabel(
    [edge("note")],
    edge("base"),
    geometry.labelAttachment,
  );
  const tip = preview.get(edge("note"))?.at(-1);
  assert(tip);
  assert.notDeepEqual(tip, oldTip);
  const checksum = "guarded-bend";
  const operation = bendDragOperation(edge("base"), points, {
    revision: f.document.revision,
    checksum,
  });
  assert.equal(operation.args?.expectedRevision, f.document.revision);
  assert.equal(operation.args?.expectedChecksum, checksum);
  const operations = translateCanvasOperation(
    operation,
    { document: f.document, checksum },
    f.profile,
    "main",
  );
  const committed = applyOperations(f.document, f.profile, operations);
  const view = committed.views.main;
  assert(view);
  assert.deepEqual(view.edges.base?.labelPlacement, base.labelPlacement);
  assert.equal(view.edges.base?.routeMode, "manual");
  const resolved = resolveEdgeLabelGeometry(committed, f.profile, view);
  assert.deepEqual(resolved.routes.get("note")?.at(-1), { x: tip.x, y: tip.y });

  const moving = new Set([nodeKey("b")]);
  const delta = { x: 85, y: 105 };
  const nodePreview = router.routesWithMovedNodes([edge("base"), edge("note")], moving, delta);
  const b = node("b");
  b.position = { x: b.position.x + delta.x, y: b.position.y + delta.y };
  router.updateLabelAnchors(graph);
  assert.deepEqual(router.route(edge("note")), nodePreview.get(edge("note")));
});

test("an unboxed tangent caption clips to its text extent and has a finite center fallback", () => {
  const caption = presentEdgeCaption(
    { x: 40, y: 40, lines: ["A wide caption"] },
    { alignment: "tangent" },
    { x: 1, y: 1 },
  );
  assert.equal(caption.box, undefined);
  const { center } = caption;
  const tip = edgeLabelAttachmentPoint(caption, { x: center.x + 100, y: center.y - 100 });
  assert(Math.abs(Math.hypot(tip.x - center.x, tip.y - center.y) - 10) < 0.0001);
  assert.deepEqual(edgeLabelAttachmentPoint(caption, center), center);
  assert.deepEqual(edgeLabelAttachmentPoint(caption, { x: Infinity, y: 0 }), center);
});

test("node, caption and bend previews follow transitive label dependencies without changing the live graph", () => {
  const f = fixture();
  f.document.relationships.nested = {
    id: "nested",
    type: f.relates,
    sourceId: "c",
    targetId: relationObjectId("note"),
    properties: {},
  };
  Object.assign(
    f.document.entities,
    Object.fromEntries(
      projectRelationObjects({ ...f.document, profile: f.profile }).entities.map((entity) => [
        entity.id,
        entity,
      ]),
    ),
  );
  const nested = edgeLabelOccurrenceId("note");
  f.view.nodes[nested] = {
    id: nested,
    entityId: relationObjectId("note"),
    x: 100,
    y: 100,
    width: 12,
    height: 12,
  };
  f.view.nodeHints![nested] = { edgeOccurrenceId: "note" };
  f.view.edges.nested = {
    id: "nested",
    relationshipId: "nested",
    sourceOccurrenceId: "c",
    targetOccurrenceId: nested,
    routing: "polyline",
  };
  const { graph, router, edge, node } = live(f),
    edges = ["base", "note", "nested"].map(edge);
  router.updateLabelAnchors(graph);
  const original = nodesSnapshot(graph);
  const moving = new Set([nodeKey("b")]),
    delta = { x: 80, y: 140 };
  assert.deepEqual(
    router.affectedByNodes(edges, moving).map((edge) => edge.id),
    edges.map((edge) => edge.id),
  );
  const preview = router.routesWithMovedNodes(edges, moving, delta);
  assert.deepEqual(nodesSnapshot(graph), original);
  node("b").position = { x: node("b").position.x + delta.x, y: node("b").position.y + delta.y };
  router.updateLabelAnchors(graph);
  for (const item of edges) assert.deepEqual(router.route(item), preview.get(item));
  const before = router.route(edge("nested"));
  const labelPreview = router.routesWithMovedLabel(edges, edge("base"), { x: 0, y: 60 });
  assert.notDeepEqual(labelPreview.get(edge("nested")), before);
  assert.deepEqual(
    router.route(edge("nested")),
    before,
    "Label preview must not leak into the live model.",
  );
  edge("base").args = { ...edge("base").args, labelSegment: 0, labelRatio: 0.25, labelOffset: 40 };
  router.updateLabelAnchors(graph);
  onBorder(router.route(edge("note")).at(-1)!, node(f.anchor).bounds);
  edge("base").routingPoints = [{ x: 300, y: 600 }];
  router.updateLabelAnchors(graph);
  onBorder(router.route(edge("note")).at(-1)!, node(f.anchor).bounds);
});

function nodesSnapshot(graph: GGraph): string {
  return JSON.stringify(
    graph.children.map((item) => ({
      id: item.id,
      bounds: (item as WorkspaceNode).bounds,
      args: (item as WorkspaceNode).args,
    })),
  );
}

test("each repeated edge occurrence owns its join and a standalone relation card keeps its saved bounds", () => {
  const f = fixture();
  f.view.edges.again = { ...f.view.edges.base!, id: "again", routingPoints: [{ x: 350, y: 600 }] };
  f.view.nodeHints![f.anchor] = { edgeOccurrenceId: "again" };
  f.view.nodes.card = {
    id: "card",
    entityId: relationObjectId("base"),
    x: 900,
    y: 80,
    width: 180,
    height: 90,
  };
  const result = resolveEdgeLabelGeometry(f.document, f.profile, f.view);
  assert.deepEqual(result.nodes[f.anchor], {
    ...f.view.nodes[f.anchor]!,
    ...result.anchors.get("again")!,
  });
  assert.notDeepEqual(result.anchors.get("again"), result.anchors.get("base"));
  assert.deepEqual(result.nodes.card, f.view.nodes.card);
  const { node } = live(f);
  assert.notEqual(node("card").args?.edgeLabelAnchor, true);
});

test("empty captions use the midpoint and join geometry responds to viewport zoom", () => {
  const points = [
    { x: 0, y: 20 },
    { x: 100, y: 20 },
  ];
  assert.deepEqual(edgeLabelBounds("", points, "polyline"), {
    x: 44,
    y: 14,
    width: 12,
    height: 12,
  });
  assert.deepEqual(
    edgeLabelBounds("", points, "polyline", { segment: 0, ratio: 0.25, offset: 10 }),
    { x: 19, y: 24, width: 12, height: 12 },
  );
  const f = fixture(),
    { graph, router, edge } = live(f);
  const before = edgePositionGeometry(edge("base"), router.route(edge("base")));
  graph.zoom = 2;
  const after = edgePositionGeometry(edge("base"), router.route(edge("base")));
  assert.equal(before.path, after.path);
  assert.equal(before.labelJoin.r, after.labelJoin.r * 2);
  f.view.layout = { caption: "hidden" };
  const hidden = live(f),
    pure = resolveEdgeLabelGeometry(f.document, f.profile, f.view);
  const midpoint = { x: pure.anchors.get("base")!.x + 6, y: pure.anchors.get("base")!.y + 6 };
  assert.deepEqual(
    pure.routes.get("note")!.at(-1),
    midpoint,
    "No gap may remain before an unlabeled relationship.",
  );
  const tip = hidden.router.route(hidden.edge("note")).at(-1)!;
  assert.deepEqual({ x: tip.x, y: tip.y }, midpoint);
});

test("cyclic relation labels have finite deterministic geometry without frame-to-frame drift", () => {
  const f = fixture();
  f.document.relationships.base!.targetId = relationObjectId("note");
  Object.assign(
    f.document.entities,
    Object.fromEntries(
      projectRelationObjects({ ...f.document, profile: f.profile }).entities.map((entity) => [
        entity.id,
        entity,
      ]),
    ),
  );
  const other = edgeLabelOccurrenceId("note");
  f.view.nodes[other] = {
    id: other,
    entityId: relationObjectId("note"),
    x: 450,
    y: 200,
    width: 12,
    height: 12,
  };
  f.view.nodeHints![other] = { edgeOccurrenceId: "note" };
  f.view.edges.base!.targetOccurrenceId = other;
  const first = resolveEdgeLabelGeometry(f.document, f.profile, f.view);
  assert.deepEqual(resolveEdgeLabelGeometry(f.document, f.profile, f.view), first);
  assert(
    [...first.routes.values()]
      .flat()
      .every((point) => Number.isFinite(point.x) && Number.isFinite(point.y)),
  );
  const { graph, router, edge } = live(f);
  router.updateLabelAnchors(graph);
  for (const id of ["base", "note"])
    assert.deepEqual(
      router.route(edge(id)).map(({ x, y }) => ({ x, y })),
      first.routes.get(id),
    );
  const stable = nodesSnapshot(graph);
  for (let index = 0; index < 8; index++) router.updateLabelAnchors(graph);
  assert.equal(nodesSnapshot(graph), stable);
});
test("SVG boxes one occurrence in its rendered edge color and includes the rotated envelope", () => {
  const f = fixture();
  f.document.relationships.base!.properties.sourceMultiplicity = "1";
  const base = f.view.edges.base!;
  base.labelPlacement = { segment: 0, ratio: 0.5, offset: 900 };
  base.labelAppearance = { alignment: "tangent", background: "box" };
  f.view.edges.copy = {
    ...base,
    id: "copy",
    labelAppearance: undefined,
    labelPlacement: undefined,
  };
  f.view.nodes.b!.y += 120;
  const svg = renderViewSvg(
    { document: f.document, checksum: "styled" },
    f.profile,
    projectView(f.document, f.profile, "main"),
  ).svg;
  const rectangles = [...svg.matchAll(/<rect[^>]*data-edge-caption-box[^>]*>/g)];
  assert.equal(rectangles.length, 1);
  const box = rectangles[0]?.[0] ?? "";
  assert(box.includes('fill="#fff"'));
  const color = /stroke="([^"]+)"/.exec(box)?.[1];
  assert(color && svg.includes(`fill="none" stroke="${color}" stroke-width="1.75"`));
  assert.match(svg, /<g transform="rotate\([^"]+\)"><rect[^>]*data-edge-caption-box/);
  assert.match(svg, /<text[^>]*data-edge-annotation="sourceMultiplicity"[^>]*>1<\/text>/);
  const bounds = resolveEdgeLabelGeometry(f.document, f.profile, f.view).anchors.get("base");
  const viewBox = /viewBox="([^"]+)"/.exec(svg)?.[1]?.split(" ").map(Number);
  assert(bounds && viewBox);
  const [x, y, w, h] = viewBox;
  assert(x <= bounds.x && y <= bounds.y);
  assert(x + w >= bounds.x + bounds.width && y + h >= bounds.y + bounds.height);
});
