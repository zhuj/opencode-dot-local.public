import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_FORCE_LAYOUT_OPTIONS,
  FORCE_SETTLING_HEAT_FLOOR,
  FORCE_SETTLING_MAX_TICKS,
  FORCE_SETTLING_REHEAT_ALPHA,
  FORCE_SETTLING_STABLE_TICKS,
  type ForceLayoutGraph,
  type ForceLayoutOptions,
  ForceLayoutSimulation,
  forceLayoutOptions,
} from "../force-layout.js";

const graph: ForceLayoutGraph = {
  nodes: [{ id: "moving", x: 1000, y: 0, width: 20, height: 20 }],
  edges: [],
};
const settings: Partial<ForceLayoutOptions> = {
  centerForce: 0.01,
  repelForce: 0,
  linkForce: 0,
  collisionStrength: 0,
  cooling: 0.3,
  maxTicks: 20,
};
const settle = (simulation: ForceLayoutSimulation, limit = 10_000) => {
  while (!simulation.stats.settled && simulation.stats.ticks < limit) simulation.tick(24);
  assert(simulation.stats.settled, `simulation still active at tick ${simulation.stats.ticks}`);
  return simulation.stats;
};
const omitTime = (stats: ReturnType<ForceLayoutSimulation["tick"]>) => {
  const { tickMs: _, ...rest } = stats;
  return rest;
};

test("keep settling is opt-in and ordinary cooling retains its exact heat schedule and tick limit", () => {
  assert.equal(DEFAULT_FORCE_LAYOUT_OPTIONS.keepSettling, false);
  assert.equal(forceLayoutOptions({ keepSettling: true }).keepSettling, true);
  assert.equal(
    forceLayoutOptions({}, forceLayoutOptions({ keepSettling: true })).keepSettling,
    true,
  );
  assert.equal(
    forceLayoutOptions({ keepSettling: "yes" as unknown as boolean }).keepSettling,
    false,
  );
  const implicit = new ForceLayoutSimulation(graph, settings),
    explicit = new ForceLayoutSimulation(graph, { ...settings, keepSettling: false });
  implicit.tick(20);
  explicit.tick(20);
  assert.deepEqual(implicit.positions(), explicit.positions());
  assert.deepEqual(omitTime(implicit.stats), omitTime(explicit.stats));
  assert.equal(implicit.stats.ticks, 20);
  assert(Math.abs(implicit.stats.alpha - 0.7 ** 20) < 1e-12);
  assert.equal(implicit.stats.settleReason, "tick-limit");
  assert.equal(implicit.stats.reheatCount, 0);
});

test("continuous settling gently reheats meaningful motion past ordinary exhaustion and finishes at useful heat", () => {
  const simulation = new ForceLayoutSimulation(graph, { ...settings, keepSettling: true });
  simulation.tick(20);
  assert(!simulation.stats.settled);
  assert(simulation.stats.reheatCount > 0);
  assert.equal(simulation.stats.phase, "settling");
  assert(simulation.stats.maxDisplacement > 0.1);
  let previousPulses = simulation.stats.reheatCount;
  while (!simulation.stats.settled && simulation.stats.ticks < 2000) {
    simulation.tick();
    assert(simulation.stats.alpha >= FORCE_SETTLING_HEAT_FLOOR);
    if (simulation.stats.reheatCount > previousPulses)
      assert(simulation.stats.alpha <= FORCE_SETTLING_REHEAT_ALPHA);
    previousPulses = simulation.stats.reheatCount;
  }
  assert.equal(simulation.stats.settleReason, "stable");
  assert.equal(simulation.stats.phase, "settled");
  assert.equal(simulation.stats.stableWindowTicks, FORCE_SETTLING_STABLE_TICKS);
  assert(Math.abs(simulation.positions()[0] + 10) < 2);
  assert.equal(simulation.options.keepSettling, true, "stable mode remains armed");
  const final = omitTime(simulation.stats),
    positions = simulation.positions();
  simulation.tick(1000);
  assert.deepEqual(omitTime(simulation.stats), final);
  assert.deepEqual(simulation.positions(), positions);
});

