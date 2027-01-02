import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import { GEdge, GGraph, GNode, GPort } from "@eclipse-glsp/client";
import { beginBendDrag, moveBend } from "../client/bend-gesture.js";
import { WorkspaceEdgeRouter } from "../client/edge-router.js";
import { OptimisticEdits } from "../client/optimistic-edits.js";
import {
  canRebaseOptimisticOperations,
  projectOptimisticOperations,
} from "../client/optimistic-projection.js";
import { routePath, routeSegments } from "../client/routing.js";
import { viewRoutePoints } from "../client/view-route-geometry.js";
import type {
  Bounds,
  ModelDocument,
  ModelSnapshot,
  NodeShape,
  NodeType,
  Operation,
  Point,
  Profile,
} from "../contracts.js";
import { applyOperations, createDocument } from "../domain.js";
import { centerBodyAnchor } from "../edge-anchors.js";
import { restoreOperations } from "../editing.js";
import { portTabs } from "../port-geometry.js";
import { portsForView } from "../port-placement.js";
import { projectView } from "../projections.js";
import { renderViewSvg } from "../svg-preview.js";

const point = ({ x, y }: Point): Point => ({ x, y });
const center = (bounds: Bounds): Point => ({
  x: bounds.x + bounds.width / 2,
  y: bounds.y + bounds.height / 2,
});
const near = (actual: number, expected: number, message: string, tolerance = 1e-9) =>
  assert(
    Math.abs(actual - expected) <= tolerance,
    `${message}: expected ${expected}, received ${actual}`,
  );

function onCenterRay(bounds: Bounds, anchor: Point, toward: Point): void {
  const middle = center(bounds),
    ax = anchor.x - middle.x,
    ay = anchor.y - middle.y;
  const tx = toward.x - middle.x,
    ty = toward.y - middle.y;
  near(
    (ax * ty - ay * tx) / Math.max(1, Math.hypot(ax, ay) * Math.hypot(tx, ty)),
    0,
    "clipped endpoint remains on the center ray",
  );
  assert(ax * tx + ay * ty > 0, "clipped endpoint faces the next control point");
}

function onBoundary(bounds: Bounds, shape: NodeShape, anchor: Point): void {
  const middle = center(bounds),
    radius = Math.min(bounds.width, bounds.height) / 2;
  const x = Math.abs(anchor.x - middle.x) / (shape === "junction" ? radius : bounds.width / 2);
  const y = Math.abs(anchor.y - middle.y) / (shape === "junction" ? radius : bounds.height / 2);
  near(
    shape === "ellipse" || shape === "junction"
      ? x * x + y * y
      : shape === "diamond"
        ? x + y
        : Math.max(x, y),
    1,
    "clipped endpoint lies on the outline",
  );
}

function liveFixture(
  shape: NodeShape = "rect",
  routing: "polyline" | "smooth" | "orthogonal-rounded" = "polyline",
) {
  const graph = Object.assign(new GGraph(), { id: "graph" });
  const source = Object.assign(new GNode(), {
    id: "source",
    position: { x: 30, y: 60 },
    size: { width: 180, height: 80 },
    args: { shape },
  });
  const target = Object.assign(new GNode(), {
    id: "target",
    position: { x: 620, y: 220 },
    size: { width: 180, height: 100 },
    args: { shape },
  });
  const edge = Object.assign(new GEdge(), {
    id: "edge",
    sourceId: source.id,
    targetId: target.id,
    args: { routing, routeMode: "manual" },
    routingPoints: [
      { x: 360, y: 80 },
      { x: 480, y: 390 },
    ],
  });
  for (const item of [source, target, edge]) graph.add(item);
  return { graph, source, target, edge, router: new WorkspaceEdgeRouter() };
}

