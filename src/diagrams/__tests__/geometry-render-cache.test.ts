import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import {
  GEdge,
  GGraph,
  GNode,
  type GRoutableElement,
  type Point,
  type RenderingContext,
  svg,
} from "@eclipse-glsp/client";
import type { VNode } from "snabbdom";
import { edgePositionGeometry } from "../client/edge-layout-geometry.js";
import { WorkspaceEdgeRouter } from "../client/edge-router.js";
import { PositionGeometryPainter } from "../client/geometry-painter.js";
import {
  WorkspaceEdgeView,
  WorkspaceNode,
  WorkspaceNodeView,
  WorkspacePort,
  WorkspacePortView,
} from "../client/profile-views.js";

class CountingRouter extends WorkspaceEdgeRouter {
  computations = new Map<string, number>();
  override routeWithBends(edge: GRoutableElement, bends: readonly Point[]) {
    this.computations.set(edge.id, (this.computations.get(edge.id) ?? 0) + 1);
    return super.routeWithBends(edge, bends);
  }
}

function fixture() {
  const graph = Object.assign(new GGraph(), {
    id: "graph",
    type: "graph",
    zoom: 1,
    scroll: { x: 0, y: 0 },
  });
  const node = (id: string, x: number, y: number) =>
    Object.assign(new WorkspaceNode(), {
      id,
      type: "node:box",
      position: { x, y },
      size: { width: 120, height: 80 },
      args: { shape: "rect", label: id },
    });
  const a = node("a", 0, 0),
    b = node("b", 400, 100),
    c = node("c", 0, 300),
    d = node("d", 400, 400);
  const edge = (id: string, source: GNode, target: GNode) =>
    Object.assign(new GEdge(), {
      id,
      type: "edge:flow",
      sourceId: source.id,
      targetId: target.id,
      args: {
        routing: "orthogonal-rounded",
        routeMode: "auto",
        relationshipLabel: "First\nsecond",
        sourceMultiplicity: "1",
        targetMultiplicity: "*",
      },
      routingPoints: [
        { x: 250, y: source.position.y + 40 },
        { x: 250, y: target.position.y + 40 },
      ],
    });
  const ab = edge("ab", a, b),
    cd = edge("cd", c, d);
  for (const element of [a, b, c, d, ab, cd]) graph.add(element);
  return { graph, a, b, c, d, ab, cd, router: new CountingRouter() };
}

test("route caching preserves independent results and invalidates in-place bends, sizes, ancestors and reconnects", () => {
  const { graph, a, b, c, ab, router } = fixture();
  const first = router.route(ab),
    again = router.route(ab);
  assert.deepEqual(again, first);
  assert.notEqual(again, first);
  assert.equal(router.computations.get("ab"), 1);
  Object.assign(again[0], { x: -999 });
  again.reverse();
  assert.deepEqual(router.route(ab), first);
  graph.zoom = 0.2;
  graph.scroll.x = 300;
  assert.deepEqual(router.route(ab), first);
  assert.equal(router.computations.get("ab"), 1);
  ab.routingPoints[0].y += 7;
  assert.notDeepEqual(router.route(ab), first);
  assert.equal(router.computations.get("ab"), 2);
  a.size.width += 30;
  assert.equal(router.route(ab)[0].x, 150);
  a.args!.shape = "diamond";
  assert(router.route(ab)[0].x < 150);
  ab.targetId = c.id;
  router.route(ab);
  assert.equal(router.computations.get("ab"), 5);
  ab.targetId = b.id;
  const parent = Object.assign(new GNode(), {
    id: "parent",
    type: "node",
    position: { x: 50, y: 30 },
    size: { width: 800, height: 600 },
  });
  graph.remove(a);
  graph.add(parent);
  parent.add(a);
  const nested = router.route(ab);
  parent.position.x += 40;
  assert.notDeepEqual(router.route(ab), nested);
  assert.equal(router.computations.get("ab"), 7);
});

