import assert from "node:assert/strict";
import { test } from "node:test";
import { distributeSelection } from "../selection-distribution.js";

const node = (id: string, x: number, width = 20) => ({ id, x, y: 0, width, height: 20 });
const bounds = (x: number, width = 20) => ({ x, y: 0, width, height: 20 });

test("a thin horizontal selection expands right just enough for minimum gaps", () => {
  const selection = [node("c", 20), node("a", 10, 40), node("b", 15, 30)];

  const result = distributeSelection(selection, "x", 17);

  assert.deepEqual(result, {
    kind: "distributed",
    bounds: new Map([
      ["b", bounds(67, 30)],
      ["c", bounds(114)],
    ]),
  });
});

test("vertical distribution expands down even when the old average gap is positive", () => {
  const a = { id: "a", x: 7, y: -20, width: 15, height: 15 };
  const b = { id: "b", x: 9, y: 0, width: 25, height: 25 };
  const c = { id: "c", x: 11, y: 30, width: 35, height: 35 };

  const result = distributeSelection([a, b, c], "y", 12.5);

  assert.deepEqual(result, {
    kind: "distributed",
    bounds: new Map([
      ["b", { x: 9, y: 7.5, width: 25, height: 25 }],
      ["c", { x: 11, y: 45, width: 35, height: 35 }],
    ]),
  });
});

test("generous spacing is redistributed without changing the outer bounds", () => {
  const selection = [node("a", 10), node("b", 70, 40), node("c", 190, 30)];

  const result = distributeSelection(selection, "x", 24);

  assert.deepEqual(result, { kind: "distributed", bounds: new Map([["b", bounds(90, 40)]]) });
});

test("a wide earlier node can define the feasible original outer edge", () => {
  const selection = [node("a", 0), node("b", 60, 150), node("c", 80, 10)];

  const result = distributeSelection(selection, "x", 10);

  assert.deepEqual(result, {
    kind: "distributed",
    bounds: new Map([
      ["b", bounds(35, 150)],
      ["c", bounds(200, 10)],
    ]),
  });
});

test("distribution works around a pin and expands only the unpinned end", () => {
  const selection = [
    node("a", 0),
    node("b", 30),
    { ...node("pinned", 100), pinned: true },
    node("c", 110),
  ];

  const result = distributeSelection(selection, "x", 15);

  assert.deepEqual(result, {
    kind: "distributed",
    bounds: new Map([
      ["b", bounds(50)],
      ["c", bounds(135)],
    ]),
  });
});

test("overfull space between pinned nodes rejects the whole plan", () => {
  const selection = [
    { ...node("a", 0), pinned: true },
    node("b", 20),
    { ...node("c", 50), pinned: true },
    node("d", 150),
  ];

  const result = distributeSelection(selection, "x", 10);

  assert.deepEqual(result, { kind: "pinned-conflict" });
});

test("a pinned bottom node prevents vertical expansion", () => {
  const selection = [
    node("a", 0),
    { ...node("b", 0), y: 20 },
    { ...node("c", 0), y: 50, pinned: true },
  ];

  const result = distributeSelection(selection, "y", 10);

  assert.deepEqual(result, { kind: "pinned-conflict" });
});

test("fractional gaps stay at or above the configured minimum", () => {
  const selection = [node("a", 100), node("b", 101), node("c", 102)];
  const minimumGap = 10.1;

  const result = distributeSelection(selection, "x", minimumGap);

  assert.equal(result.kind, "distributed");
  const [a, b, c] = selection.map(({ id, ...original }) => result.bounds.get(id) ?? original);
  assert.ok(b.x - (a.x + a.width) >= minimumGap);
  assert.ok(c.x - (b.x + b.width) >= minimumGap);
});

test("a pin at the first representable fractional gap does not block distribution", () => {
  const selection = [
    node("a", 200),
    { ...node("b", 230.10000000000002), pinned: true },
    node("c", 320),
  ];

  const result = distributeSelection(selection, "x", 10.1);

  assert.deepEqual(result, { kind: "distributed", bounds: new Map() });
});

test("an evenly spaced selection produces no bounds changes", () => {
  const selection = [node("a", -20, 10), { ...node("b", 5, 10), pinned: true }, node("c", 30, 10)];

  const result = distributeSelection(selection, "x", 15);

  assert.deepEqual(result, { kind: "distributed", bounds: new Map() });
});

test("a two-node selection produces no bounds changes", () => {
  const selection = [node("a", 0), node("b", 0, 30)];

  const result = distributeSelection(selection, "y", 24);

  assert.deepEqual(result, { kind: "distributed", bounds: new Map() });
});