test("body endpoints clip the virtual center line for wide rectangles, ellipses, diamonds and junctions", () => {
  const bounds = { x: -70, y: 25, width: 240, height: 80 };
  for (const shape of ["rect", "rounded", "ellipse", "diamond", "junction"] as const) {
    for (const toward of [
      { x: 500, y: 220 },
      { x: -450, y: -200 },
      { x: 50, y: -500 },
      { x: 900, y: 65 },
      { x: -10, y: 77 },
    ]) {
      const anchor = centerBodyAnchor(bounds, shape, toward);
      onCenterRay(bounds, anchor, toward);
      onBoundary(bounds, shape, anchor);
    }
    assert.deepEqual(centerBodyAnchor(bounds, shape, center(bounds)), center(bounds));
    assert.deepEqual(
      centerBodyAnchor({ ...bounds, width: 0 }, shape, { x: 700, y: 200 }),
      center({ ...bounds, width: 0 }),
    );
  }
});

test("rendering moved nodes and manual bends uses current centers without mutating or accumulating clipped coordinates", () => {
  for (const shape of ["rect", "ellipse", "diamond"] as const) {
    const { source, target, edge, router } = liveFixture(shape);
    const initial = router.route(edge).map(point),
      saved = structuredClone(edge.routingPoints);
    for (let index = 0; index < 12; index++) {
      source.position = { x: 30 + index * 13, y: 60 + index * 7 };
      target.position = { x: 620 - index * 9, y: 220 - index * 5 };
      const route = router.route(edge);
      onCenterRay(source.bounds, route[0], edge.routingPoints[0]);
      onBoundary(source.bounds, shape, route[0]);
      onCenterRay(target.bounds, route.at(-1)!, edge.routingPoints.at(-1)!);
      onBoundary(target.bounds, shape, route.at(-1)!);
      assert.deepEqual(
        edge.routingPoints,
        saved,
        "node movement derives endpoints; it does not persist border intersections as bends",
      );
    }
    source.position = { x: 30, y: 60 };
    target.position = { x: 620, y: 220 };
    assert.deepEqual(
      router.route(edge).map(point),
      initial,
      "returning nodes returns the exact original route",
    );
    edge.routingPoints[0] = { ...edge.routingPoints[0], y: edge.routingPoints[0].y + 135 };
    const last = edge.routingPoints.length - 1;
    edge.routingPoints[last] = { ...edge.routingPoints[last], x: edge.routingPoints[last].x - 55 };
    const moved = router.route(edge);
    onCenterRay(source.bounds, moved[0], edge.routingPoints[0]);
    onCenterRay(target.bounds, moved.at(-1)!, edge.routingPoints.at(-1)!);
    edge.routingPoints = structuredClone(saved);
    assert.deepEqual(
      router.route(edge).map(point),
      initial,
      "editing bends then restoring them causes no cumulative endpoint drift",
    );
    Object.assign(moved[0], { x: -9000 });
    assert.deepEqual(
      router.route(edge).map(point),
      initial,
      "a caller cannot pollute the cached derived endpoint",
    );
  }
});

test("manual center anchors translate nested parent coordinates without introducing viewport coordinates", () => {
  const { graph, source, target, edge, router } = liveFixture("ellipse");
  const parent = Object.assign(new GNode(), {
    id: "container",
    position: { x: 170, y: 90 },
    size: { width: 1000, height: 500 },
  });
  graph.remove(source);
  graph.remove(target);
  graph.add(parent);
  parent.add(source);
  parent.add(target);
  const sourceWorld = {
    ...source.bounds,
    x: source.bounds.x + parent.position.x,
    y: source.bounds.y + parent.position.y,
  };
  const targetWorld = {
    ...target.bounds,
    x: target.bounds.x + parent.position.x,
    y: target.bounds.y + parent.position.y,
  };
  const route = router.route(edge);
  onCenterRay(sourceWorld, route[0], edge.routingPoints[0]);
  onBoundary(sourceWorld, "ellipse", route[0]);
  onCenterRay(targetWorld, route.at(-1)!, edge.routingPoints.at(-1)!);
  onBoundary(targetWorld, "ellipse", route.at(-1)!);
  graph.zoom = 0.3;
  graph.scroll = { x: 800, y: 700 };
  assert.deepEqual(
    router.route(edge),
    route,
    "zoom and scrolling never alter world-space anchoring",
  );
});

