import assert from "node:assert/strict";
import test from "node:test";
import { GestureFrame } from "../client/gesture-frame.js";
import { RouteBoundsCache, routePathBounds } from "../client/route-bounds.js";
import { routePath, routeSegments } from "../client/routing.js";
import type { Bounds } from "../contracts.js";

const encloses = (box: Bounds, item: Bounds): boolean =>
  item.x >= box.x &&
  item.y >= box.y &&
  item.x + item.width <= box.x + box.width &&
  item.y + item.height <= box.y + box.height;
const close = (actual: number, expected: number, tolerance = 1e-10): void => {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `${actual} should be within ${tolerance} of ${expected}`,
  );
};

test("marquee path bounds include every line and retain zero-length routes", () => {
  assert.deepEqual(routePathBounds("M -4,8 L 10,-12 L 10,-12 L 3,16"), {
    x: -4,
    y: -12,
    width: 14,
    height: 28,
  });
  assert.deepEqual(routePathBounds("M 7,9 L 7,9"), { x: 7, y: 9, width: 0, height: 0 });
  assert.equal(routePathBounds(""), undefined);
  assert.equal(routePathBounds("M 7,9"), undefined);
  assert.equal(routePathBounds("M 0,0 C 10,10"), undefined);
  for (const malformed of [
    "M 0,0 Q 5,5",
    "M 0,0 Q 5,5 10",
    "M 0,0 Q 5,5 10,1e999",
    "M 0,0 Q 5,,5 10,10",
    "M 0,0 Q 5,5 10,10!",
  ]) {
    assert.equal(routePathBounds(malformed), undefined);
  }
});

test("marquee uses the actual quadratic extrema on both axes and supports mixed commands", () => {
  const bounds = routePathBounds("M 0,0 Q -40,60 40,20");
  assert.ok(bounds);
  close(bounds.x, -40 / 3);
  close(bounds.y, 0);
  close(bounds.width, 160 / 3);
  close(bounds.height, 36);
  assert.deepEqual(routePathBounds("M 0,0 Q 0,100 100,0 L 100,-10 C 100,-50 200,-50 200,-10"), {
    x: 0,
    y: -40,
    width: 200,
    height: 90,
  });
});

test("smooth bounds follow serialized controls rather than the original subpixel coordinates", () => {
  const path = routePath(
    routeSegments(
      [
        { x: 0.00049, y: 0.00049 },
        { x: 0.00049, y: 2.12349 },
        { x: 1.23456, y: 0.00049 },
      ],
      "smooth",
    ),
  );
  assert.deepEqual(routePathBounds(path), { x: 0, y: 0, width: 1.235, height: 1.0615 });
});

test("marquee uses cubic extrema instead of endpoints or the control hull", () => {
  const bounds = routePathBounds("M 0,0 C 0,100 100,100 100,0")!;
  assert.deepEqual(bounds, { x: 0, y: 0, width: 100, height: 75 });
  assert.equal(
    encloses({ x: 0, y: 0, width: 100, height: 75 }, bounds),
    true,
    "a box containing the visible curve need not contain its control points",
  );
  assert.equal(
    encloses({ x: 0, y: 0, width: 100, height: 74.99 }, bounds),
    false,
    "containing both endpoints does not contain a bulging curve",
  );
});

test("both interior extrema and both coordinate axes contribute to spline bounds", () => {
  const amplitude = (100 * Math.sqrt(3)) / 6;
  const vertical = routePathBounds("M 0,0 C 0,100 100,-100 100,0")!;
  close(vertical.x, 0);
  close(vertical.y, -amplitude);
  close(vertical.width, 100);
  close(vertical.height, 2 * amplitude);
  const horizontal = routePathBounds("M 0,0 C 100,0 -100,100 0,100")!;
  close(horizontal.x, -amplitude);
  close(horizontal.y, 0);
  close(horizontal.width, 2 * amplitude);
  close(horizontal.height, 100);
  const loop = routePathBounds("M 10,10 C 60,-30 60,50 10,10")!;
  close(loop.x, 10);
  close(loop.width, 37.5);
  close(loop.y, 10 - (40 * Math.sqrt(3)) / 6);
  close(loop.height, (40 * Math.sqrt(3)) / 3);
});