test("shared edge geometry reuses identical world geometry but refreshes labels and selected controls", () => {
  const { graph, ab, router } = fixture();
  const points = router.route(ab),
    first = edgePositionGeometry(ab, points);
  assert.equal(
    edgePositionGeometry(
      ab,
      points.map((point) => ({ ...point })),
    ),
    first,
  );
  graph.zoom = 4;
  assert.equal(edgePositionGeometry(ab, points), first);
  ab.selected = true;
  const selected = edgePositionGeometry(ab, points);
  assert.notEqual(selected, first);
  assert.equal(selected.path, first.path);
  assert.equal(selected.handles.find((handle) => handle.key === "source")?.attrs.width, 9.5 / 4);
  graph.zoom = 2;
  const zoomed = edgePositionGeometry(ab, points);
  assert.equal(zoomed.handles.find((handle) => handle.key === "source")?.attrs.width, 9.5 / 2);
  Object.assign(points[1], { x: points[1].x + 25 });
  const moved = edgePositionGeometry(ab, points);
  assert.notEqual(moved.path, zoomed.path);
  ab.args!.relationshipLabel = "Changed";
  assert.deepEqual(edgePositionGeometry(ab, points).labels.caption?.lines, ["Changed"]);
  Object.assign(ab.args!, { labelSegment: 0, labelRatio: 0.1, labelOffset: 20 });
  assert.notDeepEqual(edgePositionGeometry(ab, points).labels.caption, moved.labels.caption);
});

test("default port self-loop routes invalidate when their owning node resizes", () => {
  const { graph, a, router } = fixture();
  const source = Object.assign(new WorkspacePort(), {
    id: "source-port",
    position: { x: 110, y: 15 },
    size: { width: 14, height: 14 },
    args: { side: "right" },
  });
  const target = Object.assign(new WorkspacePort(), {
    id: "target-port",
    position: { x: 110, y: 40 },
    size: { width: 14, height: 14 },
    args: { side: "right" },
  });
  a.add(source);
  a.add(target);
  const loop = Object.assign(new GEdge(), {
    id: "loop",
    sourceId: source.id,
    targetId: target.id,
    routingPoints: [],
  });
  graph.add(loop);
  const before = router.route(loop);
  a.size.width += 50;
  const after = router.route(loop);
  assert.equal(after[1].x, before[1].x + 50);
  assert.equal(router.computations.get(loop.id), 2);
});

class DomElement {
  static writes = 0;
  static boundsReads = 0;
  parentNode?: DomElement;
  children: DomElement[] = [];
  constructor(readonly root = false) {}
  getBBox() {
    DomElement.boundsReads++;
    return { x: 0, y: 0, width: 120, height: 80 };
  }
  get isConnected(): boolean {
    return this.root || this.parentNode?.isConnected === true;
  }
  get ownerDocument() {
    return { createComment: () => new DomElement() };
  }
  contains(child: DomElement): boolean {
    return child === this || (child.parentNode !== undefined && this.contains(child.parentNode));
  }
  replaceWith(next: DomElement): void {
    const parent = this.parentNode;
    if (!parent) return;
    parent.children[parent.children.indexOf(this)] = next;
    next.parentNode = parent;
    this.parentNode = undefined;
    DomElement.writes++;
  }
  attributes = new Map<string, string>();
  styles = new Map<string, string>();
  classNames = new Set<string>();
  setAttribute(key: string, value: string) {
    this.attributes.set(key, value);
    DomElement.writes++;
  }
  removeAttribute(key: string) {
    this.attributes.delete(key);
    DomElement.writes++;
  }
  classList = {
    toggle: (key: string, value: boolean) => {
      value ? this.classNames.add(key) : this.classNames.delete(key);
      DomElement.writes++;
    },
  };
  style = {
    setProperty: (key: string, value: string) => {
      this.styles.set(key, value);
      DomElement.writes++;
    },
  };
}

function withDom(run: () => void) {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "Element");
  Object.defineProperty(globalThis, "Element", { configurable: true, value: DomElement });
  try {
    run();
  } finally {
    if (descriptor) Object.defineProperty(globalThis, "Element", descriptor);
    else Reflect.deleteProperty(globalThis, "Element");
  }
}

function attach(vnode: VNode, parent?: DomElement): void {
  const element = new DomElement(!parent);
  element.parentNode = parent;
  parent?.children.push(element);
  vnode.elm = element as unknown as Element;
  for (const child of vnode.children ?? [])
    if (child && typeof child === "object") attach(child, element);
}