test("drag previews recompute moved centers without mutation and match final free-route geometry", () => {
  for (const shape of ["rect", "ellipse", "diamond"] as const) {
    const { source, target, edge, router } = liveFixture(shape),
      delta = { x: 47, y: -33 };
    const saved = {
      source: { ...source.position },
      target: { ...target.position },
      bends: structuredClone(edge.routingPoints),
    };
    const before = router.route(edge),
      preview = router.routeWithMovedNodes(edge, true, false, delta);
    onCenterRay(
      { ...source.bounds, x: source.bounds.x + delta.x, y: source.bounds.y + delta.y },
      preview[0],
      edge.routingPoints[0],
    );
    assert.deepEqual(
      { source: source.position, target: target.position, bends: edge.routingPoints },
      saved,
      "a pointer preview must not mutate live or stored geometry",
    );
    source.position = { x: saved.source.x + delta.x, y: saved.source.y + delta.y };
    assert.deepEqual(
      router.route(edge),
      preview,
      "releasing a one-node drag produces the previewed path",
    );
    source.position = saved.source;
    const group = router.routeWithMovedNodes(edge, true, true, delta);
    assert.equal(group.length, before.length);
    group.forEach((value, index) => {
      near(
        value.x,
        before[index].x + delta.x,
        "a rigid two-node drag translates the entire existing route on x",
      );
      near(
        value.y,
        before[index].y + delta.y,
        "a rigid two-node drag translates the entire existing route on y",
      );
    });
    source.position = { x: saved.source.x + delta.x, y: saved.source.y + delta.y };
    target.position = { x: saved.target.x + delta.x, y: saved.target.y + delta.y };
    edge.routingPoints = saved.bends.map((value) => ({
      x: value.x + delta.x,
      y: value.y + delta.y,
    }));
    assert.deepEqual(
      router.route(edge),
      group,
      "releasing a rigid group move also has no endpoint jump",
    );
  }
});

test("named ports remain exact connection endpoints through bend and node movement", () => {
  const { source, target, edge, router } = liveFixture("ellipse");
  const from = Object.assign(new GPort(), {
    id: "output",
    position: { x: 173, y: 9 },
    size: { width: 90, height: 18 },
    args: { side: "right" },
  });
  const to = Object.assign(new GPort(), {
    id: "input",
    position: { x: -83, y: 18 },
    size: { width: 90, height: 18 },
    args: { side: "left" },
  });
  source.add(from);
  target.add(to);
  edge.sourceId = from.id;
  edge.targetId = to.id;
  for (const delta of [0, 30, -25]) {
    source.position = { x: 30 + delta, y: 60 + delta };
    target.position = { x: 620 - delta, y: 220 - delta };
    edge.routingPoints[0] = { x: 400 - delta, y: 20 + delta };
    const route = router.route(edge);
    assert.deepEqual(point(route[0]), { x: source.position.x + 263, y: source.position.y + 18 });
    assert.deepEqual(point(route.at(-1)!), {
      x: target.position.x - 83,
      y: target.position.y + 27,
    });
  }
});