test("settling is deterministic across tick batch sizes and independent simulation instances", () => {
  const one = new ForceLayoutSimulation(graph, { ...settings, keepSettling: true });
  const batched = new ForceLayoutSimulation(graph, { ...settings, keepSettling: true });
  while (!one.stats.settled && one.stats.ticks < 2000) one.tick();
  settle(batched);
  assert.deepEqual(one.positions(), batched.positions());
  assert.deepEqual(omitTime(one.stats), omitTime(batched.stats));
});

test("an initially coincident linked graph settles with the normal repulsion, springs and collision footprints", () => {
  const nodes = Array.from({ length: 8 }, (_, index) => ({
    id: String(index),
    x: 0,
    y: 0,
    width: 160,
    height: 72,
  }));
  const connected = {
    nodes,
    edges: nodes.slice(1).map((node, index) => ({ sourceId: String(index), targetId: node.id })),
  };
  const before = structuredClone(connected),
    simulation = new ForceLayoutSimulation(connected, { keepSettling: true });
  const stats = settle(simulation, 20_000),
    positions = simulation.positions();
  assert.equal(stats.settleReason, "stable");
  assert(stats.ticks > DEFAULT_FORCE_LAYOUT_OPTIONS.maxTicks);
  assert(stats.reheatCount > 0);
  for (let a = 0; a < nodes.length; a++)
    for (let b = a + 1; b < nodes.length; b++) {
      assert(
        !(
          positions[a * 2] < positions[b * 2] + 160 &&
          positions[b * 2] < positions[a * 2] + 160 &&
          positions[a * 2 + 1] < positions[b * 2 + 1] + 72 &&
          positions[b * 2 + 1] < positions[a * 2 + 1] + 72
        ),
      );
    }
  assert.deepEqual(connected, before);
});

test("stability requires a sustained displacement window, even when no forces move a node", () => {
  const simulation = new ForceLayoutSimulation(graph, {
    keepSettling: true,
    centerForce: 0,
    repelForce: 0,
    linkForce: 0,
    collisionStrength: 0,
    cooling: 0.99,
  });
  simulation.tick(FORCE_SETTLING_STABLE_TICKS - 1);
  assert(!simulation.stats.settled);
  assert.equal(simulation.stats.stableWindowTicks, FORCE_SETTLING_STABLE_TICKS - 1);
  assert(simulation.stats.alpha >= FORCE_SETTLING_HEAT_FLOOR);
  simulation.tick();
  assert.equal(simulation.stats.settleReason, "stable");
  assert.equal(simulation.stats.maxDisplacement, 0);
});

test("enabling wakes a cooled simulation; disabling preserves current heat and positions and does not wake a settled one", () => {
  const simulation = new ForceLayoutSimulation(graph, settings);
  settle(simulation);
  simulation.configure({ keepSettling: true });
  assert(!simulation.stats.settled);
  assert.equal(simulation.stats.phase, "settling");
  simulation.tick(4);
  const alpha = simulation.stats.alpha,
    positions = simulation.positions(),
    pulses = simulation.stats.reheatCount;
  simulation.configure({ keepSettling: false });
  assert.equal(simulation.stats.alpha, alpha);
  assert.deepEqual(simulation.positions(), positions);
  assert.equal(simulation.stats.phase, "cooling");
  simulation.tick();
  assert(Math.abs(simulation.stats.alpha - alpha * 0.7) < 1e-12);
  assert.equal(simulation.stats.reheatCount, pulses);
  settle(simulation);
  const stopped = omitTime(simulation.stats);
  simulation.configure({ keepSettling: false });
  assert.deepEqual(omitTime(simulation.stats), stopped);
  simulation.configure({ keepSettling: true });
  settle(simulation);
  simulation.configure({ keepSettling: false });
  assert(simulation.stats.settled);
  assert.equal(simulation.stats.settleReason, "stable");
});