function renderScene(graph: GGraph, router: WorkspaceEdgeRouter): VNode {
  const nodeView = new WorkspaceNodeView(),
    portView = new WorkspacePortView();
  class EdgeView extends WorkspaceEdgeView {
    line(edge: GEdge) {
      return this.renderLine(edge, router.route(edge));
    }
  }
  const edgeView = new EdgeView();
  const children = graph.children.map((element) => {
    if (element instanceof GNode) {
      const vnode = nodeView.render(
        element as WorkspaceNode,
        {
          renderChildren: () => element.children.map((child) => portView.render(child as never)),
        } as unknown as RenderingContext,
      );
      const { x, y } = element.position;
      if (x || y) (vnode.data!.attrs ??= {}).transform = `translate(${x}, ${y})`;
      return vnode;
    }
    const edge = element as GEdge;
    return svg(
      "g",
      { "class-sprotty-edge": true, "class-mouseover": edge.hoverFeedback },
      edgeView.line(edge),
    );
  });
  const result = svg(
    "svg",
    { "class-sprotty-graph": true },
    svg(
      "g",
      { transform: `scale(${graph.zoom}) translate(${-graph.scroll.x},${-graph.scroll.y})` },
      ...children,
    ),
  );
  attach(result);
  return result;
}

function snapshot(vnode: VNode): unknown {
  return {
    sel: vnode.sel,
    data: vnode.data,
    text: vnode.text,
    children: vnode.children?.map((child) =>
      typeof child === "object" && child ? snapshot(child) : child,
    ),
  };
}

test("overview painting retains labels through hover, geometry updates and full-render restoration", () =>
  withDom(() => {
    const { graph, a, ab, router } = fixture(),
      view = renderScene(graph, router),
      highlights = new Set<string>();
    const painter = new PositionGeometryPainter(router, undefined, highlights);
    painter.capture(graph, view);
    const viewport = view.children![0] as VNode,
      node = viewport.children![0] as VNode;
    const edge = (viewport.children![4] as VNode).children![0] as VNode;
    const caption = (node.children as VNode[]).find(
      (child) => child.data?.class?.["node-caption"],
    )!;
    const routeLabel = (edge.children as VNode[]).find(
      (child) => child.data?.attrs?.["data-route-label"] === "caption",
    )!;
    const hit = (edge.children as VNode[]).find((child) => child.data?.class?.["link-hit"])!;
    const originalNodeChildren = [...(node.elm as unknown as DomElement).children];
    const originalEdgeChildren = [...(edge.elm as unknown as DomElement).children];
    graph.zoom = 0.2;
    assert.equal(painter.paint(graph), true);
    assert.equal(caption.elm!.isConnected, false);
    assert.equal(routeLabel.elm!.isConnected, false);
    assert.equal(hit.elm!.isConnected, true, "edge hit target remains usable");
    assert.equal(view.data?.attrs?.["data-detail-level"], "overview");
    DomElement.writes = 0;
    assert.equal(
      painter.paint(graph),
      true,
      "detached text and tspans do not invalidate the geometry cache",
    );
    assert.equal(DomElement.writes, 0, "idle overview renders do not churn labels");
    highlights.add(a.id);
    highlights.add(ab.id);
    assert.equal(painter.paint(graph), true);
    assert.equal(caption.elm!.isConnected, true);
    assert.equal(routeLabel.elm!.isConnected, true);
    highlights.clear();
    assert.equal(painter.paint(graph), true);
    assert.equal(caption.elm!.isConnected, false);
    assert.equal(routeLabel.elm!.isConnected, false);
    a.hoverFeedback = true;
    ab.hoverFeedback = true;
    assert.equal(painter.paint(graph), true);
    assert.equal(caption.elm!.isConnected, true);
    assert.equal(routeLabel.elm!.isConnected, true);
    assert.deepEqual((node.elm as unknown as DomElement).children, originalNodeChildren);
    assert.deepEqual((edge.elm as unknown as DomElement).children, originalEdgeChildren);
    a.hoverFeedback = false;
    ab.hoverFeedback = false;
    assert.equal(painter.paint(graph), true);
    a.position.x += 25;
    assert.equal(painter.paint(graph), true, "geometry updates can paint retained text");
    graph.zoom = 0.28;
    assert.equal(painter.paint(graph), true);
    assert.equal(caption.elm!.isConnected, false);
    graph.zoom = 0.3;
    assert.equal(painter.paint(graph), true);
    assert.equal(caption.elm!.isConnected, true);
    assert.equal(routeLabel.elm!.isConnected, true);
    assert.equal(view.data?.attrs?.["data-detail-level"], undefined);
    assert.deepEqual(snapshot(view), snapshot(renderScene(graph, router)));
    graph.zoom = 0.2;
    assert.equal(painter.paint(graph), true);
    painter.restore();
    assert.deepEqual((node.elm as unknown as DomElement).children, originalNodeChildren);
    assert.deepEqual((edge.elm as unknown as DomElement).children, originalEdgeChildren);
  }));

