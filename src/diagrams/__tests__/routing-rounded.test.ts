import assert from "node:assert/strict";
import test from "node:test";
import {
  nearestRoutePoint,
  ORTHOGONAL_CORNER_RADIUS,
  type RouteSegment,
  routePath,
  routePoint,
  routeSegments,
  routeTangent,
} from "../client/routing.js";
import type { Operation, Point } from "../contracts.js";
import { applyOperations, createDocument } from "../domain.js";
import { ProfileRegistry } from "../profiles.js";
import { projectView } from "../projections.js";
import { renderViewSvg } from "../svg-preview.js";

const direction = (start: Point, end: Point): Point => ({ x: end.x - start.x, y: end.y - start.y });
const length = ({ x, y }: Point): number => Math.hypot(x, y);
const curves = (segments: readonly RouteSegment[]) =>
  segments.filter((segment) => segment.firstControl && segment.secondControl);
function forward(actual: Point, expected: Point) {
  const scale = length(actual) * length(expected);
  assert.ok(scale > 0, "the visible route has a nonzero tangent");
  assert.ok(
    Math.abs(actual.x * expected.y - actual.y * expected.x) / scale < 1e-7,
    "join tangents are parallel",
  );
  assert.ok(
    (actual.x * expected.x + actual.y * expected.y) / scale > 1 - 1e-7,
    "join tangents point forward",
  );
}
function smoothJoins(segments: readonly RouteSegment[]) {
  for (const [index, segment] of segments.entries()) {
    for (const point of [segment.start, segment.end, segment.firstControl, segment.secondControl]) {
      if (point) assert.ok(Number.isFinite(point.x) && Number.isFinite(point.y));
    }
    if (index) {
      assert.deepEqual(
        segments[index - 1].end,
        segment.start,
        "every rendered piece joins its predecessor",
      );
      forward(routeTangent(segments[index - 1], 1), routeTangent(segment, 0));
    }
  }
}

test("smooth routes join quadratics at the midpoints of adjacent bends", () => {
  const points = [
    { x: 0, y: 0 },
    { x: 20, y: 0 },
    { x: 20, y: 20 },
    { x: 40, y: 20 },
  ];
  const [first, last] = routeSegments(points, "smooth");
  assert.equal(routePath(routeSegments(points, true)), "M 0,0 Q 20,0 20,10 Q 20,20 40,20");
  assert.deepEqual(routePoint(first, 0), points[0]);
  assert.deepEqual(routePoint(first, 0.5), { x: 15, y: 2.5 });
  assert.deepEqual(routePoint(last, 0.5), { x: 25, y: 17.5 });
  assert.deepEqual(routePoint(last, 1), points[3]);
  assert.deepEqual(routeTangent(first, 1), routeTangent(last, 0));
  forward(routeTangent(first, 0), direction(points[0], points[1]));
  forward(routeTangent(last, 1), direction(points[2], points[3]));
  smoothJoins([first, last]);
});

test("smooth hit halves use the original nonempty runs across repeated bends and endpoints", () => {
  const points = [
    { x: 0, y: 0 },
    { x: 0, y: 0 },
    { x: 60, y: 0 },
    { x: 60, y: 0 },
    { x: 60, y: 40 },
    { x: 60, y: 40 },
  ];
  const before = structuredClone(points);
  const segments = routeSegments(points, "smooth");
  assert.equal(routePath(segments), "M 0,0 Q 60,0 60,40");
  for (const [parameter, index] of [
    [11 / 24, 1],
    [0.5, 1],
    [13 / 24, 3],
  ]) {
    const x = 60 * (2 * parameter - parameter ** 2),
      y = 40 * parameter ** 2;
    const hit = nearestRoutePoint(segments, { x, y });
    assert.ok(hit);
    assert.equal(hit.segmentIndex, index);
    assert.ok(hit.distance < 1e-8);
    assert.ok(Math.abs(hit.t - (index === 1 ? x / 60 : y / 40)) < 1e-8);
  }
  assert.deepEqual(points, before);
});

test("smooth routes preserve tiny nonzero joins and reduce empty runs to a point or a line", () => {
  const start = { x: 0, y: 0 },
    first = { x: 1e-10, y: 0 },
    second = { x: 1e-10, y: 1e-10 },
    end = { x: 2e-10, y: 1e-10 };
  const tiny = routeSegments([start, first, second, end], "smooth");
  smoothJoins(tiny);
  assert.equal(routePath(tiny), "M 0,0 Q 1e-10,0 1e-10,5e-11 Q 1e-10,1e-10 2e-10,1e-10");
  assert.equal(routePath(routeSegments([start, first], "smooth")), "M 0,0 L 1e-10,0");
  const line = routeSegments([start, start, end, end], "smooth");
  assert.equal(routePath(line), "M 0,0 L 2e-10,1e-10");
  assert.equal(nearestRoutePoint(line, { x: 1e-10, y: 5e-11 })?.segmentIndex, 1);
  assert.equal(routePath(routeSegments([start, start, start], "smooth")), "M 0,0 L 0,0");
});