test("force and position changes reset measured stability while pins and an empty graph need no heat", () => {
  const simulation = new ForceLayoutSimulation(graph, { ...settings, keepSettling: true });
  settle(simulation);
  simulation.configure({ centerX: 500 });
  assert(!simulation.stats.settled);
  assert.equal(simulation.stats.stableWindowTicks, 0);
  simulation.tick(5);
  simulation.pin("moving", 40, 50);
  assert.equal(simulation.stats.settleReason, "no-movable-nodes");
  assert.deepEqual(Array.from(simulation.positions()), [40, 50]);
  const count = simulation.stats.reheatCount;
  simulation.reheat();
  simulation.tick(500);
  assert.equal(simulation.stats.reheatCount, count);
  assert.deepEqual(Array.from(simulation.positions()), [40, 50]);
  simulation.unpin("moving");
  assert(!simulation.stats.settled);
  assert.equal(simulation.stats.phase, "settling");
  simulation.updatePositions([{ id: "moving", x: 700, y: 10 }]);
  assert.equal(simulation.stats.stableWindowTicks, 0);
  const empty = new ForceLayoutSimulation({ nodes: [], edges: [] }, { keepSettling: true });
  assert.equal(empty.stats.settleReason, "no-movable-nodes");
  assert.equal(empty.tick().ticks, 0);
});

test("a sustained spring oscillation stops with an honest stalled reason instead of fake stability or endless reheats", () => {
  const simulation = new ForceLayoutSimulation(
    {
      nodes: [
        { id: "a", x: 0, y: 0, width: 10, height: 10 },
        { id: "b", x: 200, y: 0, width: 10, height: 10 },
      ],
      edges: [{ sourceId: "a", targetId: "b", weight: 100 }],
    },
    {
      keepSettling: true,
      centerForce: 0,
      repelForce: 0,
      collisionStrength: 0,
      linkForce: 2,
      linkDistance: 100,
      damping: 0,
      cooling: 0.99,
    },
  );
  const stats = settle(simulation, 500);
  assert.equal(stats.settleReason, "stalled");
  assert.equal(stats.phase, "stalled");
  assert(stats.maxDisplacement > 1);
  assert.equal(stats.stableWindowTicks, 0);
  assert(stats.reheatCount > 0);
  const count = stats.reheatCount;
  simulation.tick(1000);
  assert.equal(simulation.stats.reheatCount, count);
  simulation.configure({ linkForce: 0.01 });
  assert(!simulation.stats.settled);
  assert.equal(settle(simulation).settleReason, "stable");
});

test("clamped tiny motion is reported as constrained stall, not as stable because rendered displacement is small", () => {
  const simulation = new ForceLayoutSimulation(graph, {
    ...settings,
    keepSettling: true,
    maxVelocity: 0.01,
  });
  const stats = settle(simulation, 500);
  assert.equal(stats.settleReason, "stalled");
  assert.equal(stats.stableWindowTicks, 0);
  assert(stats.maxDisplacement <= 0.010001);
});

test("a slowly improving run has a bounded safety stop distinct from stability and the ordinary maxTicks setting", () => {
  const simulation = new ForceLayoutSimulation(
    { nodes: [{ id: "a", x: 1_000_000, y: 0, width: 10, height: 10 }], edges: [] },
    {
      keepSettling: true,
      centerForce: 0.00001,
      repelForce: 0,
      linkForce: 0,
      collisionStrength: 0,
      maxVelocity: 0.5,
      maxTicks: 1,
    },
  );
  while (!simulation.stats.settled && simulation.stats.ticks < FORCE_SETTLING_MAX_TICKS)
    simulation.tick(1000);
  assert.equal(simulation.stats.ticks, FORCE_SETTLING_MAX_TICKS);
  assert.equal(simulation.stats.settleReason, "tick-limit");
  assert(simulation.stats.maxDisplacement > 0.1);
  assert.equal(simulation.stats.stableWindowTicks, 0);
});
