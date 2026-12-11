import assert from "node:assert/strict";
import test from "node:test";
import {
  type GridSettings,
  moveOffset,
  nodeCenter,
  nudgeOffset,
  resizeBounds,
  snapNodePosition,
  snapPoint,
} from "../client/grid.js";
import type { Bounds, Point } from "../contracts.js";

const grid: GridSettings = { enabled: true, size: 20, visible: false };
const near = (actual: number, expected: number) =>
  assert(Math.abs(actual - expected) < 1e-9, `${actual} differs from ${expected}`);
const translated = <T extends Point>(value: T, delta: Point): T => ({
  ...value,
  x: value.x + delta.x,
  y: value.y + delta.y,
});
const onGrid = (value: number, size = grid.size) => near(value / size, Math.round(value / size));

test("node placement snaps the center of default cards instead of their top-left corner", () => {
  const original = { x: 21, y: -13, width: 172, height: 62 };
  const position = snapNodePosition(original, original, grid);
  assert.deepEqual(position, { x: 14, y: -11 });
  assert.deepEqual(nodeCenter({ ...original, ...position }), { x: 100, y: 20 });
  assert.deepEqual(original, { x: 21, y: -13, width: 172, height: 62 });
  for (const size of [10, 20, 40]) {
    const center = nodeCenter({
      ...original,
      ...snapNodePosition(original, original, { ...grid, size }),
    });
    onGrid(center.x, size);
    onGrid(center.y, size);
  }
});

test("negative coordinates and odd or fractional node dimensions keep exact center alignment", () => {
  const original = { x: -107.25, y: -37.5, width: 173, height: 63.5 };
  const position = snapNodePosition(original, original, grid);
  assert.deepEqual(position, { x: -106.5, y: -31.75 });
  assert.deepEqual(nodeCenter({ ...original, ...position }), { x: -20, y: 0 });
  assert.deepEqual(
    snapNodePosition(position, original, grid),
    position,
    "preparing a creation twice must be idempotent",
  );
  assert.deepEqual(
    snapNodePosition({ x: 53.5, y: 68.25 }, original, grid),
    { x: 53.5, y: 68.25 },
    "bounds supplied as the size must not override the new position",
  );
  assert.equal(snapNodePosition(original, original, { ...grid, enabled: false }), original);
  assert.equal(snapNodePosition(original, original), original);
  assert.deepEqual(
    snapPoint({ x: 21, y: -13 }, grid),
    { x: 20, y: -20 },
    "manual bend snapping still uses the point itself",
  );
});

test("dragging and placing a selection use one center-anchored offset for nodes and internal routes", () => {
  const selected = [
    { x: 21, y: -13, width: 172, height: 62 },
    { x: 385.5, y: 105.25, width: 31, height: 29.5 },
  ];
  const points = [
    { x: 220, y: 20 },
    { x: 220, y: 120 },
  ];
  const offset = moveOffset(nodeCenter(selected[0]), { x: 17, y: -13 }, grid);
  assert.deepEqual(offset, { x: 13, y: -18 });
  const moved = selected.map((node) => translated(node, offset));
  assert.deepEqual(nodeCenter(moved[0]), { x: 120, y: 0 });
  assert.equal(moved[1].x - moved[0].x, selected[1].x - selected[0].x);
  assert.equal(moved[1].y - moved[0].y, selected[1].y - selected[0].y);
  assert.deepEqual(
    points.map((point) => translated(point, offset)),
    [
      { x: 233, y: 2 },
      { x: 233, y: 102 },
    ],
  );
  assert.deepEqual(
    moved.map((node) => translated(node, { x: -offset.x, y: -offset.y })),
    selected,
    "undo restores exact fractional geometry",
  );
  assert.deepEqual(
    moveOffset(nodeCenter(selected[0]), { x: 1.6, y: -2.4 }),
    { x: 2, y: -2 },
    "disabled snapping keeps pixel movement",
  );
});

