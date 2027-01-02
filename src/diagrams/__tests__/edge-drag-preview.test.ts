import assert from "node:assert/strict";
import test from "node:test";
import { GEdge, GGraph, GNode } from "@eclipse-glsp/client";
import { beginBendDrag, moveBendFrame } from "../client/bend-gesture.js";
import { EdgeDragPreview } from "../client/edge-drag-preview.js";
import { edgePositionGeometry } from "../client/edge-layout-geometry.js";
import { WorkspaceEdgeRouter } from "../client/edge-router.js";

const grid = { enabled: true, visible: true, size: 10 };

class FakeSvg {
  readonly children: FakeSvg[] = [];
  readonly attributes = new Map<string, string>();
  parentNode?: FakeSvg;

  constructor(readonly tag: string) {}

  get lastElementChild(): FakeSvg | undefined {
    return this.children.at(-1);
  }

  setAttribute(key: string, value: string): void {
    this.attributes.set(key, value);
  }

  toggleAttribute(key: string, enabled: boolean): void {
    if (enabled) this.attributes.set(key, "");
    else this.attributes.delete(key);
  }

  append(child: FakeSvg): void {
    child.remove();
    this.children.push(child);
    child.parentNode = this;
  }

  remove(): void {
    if (!this.parentNode) return;
    const siblings = this.parentNode.children;
    siblings.splice(siblings.indexOf(this), 1);
    this.parentNode = undefined;
  }
}

function withFakeSvg(run: () => void): void {
  const original = Object.getOwnPropertyDescriptor(globalThis, "document");
  Object.defineProperty(globalThis, "document", {
    configurable: true,
    value: { createElementNS: (_namespace: string, tag: string) => new FakeSvg(tag) },
  });
  try {
    run();
  } finally {
    if (original) Object.defineProperty(globalThis, "document", original);
    else Reflect.deleteProperty(globalThis, "document");
  }
}

function fixture() {
  const graph = Object.assign(new GGraph(), { id: "graph", zoom: 2 });
  const node = (id: string, x: number) =>
    Object.assign(new GNode(), {
      id,
      position: { x, y: 0 },
      size: { width: 80, height: 80 },
      args: { shape: "rect" },
    });
  const source = node("source", 0),
    target = node("target", 400);
  const edge = Object.assign(new GEdge(), {
    id: "edge",
    sourceId: source.id,
    targetId: target.id,
    selected: false,
    args: { routing: "smooth", relationshipLabel: "Flow" },
    routingPoints: [
      { x: 140, y: 40 },
      { x: 260, y: 40 },
    ],
  });
  for (const element of [source, target, edge]) graph.add(element);
  return { graph, edge, router: new WorkspaceEdgeRouter() };
}

function previewRoot(preview: EdgeDragPreview): FakeSvg {
  assert(preview.element instanceof FakeSvg);
  return preview.element;
}

function bendLayer(preview: EdgeDragPreview): FakeSvg {
  const layer = previewRoot(preview).children.find(
    (element) => element.attributes.get("class") === "gesture-edge-handles",
  );
  assert(layer, "bend preview renders a layer of waypoint handles");
  return layer;
}

function center(node: FakeSvg): [number, number] {
  return [Number(node.attributes.get("cx")), Number(node.attributes.get("cy"))];
}

function centers(layer: FakeSvg): number[][] {
  return layer.children
    .filter((node) => node.tag === "circle")
    .map(center)
    .sort(([ax, ay], [bx, by]) => ax - bx || ay - by);
}

function highlightedCenters(layer: FakeSvg): number[][] {
  return layer.children
    .filter((node) => node.attributes.has("data-gesture-bend-active"))
    .map(center);
}