test("native Structree status badges hide and restore as a whole at overview zoom while type marks remain visible", () =>
  withDom(() => {
    const { graph, a, router } = fixture();
    a.size = { width: 240, height: 94 };
    a.args = {
      shape: "document",
      label: "Authored requirement",
      systemId: "structree",
      localTypeId: "prr",
      sourceKind: "dot-local",
      fill: "#FFF0CB",
      color: "#947016",
      status: "accepted",
    };
    const view = renderScene(graph, router),
      painter = new PositionGeometryPainter(router);
    painter.capture(graph, view);
    const node = (view.children![0] as VNode).children![0] as VNode;
    const details = (node.children as VNode[]).filter(
      (child) => child.data?.class?.["node-status-detail"],
    );
    const mark = (node.children as VNode[]).find(
      (child) => child.data?.attrs?.["data-structree-part"] === "mark-requirement-page",
    )!;
    const original = [...(node.elm as unknown as DomElement).children];
    assert.equal(details.length, 2, "badge background and text are both overview detail");
    assert.deepEqual(
      details.map((detail) => detail.sel),
      ["rect", "text"],
    );
    assert.equal(details[0].data?.attrs?.["data-node-part"], "status-chip");
    assert.equal(details[1].data?.attrs?.["data-node-caption"], "status");
    graph.zoom = 0.2;
    assert.equal(painter.paint(graph), true);
    assert(details.every((child) => !child.elm!.isConnected));
    assert(mark.elm!.isConnected, "the requirement identity mark remains visible");
    assert.match(String(node.data?.attrs?.["aria-label"]), /Status: Accepted/);
    graph.zoom = 0.3;
    assert.equal(painter.paint(graph), true);
    assert(details.every((child) => child.elm!.isConnected));
    assert.deepEqual((node.elm as unknown as DomElement).children, original);
    a.size = { width: 32, height: 18 };
    const tiny = new WorkspaceNodeView().render(a, {} as RenderingContext);
    assert(!(tiny.children as VNode[]).some((child) => child.data?.class?.["node-status-detail"]));
    assert.match(
      String(tiny.data?.attrs?.["aria-label"]),
      /Status: accepted/,
      "a hidden badge still has its full accessible status",
    );
  }));

test("compact capture keeps unchanged SVG bounds and detached overview labels without DOM churn", () =>
  withDom(() => {
    const { graph, a, router } = fixture(),
      view = renderScene(graph, router);
    graph.zoom = 0.2;
    const painter = new PositionGeometryPainter(router);
    painter.capture(graph, view);
    const viewport = view.children![0] as VNode;
    const retained = viewport.children![2] as VNode;
    const caption = (retained.children as VNode[]).find(
      (child) => child.data?.class?.["node-caption"],
    )!;
    assert.equal(caption.elm!.isConnected, false);
    DomElement.boundsReads = 0;
    DomElement.writes = 0;
    painter.restore(new Set());
    painter.capture(graph, view, new Set());
    assert.equal(
      DomElement.boundsReads,
      0,
      "publication-only deltas reuse every bounds measurement",
    );
    assert.equal(DomElement.writes, 0, "unaffected labels remain detached");
    assert.equal(caption.elm!.isConnected, false);

    const changed = new Set([a.id]);
    painter.restore(changed);
    DomElement.boundsReads = 0;
    painter.capture(graph, view, changed);
    assert.equal(DomElement.boundsReads, 1, "only the changed element is measured");
    assert.equal(caption.elm!.isConnected, false);
    assert.equal(painter.paint(graph), true, "incremental capture remains a valid geometry cache");
    painter.restore();
    assert.equal(caption.elm!.isConnected, true, "full rendering restores retained labels");
  }));

test("temporary GLSP children keep sibling bounds and labels while requiring their ordinary renderer", () =>
  withDom(() => {
    const { graph, router } = fixture(),
      view = renderScene(graph, router),
      painter = new PositionGeometryPainter(router);
    graph.zoom = 0.2;
    painter.capture(graph, view);
    const node = (view.children![0] as VNode).children![0] as VNode;
    const caption = (node.children as VNode[]).find(
      (child) => child.data?.class?.["node-caption"],
    )!;
    assert.equal(caption.elm!.isConnected, false);
    const indicator = Object.assign(new GNode(), {
      id: "indicator",
      type: "node:insert-indicator",
    });
    graph.add(indicator, 0);
    DomElement.boundsReads = 0;
    painter.capture(graph, view, new Set([indicator.id]));
    assert.equal(
      painter.paint(graph),
      false,
      "unsupported feedback still needs the complete renderer",
    );
    assert.equal(
      DomElement.boundsReads,
      0,
      "a transient child before known siblings cannot discard their measurements",
    );
    assert.equal(
      caption.elm!.isConnected,
      false,
      "unchanged overview labels do not churn on insertion feedback",
    );
    indicator.position = { x: 50, y: 0 };
    painter.capture(graph, view, new Set([indicator.id]));
    assert.equal(
      DomElement.boundsReads,
      0,
      "moving the insertion marker keeps the retained sibling cache",
    );
    assert.equal(painter.paint(graph), false);
    graph.remove(indicator);
    painter.capture(graph, view, new Set([indicator.id]));
    assert.equal(
      DomElement.boundsReads,
      0,
      "confirmation removes the transient child without remeasuring the scene",
    );
    assert.equal(
      painter.paint(graph),
      true,
      "the complete geometry fast path resumes after feedback disappears",
    );
    painter.restore();
    assert.equal(
      caption.elm!.isConnected,
      true,
      "retained labels remain owned and restorable throughout the transition",
    );
  }));