test("arrow nudges align the moving center axis without changing the other axis", () => {
  const node = { x: 21, y: -13, width: 172, height: 62 };
  assert.deepEqual(nudgeOffset(node, { x: 20, y: 0 }, grid), { x: 13, y: 0 });
  assert.deepEqual(nudgeOffset(node, { x: -20, y: 0 }, grid), { x: -27, y: 0 });
  assert.deepEqual(nudgeOffset(node, { x: 0, y: 20 }, grid), { x: 0, y: 22 });
  assert.deepEqual(nudgeOffset(node, { x: 0, y: -20 }, grid), { x: 0, y: -18 });
  assert.deepEqual(nudgeOffset(node, { x: 1, y: 0 }, { ...grid, enabled: false }), { x: 1, y: 0 });
});

test("side and corner resizes snap the moving center while preserving opposite edges", () => {
  const original = { x: 14, y: 9, width: 172, height: 62 };
  for (const side of [
    "left",
    "right",
    "top",
    "bottom",
    "top-left",
    "top-right",
    "bottom-left",
    "bottom-right",
  ]) {
    const result = resizeBounds(
      original,
      side,
      { x: side.includes("left") ? -37 : 37, y: side.includes("top") ? -27 : 27 },
      false,
      false,
      grid,
    );
    const center = nodeCenter(result);
    onGrid(center.x);
    onGrid(center.y);
    if (side.includes("left")) near(result.x + result.width, original.x + original.width);
    else near(result.x, original.x);
    if (side.includes("top")) near(result.y + result.height, original.y + original.height);
    else near(result.y, original.y);
    if (!side.includes("left") && !side.includes("right"))
      assert.equal(result.width, original.width);
    if (!side.includes("top") && !side.includes("bottom"))
      assert.equal(result.height, original.height);
  }
});

test("resize quantization enforces minimum size with negative and fractional bounds", () => {
  const original = { x: -106.5, y: -31.75, width: 173, height: 63.5 };
  for (const side of ["top-left", "bottom-right"]) {
    const result = resizeBounds(
      original,
      side,
      { x: side === "top-left" ? 1000 : -1000, y: side === "top-left" ? 1000 : -1000 },
      false,
      false,
      grid,
    );
    assert(result.width >= 24 && result.height >= 24);
    assert(result.width <= original.width && result.height <= original.height);
    const center = nodeCenter(result);
    onGrid(center.x);
    onGrid(center.y);
    if (side === "top-left") {
      near(result.x + result.width, original.x + original.width);
      near(result.y + result.height, original.y + original.height);
    } else {
      near(result.x, original.x);
      near(result.y, original.y);
    }
  }
  const small = { x: -3, y: 7, width: 10, height: 12 };
  const result = resizeBounds(small, "bottom-right", { x: -100, y: -100 }, false, false, grid);
  assert(result.width >= small.width && result.height >= small.height);
});

test("Shift keeps the aspect ratio and dominant center snap; Alt keeps the existing center", () => {
  const original: Bounds = { x: 14, y: 9, width: 172, height: 62 };
  const aspect = resizeBounds(original, "bottom-right", { x: 80, y: 10 }, true, false, grid);
  near(aspect.width / aspect.height, original.width / original.height);
  near(aspect.x, original.x);
  near(aspect.y, original.y);
  onGrid(nodeCenter(aspect).x);
  for (const centered of [original, { ...original, x: 17.25, y: -25.5 }]) {
    for (const keepAspect of [false, true]) {
      const result = resizeBounds(centered, "top-left", { x: -37, y: -27 }, keepAspect, true, grid);
      near(nodeCenter(result).x, nodeCenter(centered).x);
      near(nodeCenter(result).y, nodeCenter(centered).y);
      if (keepAspect) near(result.width / result.height, centered.width / centered.height);
    }
  }
  const unsnapped = resizeBounds(original, "bottom-right", { x: 17, y: -13 }, false, false);
  assert.deepEqual(unsnapped, { ...original, width: 189, height: 49 });
});