test("new bend on an unselected edge shows the live snapped point, other bends and ends", () => {
  withFakeSvg(() => {
    const { graph, edge, router } = fixture();
    const bend = beginBendDrag(edge, router, { x: 200, y: 40 });
    assert(bend && !bend.existing);
    const moved = moveBendFrame(bend, { x: 17, y: 35 }, grid);
    const route = router.routeWithBends(edge, moved.points, { manual: true });
    const normal = edgePositionGeometry(edge, route);
    const preview = new EdgeDragPreview(edge, "bend");
    preview.update(edgePositionGeometry(edge, route, "bend"), moved.movingIndex);

    const layer = bendLayer(preview);
    assert.deepEqual(centers(layer), [
      [140, 40],
      [220, 80],
      [260, 40],
    ]);
    assert.deepEqual(
      layer.children.map((node) => node.tag),
      ["rect", "rect", "circle", "circle", "circle"],
    );
    assert.deepEqual(highlightedCenters(layer), [[220, 80]]);
    assert.equal(layer.children[0]?.attributes.get("width"), String(9.5 / 2));
    assert.equal(layer.children[3]?.attributes.get("r"), String(5 / 2));
    assert.equal(layer.attributes.get("aria-hidden"), "true");
    assert.equal(layer.attributes.get("pointer-events"), "none");
    for (const node of layer.children)
      for (const key of [
        "data-bend-index",
        "data-endpoint",
        "aria-label",
        "aria-selected",
        "tabindex",
      ])
        assert(!node.attributes.has(key));
    assert.equal(edge.selected, false);
    assert.deepEqual(normal.handles, []);
    assert.deepEqual(edgePositionGeometry(edge, route).handles, []);
    assert.equal(previewRoot(preview).children[0]?.attributes.get("d"), normal.path);
    assert.match(normal.path, / Q /);

    graph.zoom = 4;
    preview.update(edgePositionGeometry(edge, route, "bend"), moved.movingIndex);
    assert.equal(bendLayer(preview), layer);
    assert.equal(layer.children[0]?.attributes.get("width"), String(9.5 / 4));
    assert.equal(layer.children[3]?.attributes.get("r"), String(5 / 4));
  });
});

test("existing bend updates in place and drops extra handles when the route shrinks", () => {
  withFakeSvg(() => {
    const { edge, router } = fixture();
    edge.selected = true;
    const bend = beginBendDrag(edge, router, { x: 140, y: 40 }, 0);
    assert(bend?.existing);
    const preview = new EdgeDragPreview(edge, "bend");
    const update = (dx: number, dy: number) => {
      const moved = moveBendFrame(bend, { x: dx, y: dy }, grid);
      const route = router.routeWithBends(edge, moved.points, { manual: true });
      preview.update(edgePositionGeometry(edge, route, "bend"), moved.movingIndex);
    };
    update(17, 35);
    const layer = bendLayer(preview);
    assert.deepEqual(centers(layer), [
      [160, 80],
      [260, 40],
    ]);
    const existing = [...layer.children];
    assert.deepEqual(highlightedCenters(layer), [[160, 80]]);

    update(33, 54);
    assert.deepEqual(centers(layer), [
      [170, 90],
      [260, 40],
    ]);
    for (const [index, node] of layer.children.entries()) assert.equal(node, existing[index]);
    assert.deepEqual(highlightedCenters(layer), [[170, 90]]);

    update(120, 0);
    assert.deepEqual(centers(layer), [
      [260, 40],
      [260, 40],
    ]);
    assert.deepEqual(highlightedCenters(layer), [[260, 40]]);
    assert.equal(layer.children.at(-1), existing.at(-1));
    assert(layer.children.at(-1)?.attributes.has("data-gesture-bend-active"));

    const shorter = router.routeWithBends(edge, [{ x: 170, y: 90 }], { manual: true });
    preview.update(edgePositionGeometry(edge, shorter, "bend"));
    assert.equal(layer.children.length, 3);
    assert.deepEqual(centers(layer), [[170, 90]]);
    assert.equal(layer.children[2], existing.at(-1));
    assert.deepEqual(highlightedCenters(layer), []);
    assert.deepEqual(edge.routingPoints, [
      { x: 140, y: 40 },
      { x: 260, y: 40 },
    ]);
  });
});