test("orthogonal bend and segment edits depend on virtual centers, not a prior clipped body intersection", () => {
  const { source, target, edge, router } = liveFixture("rect", "orthogonal-rounded");
  source.position = { x: 0, y: 0 };
  source.size = { width: 80, height: 80 };
  target.position = { x: 600, y: 100 };
  target.size = { width: 80, height: 80 };
  edge.routingPoints = [
    { x: 300, y: 40 },
    { x: 300, y: 140 },
  ];
  const segment = beginBendDrag(edge, router, { x: 210, y: 40 });
  const bend = beginBendDrag(edge, router, edge.routingPoints[0], 0);
  assert(segment?.segment, "the first segment is orthogonal");
  assert(bend?.orthogonalRoute);
  const movedSegment = moveBend(segment, 0, -30),
    movedBend = moveBend(bend, 25, -30);
  // Resize around the same centers: old boundary intersections change while all virtual controls stay fixed.
  source.position = { x: -20, y: -20 };
  source.size = { width: 120, height: 120 };
  target.position = { x: 580, y: 80 };
  target.size = { width: 120, height: 120 };
  const largerSegment = beginBendDrag(edge, router, { x: 210, y: 40 });
  const largerBend = beginBendDrag(edge, router, edge.routingPoints[0], 0);
  assert(largerSegment?.segment);
  assert(largerBend?.orthogonalRoute);
  assert.deepEqual(
    moveBend(largerSegment, 0, -30),
    movedSegment,
    "segment lead-in is derived from the center instead of the old border",
  );
  assert.deepEqual(
    moveBend(largerBend, 25, -30),
    movedBend,
    "bend repair is independent of the old clipped border",
  );
  for (const controls of [movedSegment, movedBend]) {
    const virtual = [center(source.bounds), ...controls, center(target.bounds)];
    assert(
      virtual.every(
        (value, index) =>
          !index || value.x === virtual[index - 1].x || value.y === virtual[index - 1].y,
      ),
      "orthogonal edits preserve axis-aligned virtual runs",
    );
    assert(controls.every((value) => Number.isFinite(value.x) && Number.isFinite(value.y)));
  }
});

test("preview measurements and exported SVG agree on manual noncircular center clipping", () => {
  for (const shape of ["rect", "ellipse", "diamond"] as const) {
    const nodeType: NodeType = { id: "shape", label: "Shape", shape, color: "#333" };
    const profile: Profile = {
      id: "anchors",
      version: "1",
      label: "Anchors",
      description: "",
      constraints: [],
      nodeTypes: [nodeType],
      edgeTypes: [{ id: "flow", label: "Flow", sources: ["shape"], targets: ["shape"] }],
    };
    const document: ModelDocument = {
      id: "model",
      name: "Anchors",
      schemaVersion: 1,
      revision: 0,
      profile: { id: "anchors", version: "1" },
      entities: {
        a: { id: "a", type: "shape", label: "A", properties: {} },
        b: { id: "b", type: "shape", label: "B", properties: {} },
      },
      relationships: {
        flow: { id: "flow", type: "flow", sourceId: "a", targetId: "b", properties: {} },
      },
      views: {
        main: {
          id: "main",
          name: "Main",
          nodes: {
            a: { id: "a", entityId: "a", x: 20, y: 30, width: 240, height: 80 },
            b: { id: "b", entityId: "b", x: 620, y: 200, width: 200, height: 100 },
          },
          edges: {
            flow: {
              id: "flow",
              relationshipId: "flow",
              sourceOccurrenceId: "a",
              targetOccurrenceId: "b",
              routing: "polyline",
              routeMode: "manual",
              routingPoints: [
                { x: 360, y: 250 },
                { x: 470, y: 130 },
              ],
            },
          },
        },
      },
    };
    const view = document.views.main!,
      edge = view.edges.flow!,
      source = view.nodes.a!,
      target = view.nodes.b!;
    const points = viewRoutePoints(document, edge, source, target, new Map(), nodeType, nodeType);
    onCenterRay(source, points[0], edge.routingPoints![0]);
    onBoundary(source, shape, points[0]);
    onCenterRay(target, points.at(-1)!, edge.routingPoints!.at(-1)!);
    onBoundary(target, shape, points.at(-1)!);
    const svg = renderViewSvg(
      { document, checksum: "test" },
      profile,
      projectView(document, profile, "main"),
    ).svg;
    assert(
      svg.includes(`d="${routePath(routeSegments(points, "polyline"))}"`),
      "export and preview must draw identical clipped geometry",
    );
  }
});

