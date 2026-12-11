import assert from "node:assert/strict";
import test from "node:test";
import { routePoint, routeSegments, routeTangent } from "../client/routing.js";
import type { Point } from "../contracts.js";
import { curveCaptionAnchor, nearestCurveCaptionAnchor } from "../edge-caption-curve.js";

const smoothPoints = [
  { x: 0, y: 0 },
  { x: 80, y: 0 },
  { x: 80, y: 120 },
  { x: 180, y: 120 },
];

function closePoint(actual: Point, expected: Point, tolerance = 1e-5) {
  const difference = Math.hypot(actual.x - expected.x, actual.y - expected.y);
  assert.ok(
    difference < tolerance,
    `expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`,
  );
}

test("a midpoint quadratic stores arc progress in each authored run", () => {
  // Reference ratios use the arc lengths on either side of t = 0.5, not the authored chords.
  const cases = [
    { point: { x: 40.8, y: 5.4 }, segment: 0, ratio: 0.657056 },
    { point: { x: 60, y: 15 }, segment: 0, ratio: 1 },
    { point: { x: 72.8, y: 29.4 }, segment: 1, ratio: 0.184254 },
    { point: { x: 84, y: 81.6 }, segment: 1, ratio: 0.696157 },
  ];
  for (const { point, segment, ratio } of cases) {
    const hit = nearestCurveCaptionAnchor(smoothPoints, "smooth", point);
    assert.ok(hit);
    assert.equal(hit.segment, segment);
    assert.ok(
      Math.abs(hit.ratio - ratio) < 0.0003,
      `expected arc ratio ${ratio}, got ${hit.ratio}`,
    );
    closePoint(hit.point, point);
    const saved = { segment: hit.segment, ratio: hit.ratio };
    const reread = curveCaptionAnchor(smoothPoints, "smooth", saved);
    assert.ok(reread);
    closePoint(reread.point, hit.point, 1e-9);
    closePoint(reread.tangent, hit.tangent, 1e-9);
  }
});

test("projecting past a Q midpoint does not stick to the previous run within the tie window", () => {
  const target = { x: 60.792, y: 15.606 };
  const hit = nearestCurveCaptionAnchor(smoothPoints, "smooth", target, {
    previous: { segment: 0, ratio: 1 },
    tieDistance: 2,
  });
  assert.ok(hit);
  assert.equal(hit.segment, 1);
  closePoint(hit.point, target);
});

test("a saved smooth ratio positions the caption inside the second piece of an interior run", () => {
  const saved = { segment: 1, ratio: 0.696157 };
  const anchor = curveCaptionAnchor(smoothPoints, "smooth", saved);
  assert.ok(anchor);
  assert.ok(Math.hypot(anchor.point.x - 84, anchor.point.y - 81.6) < 0.003);
  assert.ok(anchor.tangent.x > 0 && anchor.tangent.y > 0);
});

test("the rounded cubic and its adjoining straight share an authored run", () => {
  const points = [
    { x: 0, y: 0 },
    { x: 40, y: 0 },
    { x: 40, y: 40 },
  ];
  const pieces = routeSegments(points, "orthogonal-rounded");
  const incoming = pieces.find((piece) => piece.secondControl && piece.original?.index === 0);
  assert.ok(incoming);
  const target = routePoint(incoming, 0.57);
  const hit = nearestCurveCaptionAnchor(points, "orthogonal-rounded", target);
  assert.ok(hit);
  assert.equal(hit.segment, 0);
  assert.ok(hit.ratio > 0.9 && hit.ratio < 0.92, `unexpected arc ratio ${hit.ratio}`);
  closePoint(hit.point, target);
  closePoint(hit.tangent, routeTangent(incoming, 0.57));
  const saved = { segment: hit.segment, ratio: hit.ratio };
  const reread = curveCaptionAnchor(points, "orthogonal-rounded", saved);
  assert.ok(reread);
  closePoint(reread.point, hit.point, 1e-9);
});

test("linear projection preserves authored indices, endpoints, and offset along the run", () => {
  const points = [
    { x: 0, y: 0 },
    { x: 100, y: 0 },
    { x: 100, y: 100 },
  ] as const;
  for (const [target, expected] of [
    [
      { x: -10, y: 4 },
      { point: points[0], tangent: { x: 100, y: 0 }, segment: 0, ratio: 0 },
    ],
    [
      { x: 104, y: 25 },
      { point: { x: 100, y: 25 }, tangent: { x: 0, y: 100 }, segment: 1, ratio: 0.25 },
    ],
    [
      { x: 104, y: 110 },
      { point: points[2], tangent: { x: 0, y: 100 }, segment: 1, ratio: 1 },
    ],
  ] as const) {
    const hit = nearestCurveCaptionAnchor(points, "polyline", target);
    assert.deepEqual(hit, expected);
    const anchor = curveCaptionAnchor(points, "polyline", {
      segment: expected.segment,
      ratio: expected.ratio,
    });
    assert.deepEqual(anchor, { point: expected.point, tangent: expected.tangent });
  }
});

