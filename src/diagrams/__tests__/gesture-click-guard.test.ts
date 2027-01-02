import assert from "node:assert/strict";
import test from "node:test";
import { GestureClickGuard } from "../client/gesture-click-guard.js";

test("ordinary pointer clicks retain native double-click activation", () => {
  const guard = new GestureClickGuard();
  guard.pointerDown();
  assert.equal(guard.suppressClick(1), false);
  guard.pointerDown();
  assert.equal(guard.suppressClick(2), false);
  assert.equal(guard.suppressDoubleClick(2), false);
});

test("dragging on the second press suppresses both its click and double-click", () => {
  const guard = new GestureClickGuard();
  guard.pointerDown();
  assert.equal(guard.suppressClick(1), false);
  guard.pointerDown();
  guard.invalidate();
  assert.equal(guard.suppressClick(2), true);
  assert.equal(guard.suppressDoubleClick(2), true);
});

test("a drag cannot become the first click of a subsequent double-click", () => {
  const guard = new GestureClickGuard();
  guard.pointerDown();
  guard.invalidate();
  assert.equal(guard.suppressClick(1), true);
  guard.pointerDown();
  assert.equal(guard.suppressClick(2), true);
  assert.equal(guard.suppressDoubleClick(2), true);
});

test("a fresh clean click sequence restores double-clicks without a cooldown", () => {
  const guard = new GestureClickGuard();
  guard.pointerDown();
  guard.invalidate();
  assert.equal(guard.suppressClick(1), true);
  guard.pointerDown();
  assert.equal(guard.suppressClick(1), false);
  guard.pointerDown();
  assert.equal(guard.suppressClick(2), false);
  assert.equal(guard.suppressDoubleClick(2), false);
});

test("cancelling a press suppresses activation even if no click was delivered first", () => {
  const guard = new GestureClickGuard();
  guard.pointerDown();
  guard.invalidate();
  assert.equal(guard.suppressDoubleClick(2), true);
  assert.equal(guard.suppressClick(1), true);
  assert.equal(guard.suppressDoubleClick(2), true);
});

test("cancellation without a delivered click does not consume the next fresh double-click", () => {
  const guard = new GestureClickGuard();
  guard.pointerDown();
  guard.invalidate();
  guard.pointerDown();
  assert.equal(guard.suppressClick(1), false);
  guard.pointerDown();
  assert.equal(guard.suppressClick(2), false);
  assert.equal(guard.suppressDoubleClick(2), false);
});

test("keyboard and programmatic activations neither inherit nor clear a dragged sequence", () => {
  const guard = new GestureClickGuard();
  guard.pointerDown();
  guard.invalidate();
  assert.equal(guard.suppressClick(0), false);
  assert.equal(guard.suppressDoubleClick(0), false);
  assert.equal(guard.suppressClick(1), true);
  guard.pointerDown();
  assert.equal(guard.suppressClick(0), false);
  assert.equal(guard.suppressClick(2), true);
  assert.equal(guard.suppressDoubleClick(2), true);
});

test("continuing native click counts remain suppressed until a new sequence starts", () => {
  const guard = new GestureClickGuard();
  guard.pointerDown();
  guard.invalidate();
  assert.equal(guard.suppressClick(1), true);
  for (const detail of [2, 3, 4]) {
    guard.pointerDown();
    assert.equal(guard.suppressClick(detail), true);
    assert.equal(guard.suppressDoubleClick(detail), true);
  }
  guard.pointerDown();
  assert.equal(guard.suppressClick(1), false);
  guard.pointerDown();
  assert.equal(guard.suppressClick(2), false);
  assert.equal(guard.suppressDoubleClick(2), false);
});