function automaticFixture() {
  const profile: Profile = {
    id: "center-edit",
    version: "1.0.0",
    label: "Center edit",
    description: "",
    constraints: [],
    nodeTypes: [{ id: "box", label: "Box", shape: "rect", color: "#333" }],
    edgeTypes: [{ id: "flow", label: "Flow", sources: ["box"], targets: ["box"] }],
  };
  const document = createDocument({ id: "center-edit", name: "Center edit" }, profile);
  document.entities = Object.fromEntries(
    ["a", "b", "c", "d"].map((id) => [id, { id, type: "box", label: id, properties: {} }]),
  );
  document.relationships = Object.fromEntries(
    [
      ["ab", "a", "b"],
      ["cd", "c", "d"],
    ].map(([id, sourceId, targetId]) => [
      id,
      { id, type: "flow", sourceId, targetId, properties: {} },
    ]),
  );
  document.views.main!.nodes = {
    a: { id: "a", entityId: "a", x: 0, y: 0, width: 80, height: 80 },
    b: { id: "b", entityId: "b", x: 600, y: 200, width: 80, height: 80 },
    c: { id: "c", entityId: "c", x: 0, y: 400, width: 80, height: 80 },
    d: { id: "d", entityId: "d", x: 600, y: 600, width: 80, height: 80 },
  };
  document.views.main!.edges = {
    ab: {
      id: "ab",
      relationshipId: "ab",
      sourceOccurrenceId: "a",
      targetOccurrenceId: "b",
      routing: "orthogonal-rounded",
      routeMode: "auto",
      routingPoints: [
        { x: 260, y: 20 },
        { x: 260, y: 220 },
        { x: 500, y: 220 },
      ],
    },
    cd: {
      id: "cd",
      relationshipId: "cd",
      sourceOccurrenceId: "c",
      targetOccurrenceId: "d",
      routing: "orthogonal-rounded",
      routeMode: "auto",
      routingPoints: [
        { x: 260, y: 420 },
        { x: 260, y: 620 },
        { x: 500, y: 620 },
      ],
    },
  };
  const operations: Operation[] = [
    {
      kind: "updateNodeOccurrence",
      viewId: "main",
      occurrenceId: "a",
      bounds: { x: 35, y: 60, width: 80, height: 80 },
    },
  ];
  return { document, profile, operations };
}

test("authoritative and optimistic bounds edits share center repairs while preserving untouched inputs and route ownership", () => {
  const { document, profile, operations } = automaticFixture(),
    before = structuredClone(document),
    authored = structuredClone(operations);
  const optimistic = projectOptimisticOperations(document, operations, profile).document;
  const authoritative = applyOperations(document, profile, operations);
  assert.deepEqual(
    optimistic.views,
    authoritative.views,
    "optimistic geometry must equal the server result before confirmation",
  );
  assert.deepEqual(document, before, "the observed source snapshot remains immutable");
  assert.deepEqual(operations, authored, "derived geometry never mutates the submitted intent");
  assert.deepEqual(
    authoritative.views.main!.edges.cd,
    before.views.main!.edges.cd,
    "an untouched planned route is unchanged",
  );
  const changed = authoritative.views.main!.edges.ab!;
  assert.equal(
    changed.routeMode,
    "auto",
    "moving a node does not silently protect an automatic route as manual",
  );
  assert.equal(changed.routing, "orthogonal-rounded");
  assert.notDeepEqual(
    changed.routingPoints,
    before.views.main!.edges.ab!.routingPoints,
    "a touched off-center planned route must be repaired",
  );
  const view = authoritative.views.main!,
    source = view.nodes.a!,
    target = view.nodes.b!;
  const controls = [center(source), ...changed.routingPoints!, center(target)];
  assert(
    controls.every(
      (value, index) =>
        !index || value.x === controls[index - 1].x || value.y === controls[index - 1].y,
    ),
    "repaired controls remain orthogonal from center to center",
  );
  const undone = applyOperations(
    authoritative,
    profile,
    restoreOperations(authoritative, document, profile),
  );
  assert.deepEqual(undone.views, before.views, "undo restores the old planned lanes exactly");
  const redone = applyOperations(
    undone,
    profile,
    restoreOperations(undone, authoritative, profile),
  );
  assert.deepEqual(
    redone.views,
    authoritative.views,
    "redo restores exact derived stubs without a second repair",
  );
});