test("an element leaving the supported renderer releases its own retained DOM without invalidating siblings", () =>
  withDom(() => {
    const { graph, a, router } = fixture(),
      view = renderScene(graph, router),
      painter = new PositionGeometryPainter(router);
    graph.zoom = 0.2;
    painter.capture(graph, view);
    const viewport = view.children![0] as VNode;
    const caption = (vnode: VNode) =>
      (vnode.children as VNode[]).find((child) => child.data?.class?.["node-caption"])!;
    const changedCaption = caption(viewport.children![0] as VNode),
      retainedCaption = caption(viewport.children![1] as VNode);
    (a as GNode & { alignment?: Point }).alignment = { x: 1, y: 0 };
    DomElement.boundsReads = 0;
    painter.capture(graph, view, new Set([a.id]));
    assert.equal(painter.paint(graph), false);
    assert.equal(DomElement.boundsReads, 0);
    assert.equal(
      changedCaption.elm!.isConnected,
      true,
      "unsupported content belongs fully to its ordinary view",
    );
    assert.equal(
      retainedCaption.elm!.isConnected,
      false,
      "supported siblings keep their retained labels",
    );
    painter.restore();
    assert.equal(retainedCaption.elm!.isConnected, true);
  }));

test("viewport/hover fast painting matches the complete view including selected controls and leaves idle SVG untouched", () =>
  withDom(() => {
    const { graph, a, ab, cd, router } = fixture();
    a.selected = true;
    ab.selected = true;
    const view = renderScene(graph, router),
      painter = new PositionGeometryPainter(router);
    painter.capture(graph, view);
    DomElement.writes = 0;
    assert.equal(painter.paint(graph), true);
    assert.equal(DomElement.writes, 0);
    graph.zoom = 4;
    graph.scroll = { x: 60, y: -10 };
    a.hoverFeedback = true;
    ab.hoverFeedback = true;
    assert.equal(painter.paint(graph), true);
    assert.equal(router.computations.get(ab.id), 1);
    assert.equal(router.computations.get(cd.id), 1);
    assert.deepEqual(snapshot(view), snapshot(renderScene(graph, router)));
    a.position.x = 15;
    assert.equal(painter.paint(graph), true);
    assert.equal(router.computations.get(ab.id), 2);
    assert.equal(router.computations.get(cd.id), 1);
    assert.deepEqual(snapshot(view), snapshot(renderScene(graph, router)));
    a.position.x = 0;
    assert.equal(painter.paint(graph), true);
    assert.deepEqual(snapshot(view), snapshot(renderScene(graph, router)));
  }));

test("scene guards reject text, selection, topology and canvas changes before any partial DOM write", () =>
  withDom(() => {
    for (const change of [
      ({ a }: ReturnType<typeof fixture>) => {
        a.args!.label = "different";
      },
      ({ ab }: ReturnType<typeof fixture>) => {
        ab.selected = true;
      },
      ({ graph }: ReturnType<typeof fixture>) => {
        graph.add(Object.assign(new GNode(), { id: "added" }));
      },
      ({ graph }: ReturnType<typeof fixture>) => {
        graph.canvasBounds = { ...graph.canvasBounds, width: graph.canvasBounds.width + 1 };
      },
    ]) {
      const state = fixture(),
        view = renderScene(state.graph, state.router),
        painter = new PositionGeometryPainter(state.router);
      painter.capture(state.graph, view);
      change(state);
      state.graph.zoom = 2;
      DomElement.writes = 0;
      assert.equal(painter.paint(state.graph), false);
      assert.equal(DomElement.writes, 0);
    }
  }));