test("orthogonal bend highlight follows inserted elbows and clears when the bend disappears", () => {
  withFakeSvg(() => {
    const { edge, router } = fixture();
    edge.args.routing = "orthogonal-rounded";
    const bend = beginBendDrag(edge, router, { x: 140, y: 40 }, 0);
    assert(bend?.orthogonalRoute);
    const preview = new EdgeDragPreview(edge, "bend");
    const update = (dx: number, dy: number) => {
      const moved = moveBendFrame(bend, { x: dx, y: dy }, grid);
      const route = router.routeWithBends(edge, moved.points, { manual: true });
      preview.update(edgePositionGeometry(edge, route, "bend"), moved.movingIndex);
    };

    update(17, 35);
    const layer = bendLayer(preview);
    assert.deepEqual(centers(layer), [
      [160, 40],
      [160, 80],
      [260, 80],
    ]);
    assert.deepEqual(highlightedCenters(layer), [[160, 80]]);

    update(17, 0);
    assert.deepEqual(centers(layer), [
      [160, 40],
      [260, 40],
    ]);
    assert.deepEqual(highlightedCenters(layer), [[160, 40]]);

    update(-100, 0);
    assert.deepEqual(centers(layer), [[260, 40]]);
    assert.deepEqual(highlightedCenters(layer), []);
  });
});

test("an orthogonal segment drag does not highlight any of its bends", () => {
  withFakeSvg(() => {
    const { edge, router } = fixture();
    edge.args.routing = "orthogonal-rounded";
    const bend = beginBendDrag(edge, router, { x: 200, y: 40 });
    assert(bend?.segment);
    const moved = moveBendFrame(bend, { x: 0, y: 35 }, grid);
    const route = router.routeWithBends(edge, moved.points, { manual: true });
    const preview = new EdgeDragPreview(edge, "bend");
    preview.update(edgePositionGeometry(edge, route, "bend"), moved.movingIndex);
    const layer = bendLayer(preview);
    assert(centers(layer).some(([, y]) => y === 80));
    assert.deepEqual(highlightedCenters(layer), []);
  });
});

test("default dependent-edge preview stays handle-free even on a selected edge", () => {
  withFakeSvg(() => {
    const { edge, router } = fixture();
    edge.selected = true;
    const geometry = edgePositionGeometry(edge, router.route(edge));
    assert.equal(geometry.handles.length, 4);
    const preview = new EdgeDragPreview(edge);
    preview.update(geometry);
    assert.deepEqual(
      previewRoot(preview).children.map((node) => node.tag),
      ["path", "g", "text"],
    );
  });
});
test("the reused drag preview moves and rotates the white caption box with its text", () => {
  withFakeSvg(() => {
    const { edge } = fixture();
    edge.args = {
      ...edge.args,
      color: "#6178ac",
      labelAlignment: "tangent",
      labelBackground: "box",
    };
    const preview = new EdgeDragPreview(edge);
    const start = { x: 0, y: 0 },
      end = { x: 100, y: 100 };
    preview.update(edgePositionGeometry(edge, [start, end]));
    const group = previewRoot(preview).children.find((item) =>
      item.attributes.has("data-edge-label"),
    );
    const box = group?.children.find((item) => item.tag === "rect");
    assert.equal(box?.attributes.get("fill"), "#fff");
    assert.equal(box?.attributes.get("stroke"), "#6178ac");
    assert.match(group?.attributes.get("transform") ?? "", /^rotate\(45 /);
    const oldX = box?.attributes.get("x");
    preview.update(edgePositionGeometry(edge, [start, { x: 100, y: -50 }]));
    assert.match(group?.attributes.get("transform") ?? "", /^rotate\(-26/);
    assert.notEqual(box?.attributes.get("x"), oldX);
  });
});