test("center-route repairs participate in optimistic dependency guards for an unmoved endpoint", () => {
  const { document, profile, operations } = automaticFixture();
  const foreign = applyOperations(document, profile, [
    {
      kind: "updateNodeOccurrence",
      viewId: "main",
      occurrenceId: "b",
      bounds: { x: 660, y: 200, width: 80, height: 80 },
    },
  ]);
  assert.equal(
    canRebaseOptimisticOperations(document, foreign, operations, profile),
    false,
    "another endpoint changed after the route repair was planned; silently rebasing would replace reviewed geometry",
  );
  const unrelated = applyOperations(document, profile, [
    { kind: "updateEntity", entityId: "c", label: "Unrelated label" },
  ]);
  assert.equal(canRebaseOptimisticOperations(document, unrelated, operations, profile), true);
  const base: ModelSnapshot = {
    document,
    checksum: "base",
    projectionEpoch: "epoch",
    projectionGeneration: 1,
  };
  const edits = new OptimisticEdits({ snapshot: base, profile });
  edits.enqueue("move-a", operations);
  edits.observe({
    document: foreign,
    checksum: "foreign",
    projectionEpoch: "epoch",
    projectionGeneration: 2,
  });
  assert.equal(edits.get("move-a")?.status, "conflict");
  assert.equal(edits.prepare("move-a"), undefined);
});

test("an explicit layout route in the same bounds batch stays authoritative over automatic endpoint repairs", () => {
  const { document, profile, operations } = automaticFixture();
  const routingPoints = [
    { x: 400, y: 105 },
    { x: 400, y: 230 },
    { x: 550, y: 230 },
  ];
  operations.push({
    kind: "updateEdgeOccurrence",
    viewId: "main",
    occurrenceId: "ab",
    routeMode: "auto",
    routingPoints,
  });
  const next = applyOperations(document, profile, operations);
  assert.deepEqual(next.views.main!.edges.ab!.routingPoints, routingPoints);
  assert.equal(next.views.main!.edges.ab!.routeMode, "auto");
  assert.deepEqual(
    projectOptimisticOperations(document, operations, profile).document.views,
    next.views,
  );
});

test("automatic orthogonal node-drag preview matches persisted repairs and repeated edits do not grow stubs", () => {
  const { document, profile, operations } = automaticFixture();
  const { source, target, edge, router } = liveFixture("rect", "orthogonal-rounded");
  source.position = { x: 0, y: 0 };
  source.size = { width: 80, height: 80 };
  target.position = { x: 600, y: 200 };
  target.size = { width: 80, height: 80 };
  edge.args!.routeMode = "auto";
  edge.routingPoints = structuredClone(document.views.main!.edges.ab!.routingPoints!);
  const preview = router.routeWithMovedNodes(edge, true, false, { x: 35, y: 60 });
  const saved = applyOperations(document, profile, operations);
  source.position = { x: 35, y: 60 };
  edge.routingPoints = structuredClone(saved.views.main!.edges.ab!.routingPoints!);
  assert.deepEqual(
    router.route(edge),
    preview,
    "the automatic route shown under the pointer is the route committed on release",
  );
  let current = saved;
  for (let index = 0; index < 8; index++) {
    current = applyOperations(current, profile, [
      {
        kind: "updateNodeOccurrence",
        viewId: "main",
        occurrenceId: "a",
        bounds: { x: 36, y: 61, width: 80, height: 80 },
      },
    ]);
    current = applyOperations(current, profile, [
      {
        kind: "updateNodeOccurrence",
        viewId: "main",
        occurrenceId: "a",
        bounds: { x: 35, y: 60, width: 80, height: 80 },
      },
    ]);
  }
  assert.deepEqual(
    current.views.main,
    saved.views.main,
    "round-trip nudges never accumulate border points or terminal stubs",
  );
});