test("smooth join tangents do not lose a short run beside a long approach", () => {
  const segments = routeSegments(
    [
      { x: -1e5, y: 0 },
      { x: 0, y: 0 },
      { x: 1e-15, y: 0 },
      { x: 20, y: 20 },
    ],
    "smooth",
  );
  smoothJoins(segments);
});

test("rounded right-angle routes retain radius, endpoint tangents and continuous joins", () => {
  const points = [
    { x: 0, y: 0 },
    { x: 50, y: 0 },
    { x: 50, y: 50 },
  ];
  const segments = routeSegments(points, "orthogonal-rounded");
  assert.equal(curves(segments).length, 2);
  assert.deepEqual(segments[0].start, points[0]);
  assert.deepEqual(segments.at(-1)!.end, points.at(-1));
  assert.deepEqual(segments[0].end, { x: 50 - ORTHOGONAL_CORNER_RADIUS, y: 0 });
  assert.deepEqual(segments.at(-1)!.start, { x: 50, y: ORTHOGONAL_CORNER_RADIUS });
  forward(routeTangent(segments[0], 0), direction(points[0], points[1]));
  forward(routeTangent(segments.at(-1)!, 1), direction(points[1], points[2]));
  smoothJoins(segments);
  const touching = routeSegments(
    [...points.slice(0, 2), { x: 50, y: 20 }, { x: 90, y: 20 }],
    "orthogonal-rounded",
  );
  assert.ok(touching.every((segment) => length(direction(segment.start, segment.end)) > 1));
  smoothJoins(touching);
});

test("diagonal terminal fans and almost orthogonal bends round every real turn", () => {
  const routes = [
    [
      { x: 0, y: 0 },
      { x: 14, y: 7 },
      { x: 42, y: 7.00001 },
      { x: 42.00001, y: 45 },
    ],
    [
      { x: 0, y: 0 },
      { x: 30, y: 0 },
      { x: 17, y: -24 },
      { x: 70, y: -24 },
    ],
  ];
  for (const points of routes) {
    const segments = routeSegments(points, "orthogonal-rounded");
    assert.equal(curves(segments).length, 2 * (points.length - 2));
    assert.deepEqual(segments[0].start, points[0]);
    assert.deepEqual(segments.at(-1)!.end, points.at(-1));
    forward(routeTangent(segments[0], 0), direction(points[0], points[1]));
    forward(routeTangent(segments.at(-1)!, 1), direction(points.at(-2)!, points.at(-1)!));
    smoothJoins(segments);
  }
});

test("duplicate bends do not suppress adjacent curves or renumber hit-tested segments", () => {
  const points = [
    { x: 0, y: 0 },
    { x: 0, y: 0 },
    { x: 50, y: 0 },
    { x: 50, y: 0 },
    { x: 50, y: 50 },
    { x: 50, y: 50 },
    { x: 90, y: 50 },
    { x: 90, y: 50 },
  ];
  const before = structuredClone(points);
  const segments = routeSegments(points, "orthogonal-rounded");
  assert.equal(curves(segments).length, 4);
  assert.deepEqual([...new Set(segments.map((segment) => segment.original!.index))], [1, 3, 5]);
  const runHit = nearestRoutePoint(segments, { x: 20, y: 0 })!;
  assert.equal(runHit.segmentIndex, 1);
  assert.equal(runHit.t, 0.4);
  for (const segment of curves(segments)) {
    const point = routePoint(segment, 0.5),
      hit = nearestRoutePoint(segments, point)!;
    assert.equal(hit.segmentIndex, segment.original!.index);
    assert.ok(hit.distance < 1e-6);
    const original = segment.original!,
      offset = direction(original.start, hit.point),
      run = direction(original.start, original.end);
    const projected = (offset.x * run.x + offset.y * run.y) / (run.x * run.x + run.y * run.y);
    assert.ok(Math.abs(hit.t - projected) < 1e-8);
  }
  assert.deepEqual(points, before);
  smoothJoins(segments);
});

