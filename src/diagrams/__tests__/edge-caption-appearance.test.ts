import assert from "node:assert/strict";
import test from "node:test";
import * as gestures from "../client/label-gesture.js";
import { routePoint, routeSegments, routeTangent } from "../client/routing.js";
import type { Point } from "../contracts.js";
import { curveCaptionAnchor } from "../edge-caption-curve.js";
import { routeCaption } from "../edge-labels.js";

const diagonal = [
  { x: 20, y: 20 },
  { x: 120, y: 90 },
];
const corner = [diagonal[0], { x: 120, y: 20 }, diagonal[1]];
const appearance = { alignment: "tangent", background: "box" } as const;

test("a multiline Q caption rotates at the actual curve midpoint without changing its baseline", () => {
  const plain = routeCaption("First\nSecond", corner, { routing: "smooth" });
  const styled = routeCaption("First\nSecond", corner, { routing: "smooth", appearance });
  assert(plain && styled?.box);
  assert.deepEqual([styled.x, styled.y, styled.lines], [plain.x, plain.y, plain.lines]);
  assert.equal(plain.transform, undefined);
  assert.equal(plain.box, undefined);
  const tangent = routeTangent(routeSegments(corner, "smooth")[0], 0.5);
  assert.equal(styled.angle, (Math.atan2(tangent.y, tangent.x) * 180) / Math.PI);
  assert(styled.bounds.height > styled.box.height);
});

test("legacy placement orientation ignores its signed offset and uses the displayed C corner", () => {
  const atCorner = { segment: 0, ratio: 1, offset: -100 };
  const one = routeCaption("Caption", corner, {
    routing: "orthogonal-rounded",
    placement: atCorner,
    appearance,
  });
  const other = routeCaption("Caption", corner, {
    routing: "orthogonal-rounded",
    placement: { ...atCorner, offset: 100 },
    appearance,
  });
  assert(one && other);
  assert(Math.abs(one.angle - 45) < 1e-9);
  assert.equal(one.angle, other.angle);
  assert.notEqual(one.y, other.y);
});

test("reversing a vertical line produces the same readable angle; a collapsed edge stays horizontal", () => {
  const points = [
    { x: 20, y: 30 },
    { x: 20, y: -20 },
  ];
  const get = (p: typeof points) => routeCaption("Label", p, { routing: "polyline", appearance });
  assert.equal(get(points)?.angle, 90);
  assert.equal(get([...points].reverse())?.angle, 90);
  assert.equal(get([points[0], points[0]])?.angle, 0);
});

test("Alt wins over the platform slide modifier, and ordinary primary drag stays free", () => {
  const { captionDragMode } = gestures;
  assert.equal(typeof captionDragMode, "function");
  assert.equal(captionDragMode({ altKey: false, ctrlKey: true, metaKey: false }, false), "slide");
  assert.equal(captionDragMode({ altKey: false, ctrlKey: false, metaKey: true }, true), "slide");
  assert.equal(captionDragMode({ altKey: true, ctrlKey: true, metaKey: true }, true), "connect");
  assert.equal(captionDragMode({ altKey: false, ctrlKey: false, metaKey: false }, false), "free");
});

test("sliding across a bend keeps the signed offset and the saved placement reproduces the caption", () => {
  const { beginCaptionSlide, slideCaption } = gestures;
  assert.equal(typeof beginCaptionSlide, "function");
  const state = beginCaptionSlide(
    corner,
    { routing: "polyline", placement: { segment: 0, ratio: 0.8, offset: -12 } },
    { x: 100, y: 8 },
  );
  assert(state);
  const moved = slideCaption(state, { x: 22, y: 35 });
  assert(moved);
  assert.equal(moved.basis, "curve");
  assert.equal(moved.segment, 1);
  assert.equal(moved.ratio, 0.5);
  assert.equal(moved.offset, -12);
  const ghost = routeCaption("Label", corner, {
    routing: "polyline",
    placement: moved,
    appearance,
  });
  assert(ghost);
  assert.deepEqual([ghost.x, ghost.y, ghost.angle], [132, 55, 90]);
});

test("a slide at a self-crossing keeps the branch that held the caption", () => {
  const { beginCaptionSlide, slideCaption } = gestures;
  assert.equal(typeof beginCaptionSlide, "function");
  const points = [
    { x: 0, y: 0 },
    { x: 100, y: 100 },
    { x: 0, y: 100 },
    { x: 100, y: 0 },
  ];
  const state = beginCaptionSlide(
    points,
    { routing: "polyline", placement: { segment: 2, ratio: 0.4, offset: 0 } },
    { x: 40, y: 60 },
  );
  assert(state);
  assert.equal(slideCaption(state, { x: 10, y: -10 })?.segment, 2);
});