test("bounds match serialized precision for smooth and tiny rounded routes", () => {
  const rounded = routePath(
    routeSegments(
      [
        { x: 0.00049, y: 0.00049 },
        { x: 1.23456, y: 2.34567 },
      ],
      "polyline",
    ),
  );
  assert.equal(rounded, "M 0,0 L 1.235,2.346");
  assert.deepEqual(routePathBounds(rounded), { x: 0, y: 0, width: 1.235, height: 2.346 });
  const tiny = routePathBounds("M 0,0 C 1e-12,3e-12 2e-12,3e-12 3e-12,0")!;
  close(tiny.width, 3e-12, 1e-26);
  close(tiny.height, 2.25e-12, 1e-26);
  for (const size of [100, 0.1, 1e-8, 1e-12]) {
    const path = routePath(
      routeSegments(
        [
          { x: 0, y: 0 },
          { x: size, y: 0 },
          { x: size, y: size },
        ],
        "orthogonal-rounded",
      ),
    );
    const bounds = routePathBounds(path)!;
    close(bounds.x, 0);
    close(bounds.y, 0);
    close(bounds.width, size, size * 1e-12);
    close(bounds.height, size, size * 1e-12);
  }
});

test("bounds cache invalidates moved endpoints, bends and routing without retaining old versions", () => {
  const cache = new RouteBoundsCache(),
    edge = {};
  const first = cache.get(edge, "M 0,0 L 100,0");
  assert.equal(cache.get(edge, "M 0,0 L 100,0"), first);
  const changed = cache.get(edge, "M 0,0 C 0,100 100,100 100,0");
  assert.notEqual(changed, first);
  assert.deepEqual(changed, { x: 0, y: 0, width: 100, height: 75 });
  assert.equal(
    cache.get(edge, ""),
    undefined,
    "a removed route must not leave selectable old bounds",
  );
  assert.deepEqual(cache.get(edge, "M 10,20 L 110,20"), { x: 10, y: 20, width: 100, height: 0 });
});

function frameFixture() {
  const callbacks = new Map<number, FrameRequestCallback>();
  const painted: number[] = [];
  let id = 0;
  const frames = new GestureFrame<number>(
    (value) => painted.push(value),
    (callback) => {
      callbacks.set(++id, callback);
      return id;
    },
    (frame) => {
      callbacks.delete(frame);
    },
  );
  const tick = () => {
    const pending = [...callbacks.values()];
    callbacks.clear();
    for (const callback of pending) callback(0);
  };
  return { frames, callbacks, painted, tick };
}

test("pointer previews keep the newest position and schedule at most one callback per frame", () => {
  const { frames, callbacks, painted, tick } = frameFixture();
  for (let point = 0; point < 200; point++) frames.schedule(point);
  assert.equal(callbacks.size, 1);
  assert.deepEqual(painted, []);
  tick();
  assert.deepEqual(painted, [199]);
  frames.schedule(200);
  tick();
  assert.deepEqual(painted, [199, 200]);
});

test("release paints final coordinates synchronously and does not replay an older preview", () => {
  const { frames, callbacks, painted, tick } = frameFixture();
  frames.schedule(10);
  frames.schedule(20);
  frames.flush(35);
  assert.equal(callbacks.size, 0);
  assert.deepEqual(painted, [35]);
  tick();
  assert.deepEqual(painted, [35]);
  frames.flush(40);
  assert.deepEqual(painted, [35, 40], "release is final even without an intervening move");
});

test("cancel/dispose drops queued pointer work and a subsequent gesture starts cleanly", () => {
  const { frames, callbacks, painted, tick } = frameFixture();
  frames.schedule(10);
  frames.cancel();
  assert.equal(callbacks.size, 0);
  tick();
  assert.deepEqual(painted, []);
  frames.schedule(50);
  tick();
  assert.deepEqual(painted, [50]);
});