function parsedPath(path: string): RouteSegment[] {
  const tokens = path.match(/[MLC]|[-+]?(?:\d*\.\d+|\d+\.?\d*)(?:e[-+]?\d+)?/gi) ?? [];
  let index = 0;
  const point = (): Point => ({ x: Number(tokens[index++]), y: Number(tokens[index++]) });
  assert.equal(tokens[index++], "M");
  let start = point();
  const segments: RouteSegment[] = [];
  while (index < tokens.length) {
    const kind = tokens[index++];
    const controls = kind === "C" ? { firstControl: point(), secondControl: point() } : {};
    assert.ok(kind === "L" || kind === "C");
    const end = point();
    segments.push({ start, end, ...controls });
    start = end;
  }
  return segments;
}

test("tiny runs retain genuine rounded turns after SVG serialization", () => {
  for (const size of [0.1, 0.00001, 1e-8, 1e-12]) {
    const points = [
      { x: 0, y: 0 },
      { x: size, y: 0 },
      { x: size, y: size },
      { x: 2 * size, y: size },
    ];
    const segments = routeSegments(points, "orthogonal-rounded");
    assert.equal(curves(segments).length, 4);
    assert.ok(segments.every((segment) => length(direction(segment.start, segment.end)) > 0));
    smoothJoins(segments);
    const serialized = parsedPath(routePath(segments));
    assert.equal(curves(serialized).length, 4);
    assert.deepEqual(serialized[0].start, points[0]);
    assert.deepEqual(serialized.at(-1)!.end, points.at(-1));
    assert.ok(
      curves(serialized).every((segment) => length(direction(segment.start, segment.end)) > 0),
    );
    for (const segment of curves(serialized)) {
      assert.ok(length(direction(segment.start, segment.firstControl!)) > 0);
      assert.ok(length(direction(segment.secondControl!, segment.end)) > 0);
    }
  }
});

test("straight runs and exact reversals add no invented cap, and explicit polyline routes stay straight", () => {
  const collinear = [
    { x: 0, y: 0 },
    { x: 20, y: 0 },
    { x: 20, y: 0 },
    { x: 40, y: 0 },
    { x: 20, y: 0 },
  ];
  assert.equal(curves(routeSegments(collinear, "orthogonal-rounded")).length, 0);
  assert.equal(
    routePath(
      routeSegments(
        [
          { x: 5, y: 5 },
          { x: 5, y: 5 },
        ],
        "orthogonal-rounded",
      ),
    ),
    "M 5,5 L 5,5",
  );
  const manual = [
    { x: 0, y: 0 },
    { x: 20, y: 10 },
    { x: 20, y: 10 },
    { x: 40, y: 10 },
  ];
  const segments = routeSegments(manual, "polyline");
  assert.equal(segments.length, manual.length - 1);
  assert.equal(curves(segments).length, 0);
  assert.equal(routePath(segments), "M 0,0 L 20,10 L 20,10 L 40,10");
  assert.deepEqual(
    segments.map((segment) => segment.end),
    manual.slice(1),
  );
});

test("SVG handoffs use the same rounding for duplicate bends and diagonal endpoint geometry", () => {
  const profile = new ProfileRegistry().get("mindmap");
  const operations: Operation[] = [
    { kind: "createEntity", entity: { id: "a", type: "topic", label: "A", properties: {} } },
    { kind: "createEntity", entity: { id: "b", type: "topic", label: "B", properties: {} } },
    {
      kind: "createRelationship",
      relationship: { id: "ab", type: "parent", sourceId: "a", targetId: "b", properties: {} },
    },
    {
      kind: "addNodeOccurrence",
      viewId: "main",
      occurrence: { id: "a", entityId: "a", x: 0, y: 0, width: 80, height: 40 },
    },
    {
      kind: "addNodeOccurrence",
      viewId: "main",
      occurrence: { id: "b", entityId: "b", x: 200, y: 80, width: 80, height: 40 },
    },
    {
      kind: "addEdgeOccurrence",
      viewId: "main",
      occurrence: {
        id: "ab",
        relationshipId: "ab",
        sourceOccurrenceId: "a",
        targetOccurrenceId: "b",
        routing: "orthogonal-rounded",
        routingPoints: [
          { x: 110, y: 20 },
          { x: 110, y: 20 },
          { x: 140, y: 45 },
          { x: 190, y: 45 },
        ],
      },
    },
  ];
  const document = applyOperations(
    createDocument({ id: "rounded", name: "Rounded", profileId: profile.id }, profile),
    profile,
    operations,
  );
  const before = structuredClone(document);
  const output = renderViewSvg(
    { document, checksum: "a".repeat(64) },
    profile,
    projectView(document, profile, "main"),
  );
  const edgePath = output.svg.match(/<path d="([^"]+)"/)?.[1];
  assert.ok(edgePath);
  assert.equal(curves(parsedPath(edgePath)).length, 6);
  assert.deepEqual(document, before);
});