const captionCenter = ({ bounds }: NonNullable<ReturnType<typeof routeCaption>>): Point => ({
  x: bounds.x + bounds.width / 2,
  y: bounds.y + bounds.height / 2,
});

function nearPoint(actual: Point, expected: Point): void {
  assert(
    Math.hypot(actual.x - expected.x, actual.y - expected.y) < 0.0001,
    `${JSON.stringify(actual)} is not near ${JSON.stringify(expected)}`,
  );
}

test("zero Smooth curve offset puts the visual center on the curve regardless of caption styling", () => {
  const placement = { segment: 0, ratio: 0.5, offset: 0, basis: "curve" } as const;
  const anchor = curveCaptionAnchor(corner, "smooth", placement);
  assert(anchor);
  for (const label of ["Single", "First\nSecond\nThird"]) {
    for (const style of [undefined, appearance]) {
      const caption = routeCaption(label, corner, {
        routing: "smooth",
        placement,
        appearance: style,
      });
      assert(caption);
      nearPoint(captionCenter(caption), anchor.point);
    }
  }
});

test("Smooth offsets keep the same signed normal distance when a bend changes tangent", () => {
  const placement = { segment: 0, ratio: 0.5, offset: -32, basis: "curve" } as const;
  const angles = [corner, [corner[0], { x: 15, y: 105 }, corner[2]]].map((points) => {
    const anchor = curveCaptionAnchor(points, "smooth", placement);
    const caption = routeCaption("First\nSecond", points, {
      routing: "smooth",
      placement,
      appearance,
    });
    assert(anchor && caption);
    const angle = Math.atan2(anchor.tangent.y, anchor.tangent.x);
    nearPoint(captionCenter(caption), {
      x: anchor.point.x + Math.sin(angle) * 32,
      y: anchor.point.y - Math.cos(angle) * 32,
    });
    return caption.angle;
  });
  assert.notEqual(angles[0], angles[1]);
});

test("free Smooth placement projects the caption center onto the visible curve and round-trips", () => {
  const segment = routeSegments(corner, "smooth")[0];
  const point = routePoint(segment, 0.6);
  const { x, y } = routeTangent(segment, 0.6);
  const angle = Math.atan2(y, x);
  const center = { x: point.x - Math.sin(angle) * 12, y: point.y + Math.cos(angle) * 12 };
  const placement = gestures.draggedLabelPlacement(corner, center, "smooth");
  assert(placement);
  assert.equal(placement.basis, "curve");
  assert(Math.abs(placement.offset - 12) < 0.0001);
  const reopened = routeCaption("Caption\nwith detail", corner, {
    routing: "smooth",
    placement,
    appearance,
  });
  assert(reopened);
  nearPoint(captionCenter(reopened), center);
});

test("unchanged Smooth captions without a curve basis still use the saved chord baseline", () => {
  const placement = { segment: 0, ratio: 0.6, offset: 12 };
  const caption = routeCaption("First\nSecond", corner, {
    routing: "smooth",
    placement,
    appearance,
  });
  assert(caption);
  assert.deepEqual({ x: caption.x, y: caption.y }, { x: 80, y: 18 });
});

test("Smooth slide preserves curve offset and converts the legacy visual center without a jump", () => {
  const label = "First\nSecond";
  const legacy = { segment: 0, ratio: 0.6, offset: 12 };
  const original = routeCaption(label, corner, {
    routing: "smooth",
    placement: legacy,
    appearance,
  });
  assert(original);
  const origin = captionCenter(original);
  const state = gestures.beginCaptionSlide(
    corner,
    { routing: "smooth", placement: legacy },
    origin,
  );
  assert(state);
  const placement = gestures.slideCaption(state, { x: 0, y: 0 });
  assert(placement);
  const converted = routeCaption(label, corner, { routing: "smooth", placement, appearance });
  assert(converted);
  nearPoint(captionCenter(converted), origin);

  const reloaded = gestures.beginCaptionSlide(corner, { routing: "smooth", placement }, origin);
  assert(reloaded);
  const moved = gestures.slideCaption(reloaded, { x: 26, y: 18 });
  assert(moved);
  assert(moved.segment !== placement.segment || moved.ratio !== placement.ratio);
  assert.equal(moved.offset, placement.offset);
});