test("moving an orthogonal default self-loop keeps its implicit loop shape and matches the drag preview", () => {
  const { document, profile, operations } = automaticFixture();
  profile.edgeTypes[0].allowSelf = true;
  document.relationships.ab!.targetId = "a";
  document.views.main!.edges.ab!.targetOccurrenceId = "a";
  delete document.views.main!.edges.ab!.routingPoints;
  const { source, edge, router } = liveFixture("rect", "orthogonal-rounded");
  source.position = { x: 0, y: 0 };
  source.size = { width: 80, height: 80 };
  edge.targetId = source.id;
  edge.routingPoints = [];
  edge.args!.routeMode = "auto";
  const preview = router.routeWithMovedNodes(edge, true, true, { x: 35, y: 60 });
  const saved = applyOperations(document, profile, operations);
  source.position = { x: 35, y: 60 };
  edge.routingPoints = structuredClone(saved.views.main!.edges.ab!.routingPoints ?? []);
  assert.deepEqual(
    router.route(edge),
    preview,
    "default self-loop geometry must not jump when its node move is committed",
  );
  assert.equal(saved.views.main!.edges.ab!.routeMode, "auto");
});

for (const portEndpoint of ["source", "target"] as const)
  test(`direct ${portEndpoint === "source" ? "port-to-body" : "body-to-port"} routes share live, preview and SVG endpoints`, () => {
    const { document, profile } = automaticFixture(),
      view = document.views.main!;
    const boundId = portEndpoint === "source" ? "a" : "b";
    document.entities[boundId]!.ports = [
      { id: "slot", label: "Named slot", direction: "both", side: "right" },
    ];
    view.nodeHints = {
      [boundId]: {
        ports: { slot: { side: portEndpoint === "source" ? "bottom" : "top", offset: 0.25 } },
      },
    };
    document.relationships.ab![portEndpoint === "source" ? "sourcePortId" : "targetPortId"] =
      "slot";
    const occurrence = view.edges.ab!;
    occurrence.routing = "polyline";
    occurrence.routeMode = "manual";
    occurrence.routingPoints = [];
    const display = { mode: "structree-with-slots" as const },
      ports = portsForView(document, profile, view, display);
    const tab = portTabs(ports.get(boundId), view.nodes[boundId]!).find(
      (port) => port.id === "slot",
    );
    assert(tab);
    const expected = viewRoutePoints(
      document,
      occurrence,
      view.nodes.a!,
      view.nodes.b!,
      ports,
      profile.nodeTypes[0],
      profile.nodeTypes[0],
    );
    const { source, target, edge, router } = liveFixture();
    for (const [node, bounds] of [
      [source, view.nodes.a!],
      [target, view.nodes.b!],
    ] as const) {
      node.position = { x: bounds.x, y: bounds.y };
      node.size = { width: bounds.width, height: bounds.height };
    }
    const port = Object.assign(new GPort(), {
      id: "named-slot",
      position: { x: tab.x, y: tab.y },
      size: { width: tab.width, height: tab.height },
      args: { side: tab.side },
    });
    (portEndpoint === "source" ? source : target).add(port);
    if (portEndpoint === "source") edge.sourceId = port.id;
    else edge.targetId = port.id;
    edge.routingPoints = [];
    assert.deepEqual(
      router.route(edge).map(point),
      expected,
      "live body clipping targets the explicit opposite port anchor",
    );
    const body = portEndpoint === "source" ? view.nodes.b! : view.nodes.a!;
    onCenterRay(
      body,
      expected[portEndpoint === "source" ? 1 : 0],
      expected[portEndpoint === "source" ? 0 : 1],
    );
    const svg = renderViewSvg(
      { document, checksum: "test" },
      profile,
      projectView(document, profile, "main"),
      undefined,
      display,
    ).svg;
    assert(
      svg.includes(`d="${routePath(routeSegments(expected, "polyline"))}"`),
      "export uses the actual opposite port instead of its node center",
    );
  });