test("the prior placement breaks a crossing tie but cannot override a closer branch outside the window", () => {
  const points = [
    { x: 0, y: 0 },
    { x: 100, y: 100 },
    { x: 0, y: 100 },
    { x: 100, y: 0 },
  ];
  const previous = { segment: 2, ratio: 0.4 };
  const crossing = { x: 50, y: 50 };
  assert.equal(nearestCurveCaptionAnchor(points, "polyline", crossing)?.segment, 0);
  assert.equal(nearestCurveCaptionAnchor(points, "polyline", crossing, { previous })?.segment, 2);
  const options = { previous, tieDistance: 2 };
  assert.equal(
    nearestCurveCaptionAnchor(points, "polyline", { x: 51, y: 51 }, options)?.segment,
    2,
  );
  assert.equal(
    nearestCurveCaptionAnchor(points, "polyline", { x: 55, y: 55 }, options)?.segment,
    0,
  );
});

test("tie-breaking compares distance travelled rather than differences in run indices and ratios", () => {
  const points = [
    { x: 0, y: 0 },
    { x: 100, y: 0 },
    { x: 100, y: 100 },
    { x: 0, y: 0 },
  ];
  const target = { x: 0, y: 0 };
  const hit = nearestCurveCaptionAnchor(points, "polyline", target, {
    previous: { segment: 1, ratio: 0.6 },
  });
  assert.equal(hit?.segment, 0);
});

test("both passes of a reversal inside one Q half are eligible tie candidates", () => {
  const points = [
    { x: 0, y: 0 },
    { x: 120, y: 0 },
    { x: 40, y: 0 },
  ];
  // Both passes lie close to the turnaround (x = 72), within a single sample interval.
  const target = { x: 71.999992, y: 0 };
  for (const [prior, sign] of [
    [0.03, 1],
    [0.85, -1],
  ] as const) {
    const hit = nearestCurveCaptionAnchor(points, "smooth", target, {
      previous: { segment: 1, ratio: prior },
    });
    assert.ok(hit);
    assert.equal(hit.segment, 1);
    assert.equal(Math.sign(hit.tangent.x), sign);
    closePoint(hit.point, target);
  }
});

test("an exact midpoint turnaround has a usable tangent from its incoming side", () => {
  const points = [
    { x: 0, y: 0 },
    { x: 100, y: 0 },
    { x: 0, y: 0 },
  ];
  const hit = nearestCurveCaptionAnchor(points, "smooth", { x: 50, y: 0 });
  assert.ok(hit);
  assert.equal(hit.segment, 0);
  assert.equal(hit.ratio, 1);
  assert.ok(Number.isFinite(hit.tangent.x) && hit.tangent.x > 0);
  assert.equal(hit.tangent.y, 0);
  assert.deepEqual(curveCaptionAnchor(points, "smooth", hit), {
    point: hit.point,
    tangent: hit.tangent,
  });
});

test("a turnaround within a run keeps its tangent when the saved ratio is reread", () => {
  const points = [
    { x: 0, y: 0 },
    { x: 120, y: 0 },
    { x: 40, y: 0 },
  ];
  const hit = nearestCurveCaptionAnchor(points, "smooth", { x: 72, y: 0 });
  assert.ok(hit);
  assert.equal(hit.segment, 1);
  const saved = { segment: hit.segment, ratio: hit.ratio };
  const reread = curveCaptionAnchor(points, "smooth", saved);
  assert.ok(reread);
  closePoint(reread.point, hit.point, 1e-9);
  closePoint(reread.tangent, hit.tangent, 1e-9);
  assert.ok(reread.tangent.x > 0);
});

test("repeated authored points create no visible runs and do not renumber later ones", () => {
  const origin = { x: 0, y: 0 };
  const bend = { x: 80, y: 0 };
  const end = { x: 80, y: 120 };
  const points = Object.freeze(
    [origin, origin, bend, bend, end].map((point) => Object.freeze(point)),
  );
  for (const routing of ["smooth", "orthogonal-rounded", "polyline"] as const) {
    assert.equal(curveCaptionAnchor(points, routing, { segment: 0, ratio: 0.5 }), undefined);
    assert.equal(curveCaptionAnchor(points, routing, { segment: 2, ratio: 0.5 }), undefined);
    const hit = nearestCurveCaptionAnchor(points, routing, end);
    assert.ok(hit);
    assert.equal(hit.segment, 3);
    assert.equal(hit.ratio, 1);
    closePoint(hit.point, end);
  }
});

test("an empty or wholly degenerate route returns no visible anchor", () => {
  const origin = { x: 0, y: 0 };
  for (const points of [[], [origin], [origin, origin, origin]]) {
    for (const routing of ["smooth", "orthogonal-rounded", "polyline"] as const) {
      assert.equal(nearestCurveCaptionAnchor(points, routing, origin), undefined);
      assert.equal(curveCaptionAnchor(points, routing, { segment: 0, ratio: 0.5 }), undefined);
    }
  }
});
