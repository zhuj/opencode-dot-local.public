import assert from "node:assert/strict";
import test from "node:test";
import type {
  ForceLayoutWorkerRequest,
  ForceLayoutWorkerResponse,
} from "../client/force-layout-runner.js";
import {
  DEFAULT_FORCE_LAYOUT_OPTIONS,
  type ForceLayoutGraph,
  type ForceLayoutOptions,
  ForceLayoutSimulation,
  forceLayoutOptions,
} from "../force-layout.js";

type Point = { x: number; y: number };
type Direction = "right" | "left" | "down" | "up";
const directions: Direction[] = ["right", "left", "down", "up"];
const settings: Partial<ForceLayoutOptions> = {
  mode: "hierarchical",
  relationDirection: "forward",
  linkDistance: 240,
};
const required = <T>(value: T | undefined, label: string): T => {
  assert(value !== undefined, label);
  return value;
};
const node = (id: string, x = 0, y = 0) => ({ id, x, y, width: 100, height: 60 });
const arc = (sourceId: string, targetId: string) => ({ sourceId, targetId });
const valueAt = (values: Float32Array, index: number) =>
  required(values[index], `Missing coordinate ${index}`);
function centers(simulation: ForceLayoutSimulation, graph: ForceLayoutGraph): Map<string, Point> {
  const positions = simulation.positions(),
    nodes = new Map(graph.nodes.map((item) => [item.id, item]));
  return new Map(
    simulation.ids.map((id, index) => {
      const item = required(nodes.get(id), `Missing node ${id}`);
      return [
        id,
        {
          x: valueAt(positions, index * 2) + (item.width ?? 160) / 2,
          y: valueAt(positions, index * 2 + 1) + (item.height ?? 72) / 2,
        },
      ];
    }),
  );
}
function settle(simulation: ForceLayoutSimulation, limit = 10_000): void {
  while (!simulation.stats.settled && simulation.stats.ticks < limit) simulation.tick(24);
  assert(simulation.stats.settled, `Layout did not finish within ${limit} ticks.`);
  assert(
    [...simulation.positions()].every(Number.isFinite),
    "Every final coordinate must be finite.",
  );
}
function forward(
  points: ReadonlyMap<string, Point>,
  source: string,
  target: string,
  direction: Direction,
  minimum = 40,
): void {
  const a = required(points.get(source), source),
    b = required(points.get(target), target);
  const distance =
    direction === "right"
      ? b.x - a.x
      : direction === "left"
        ? a.x - b.x
        : direction === "down"
          ? b.y - a.y
          : a.y - b.y;
  assert(
    distance > minimum,
    `${source} → ${target} must flow ${direction}; directed separation was ${distance}.`,
  );
}
function noOverlap(simulation: ForceLayoutSimulation, graph: ForceLayoutGraph): void {
  const positions = simulation.positions(),
    byId = new Map(graph.nodes.map((item) => [item.id, item]));
  const bounds = simulation.ids.map((id, index) => {
    const item = required(byId.get(id), id),
      padding = item.padding;
    return {
      id,
      x: valueAt(positions, index * 2) - (padding?.left ?? 0),
      y: valueAt(positions, index * 2 + 1) - (padding?.top ?? 0),
      width: (item.width ?? 160) + (padding?.left ?? 0) + (padding?.right ?? 0),
      height: (item.height ?? 72) + (padding?.top ?? 0) + (padding?.bottom ?? 0),
    };
  });
  for (let i = 0; i < bounds.length; i++)
    for (let j = i + 1; j < bounds.length; j++) {
      const a = required(bounds[i], "First body"),
        b = required(bounds[j], "Second body");
      assert(
        !(
          a.x < b.x + b.width - 0.1 &&
          b.x < a.x + a.width - 0.1 &&
          a.y < b.y + b.height - 0.1 &&
          b.y < a.y + a.height - 0.1
        ),
        `${a.id} and ${b.id} overlap.`,
      );
    }
}
// This oracle measures proper center-line crossings independently of the layout planner.
// Shared endpoints and touching/collinear segments are not counted as crossings.
function crossings(points: ReadonlyMap<string, Point>, graph: ForceLayoutGraph): number {
  const orientation = (a: Point, b: Point, c: Point) =>
    (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  let total = 0;
  for (let i = 0; i < graph.edges.length; i++)
    for (let j = i + 1; j < graph.edges.length; j++) {
      const one = required(graph.edges[i], "First edge"),
        two = required(graph.edges[j], "Second edge");
      if (new Set([one.sourceId, one.targetId, two.sourceId, two.targetId]).size < 4) continue;
      const a = required(points.get(one.sourceId), one.sourceId),
        b = required(points.get(one.targetId), one.targetId);
      const c = required(points.get(two.sourceId), two.sourceId),
        d = required(points.get(two.targetId), two.targetId);
      if (
        orientation(a, b, c) * orientation(a, b, d) < -1e-8 &&
        orientation(c, d, a) * orientation(c, d, b) < -1e-8
      )
        total++;
    }
  return total;
}
const branch: ForceLayoutGraph = {
  nodes: [
    node("root", 400, 200),
    node("left", -200, -150),
    node("right", 600, -200),
    node("join", -300, 300),
    node("tail", -500, -500),
  ],
  edges: [
    arc("root", "left"),
    arc("root", "right"),
    arc("left", "join"),
    arc("right", "join"),
    arc("join", "tail"),
  ],
};

test("hierarchical options are opt-in, validated and leave the free simulation unchanged", () => {
  assert.equal(DEFAULT_FORCE_LAYOUT_OPTIONS.mode, "free");
  assert.equal(DEFAULT_FORCE_LAYOUT_OPTIONS.direction, "right");
  assert.equal(DEFAULT_FORCE_LAYOUT_OPTIONS.relationDirection, "reverse");
  assert.equal(DEFAULT_FORCE_LAYOUT_OPTIONS.hierarchyForce, 0.12);
  const invalid = forceLayoutOptions({
    mode: "grid" as ForceLayoutOptions["mode"],
    direction: "sideways" as Direction,
    hierarchyForce: Number.NaN,
  });
  assert.equal(invalid.mode, "free");
  assert.equal(invalid.direction, "right");
  assert.equal(invalid.hierarchyForce, 0.12);
  assert.equal(forceLayoutOptions({ hierarchyForce: -5 }).hierarchyForce, 0);
  assert.equal(forceLayoutOptions({ hierarchyForce: 100 }).hierarchyForce, 2);
  const configured = forceLayoutOptions({
    mode: "hierarchical",
    direction: "up",
    hierarchyForce: 0.25,
  });
  assert.deepEqual(forceLayoutOptions({}, configured), configured);
  const implicit = new ForceLayoutSimulation(branch),
    explicit = new ForceLayoutSimulation(branch, {
      mode: "free",
      direction: "up",
      hierarchyForce: 2,
    });
  settle(implicit);
  settle(explicit);
  assert.deepEqual(
    implicit.positions(),
    explicit.positions(),
    "Unused hierarchy preferences must not change free layout.",
  );
  const { tickMs: _a, ...first } = implicit.stats,
    { tickMs: _b, ...second } = explicit.stats;
  assert.deepEqual(first, second);
});

for (const direction of directions)
  test(`hierarchical branch and join converge in the ${direction} direction without overlapping bodies`, () => {
    const original = structuredClone(branch),
      simulation = new ForceLayoutSimulation(branch, { ...settings, direction });
    const initial = simulation.positions();
    simulation.tick();
    assert.notDeepEqual(
      simulation.positions(),
      initial,
      "Hierarchy should be a live force, not an inert preference.",
    );
    settle(simulation);
    const points = centers(simulation, branch);
    for (const edge of branch.edges) forward(points, edge.sourceId, edge.targetId, direction);
    noOverlap(simulation, branch);
    assert.deepEqual(branch, original, "Layout must not mutate its input graph.");
  });

test("a connected two-layer graph removes a feasible crossing instead of preserving the initial crossed order", () => {
  const graph: ForceLayoutGraph = {
    nodes: [
      node("root", -300, 150),
      node("a", 0, 0),
      node("b", 0, 300),
      node("c", 400, 0),
      node("d", 400, 300),
      node("sink", 800, 150),
    ],
    edges: [
      arc("root", "a"),
      arc("root", "b"),
      arc("a", "d"),
      arc("b", "c"),
      arc("c", "sink"),
      arc("d", "sink"),
    ],
  };
  const simulation = new ForceLayoutSimulation(graph, settings);
  assert(
    crossings(centers(simulation, graph), graph) > 0,
    "The starting fixture must actually contain a crossing.",
  );
  settle(simulation);
  assert.equal(
    crossings(centers(simulation, graph), graph),
    0,
    "This planar pair can be ordered with no crossings.",
  );
  noOverlap(simulation, graph);
});

test("changing a cooled live hierarchy through all four directions preserves its directed order", () => {
  const graph: ForceLayoutGraph = {
    nodes: [
      node("root", 0, 220),
      node("a", 320, 40),
      node("b", 320, 400),
      node("c", 660, 40),
      node("d", 660, 400),
      node("sink", 980, 220),
    ]
      .map((item) => ({ ...item, width: 140, height: 76 }))
      .sort((a, b) => a.id.localeCompare(b.id)),
    edges: [
      arc("root", "a"),
      arc("root", "b"),
      arc("a", "d"),
      arc("b", "c"),
      arc("c", "sink"),
      arc("d", "sink"),
    ],
  };
  const simulation = new ForceLayoutSimulation(graph, {
    ...settings,
    direction: "down",
    centerX: 560,
    centerY: 258,
  });
  for (const direction of ["down", "right", "left", "up"] as const) {
    if (simulation.options.direction !== direction) simulation.configure({ direction });
    settle(simulation);
    const points = centers(simulation, graph);
    for (const edge of graph.edges) forward(points, edge.sourceId, edge.targetId, direction);
    assert.equal(
      crossings(points, graph),
      0,
      `A cooled hierarchy must reorder when switched to ${direction}.`,
    );
    noOverlap(simulation, graph);
  }
});

test("long links, wide fan-out, parallel edges and separate components retain finite ordered ranks", () => {
  const graph: ForceLayoutGraph = {
    nodes: [
      node("root"),
      node("a"),
      node("b"),
      node("c"),
      node("join"),
      node("tail"),
      node("isolated"),
      node("other-root"),
      node("other-tail"),
    ],
    edges: [
      arc("root", "a"),
      arc("root", "b"),
      arc("root", "c"),
      arc("a", "join"),
      arc("b", "join"),
      arc("c", "join"),
      arc("join", "tail"),
      arc("root", "tail"),
      { ...arc("root", "tail"), weight: 2 },
      arc("other-root", "other-tail"),
    ],
  };
  const simulation = new ForceLayoutSimulation(graph, { ...settings, keepSettling: true });
  settle(simulation);
  noOverlap(simulation, graph);
  const points = centers(simulation, graph);
  for (const edge of graph.edges) forward(points, edge.sourceId, edge.targetId, "right");
});

test("cycles and self loops remain finite while edges leaving the cycle still follow the selected direction", () => {
  const graph: ForceLayoutGraph = {
    nodes: [node("a"), node("b"), node("c"), node("tail"), node("self")],
    edges: [arc("a", "b"), arc("b", "c"), arc("c", "a"), arc("b", "tail"), arc("self", "self")],
  };
  for (const direction of directions) {
    const simulation = new ForceLayoutSimulation(graph, { ...settings, direction });
    settle(simulation);
    noOverlap(simulation, graph);
    const points = centers(simulation, graph);
    for (const source of ["a", "b", "c"]) forward(points, source, "tail", direction);
  }
});

test("pins stay exact through direction changes, dragging and changed collision footprints", () => {
  const graph: ForceLayoutGraph = {
    nodes: [
      { ...node("root", 100, 200), pinned: true },
      node("middle", -300, 0),
      node("tail", -600, 0),
    ],
    edges: [arc("root", "middle"), arc("middle", "tail")],
  };
  const simulation = new ForceLayoutSimulation(graph, { ...settings, keepSettling: true });
  const rootPosition = () => Array.from(simulation.positions().slice(0, 2));
  settle(simulation);
  assert.deepEqual(rootPosition(), [100, 200]);
  const before = simulation.positions();
  simulation.configure({ direction: "down" });
  assert.deepEqual(
    simulation.positions(),
    before,
    "Changing options must not teleport nodes before the next frame.",
  );
  settle(simulation);
  assert.deepEqual(rootPosition(), [100, 200]);
  simulation.updatePositions([
    { id: "root", x: 360, y: 450, pinned: true },
    {
      id: "middle",
      width: 260,
      height: 180,
      padding: { left: 25, right: 35, top: 20, bottom: 30 },
    },
  ]);
  assert.deepEqual(rootPosition(), [360, 450]);
  settle(simulation);
  assert.deepEqual(
    rootPosition(),
    [360, 450],
    "A dragged pin remains authoritative after the hierarchy rebuild.",
  );
  const resized = {
    ...graph,
    nodes: graph.nodes.map((item) =>
      item.id === "middle"
        ? {
            ...item,
            width: 260,
            height: 180,
            padding: { left: 25, right: 35, top: 20, bottom: 30 },
          }
        : item,
    ),
  };
  noOverlap(simulation, resized);
  forward(centers(simulation, resized), "middle", "tail", "down");
  simulation.unpin("root");
  assert(!simulation.stats.settled);
  settle(simulation);
  assert.notDeepEqual(
    rootPosition(),
    [360, 450],
    "Unpinning should release the node into the selected layout.",
  );
});

test("hierarchical integration remains deterministic across tick batch sizes and can switch back to free mode", () => {
  const a = new ForceLayoutSimulation(branch, { ...settings, keepSettling: true }),
    b = new ForceLayoutSimulation(branch, { ...settings, keepSettling: true });
  while (!a.stats.settled && a.stats.ticks < 10_000) a.tick();
  settle(b);
  assert(a.stats.settled);
  assert.deepEqual(a.positions(), b.positions());
  const before = a.positions();
  a.configure({ mode: "free" });
  assert.deepEqual(a.positions(), before);
  assert(!a.stats.settled);
  settle(a);
  assert.equal(a.options.mode, "free");
});

test("a deep hierarchy is stack-safe and starts without unbounded coordinates or mutating its graph", () => {
  const nodes = Array.from({ length: 2000 }, (_, index) => ({
    id: `n${index}`,
    x: 0,
    y: index % 7,
    width: 20,
    height: 20,
  }));
  const graph: ForceLayoutGraph = {
    nodes,
    edges: nodes.slice(1).map((item, index) => arc(`n${index}`, item.id)),
  };
  const original = structuredClone(graph),
    simulation = new ForceLayoutSimulation(graph, settings);
  simulation.tick(2);
  assert.equal(simulation.ids.length, 2000);
  assert([...simulation.positions()].every(Number.isFinite));
  assert.deepEqual(graph, original);
});

test("the actual worker keeps paused hierarchy edits paused, resumes with the new direction and replaces graph epochs", async () => {
  const worker = new Worker(new URL("../client/force-layout-worker.ts", import.meta.url).href, {
    type: "module",
  });
  const messages: ForceLayoutWorkerResponse[] = [],
    listeners = new Set<(message: ForceLayoutWorkerResponse) => void>();
  worker.onmessage = (event) => {
    messages.push(event.data);
    for (const listener of listeners) listener(event.data);
  };
  const send = (message: ForceLayoutWorkerRequest) => worker.postMessage(message);
  const wait = (
    predicate: (message: ForceLayoutWorkerResponse) => boolean,
  ): Promise<ForceLayoutWorkerResponse> => {
    const previous = messages.find(predicate);
    if (previous) return Promise.resolve(previous);
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        listeners.delete(receive);
        reject(new Error("Hierarchy worker response timed out."));
      }, 6000);
      const receive = (message: ForceLayoutWorkerResponse) => {
        if (message.type === "error") {
          clearTimeout(timeout);
          listeners.delete(receive);
          reject(new Error(message.message));
        } else if (predicate(message)) {
          clearTimeout(timeout);
          listeners.delete(receive);
          resolve(message);
        }
      };
      listeners.add(receive);
    });
  };
  const frame = async (epoch: number, version: number) => {
    const message = await wait(
      (item) =>
        item.type === "frame" &&
        item.epoch === epoch &&
        item.version === version &&
        item.stats.settled,
    );
    assert.equal(message.type, "frame");
    return message;
  };
  const graph: ForceLayoutGraph = {
    nodes: [node("a", 100, 100), node("b", 0, 0)],
    edges: [arc("a", "b")],
  };
  try {
    send({
      type: "start",
      epoch: 1,
      version: 0,
      graph,
      paused: true,
      options: { ...settings, centerForce: 0, repelForce: 0, linkForce: 0, cooling: 0.03 },
    });
    await wait(
      (message) => message.type === "state" && message.epoch === 1 && message.state === "paused",
    );
    send({ type: "configure", epoch: 1, version: 1, options: { direction: "up" } });
    const pausedFrames = messages.filter((message) => message.type === "frame").length;
    await new Promise((resolve) => setTimeout(resolve, 35));
    assert.equal(
      messages.filter((message) => message.type === "frame").length,
      pausedFrames,
      "Configuration cannot resume a paused worker.",
    );
    send({ type: "resume", epoch: 1, version: 2 });
    const upwards = new Float32Array((await frame(1, 2)).positions);
    assert(
      valueAt(upwards, 3) < valueAt(upwards, 1) - 40,
      "The configured direction must reach the worker.",
    );
    const changed: ForceLayoutGraph = {
      ...graph,
      nodes: [...graph.nodes, node("c")],
      edges: [...graph.edges, arc("b", "c")],
    };
    send({
      type: "start",
      epoch: 2,
      version: 0,
      graph: changed,
      options: { ...settings, direction: "left", cooling: 0.03 },
    });
    send({ type: "configure", epoch: 1, version: 99, options: { direction: "right" } });
    const replaced = new Float32Array((await frame(2, 0)).positions);
    assert.equal(replaced.length, 6);
    assert(valueAt(replaced, 4) < valueAt(replaced, 2) - 40);
    send({ type: "stop", epoch: 2, version: 1 });
    await wait(
      (message) =>
        message.type === "state" &&
        message.epoch === 2 &&
        message.version === 1 &&
        message.state === "stopped",
    );
    const count = messages.length;
    await new Promise((resolve) => setTimeout(resolve, 30));
    assert.equal(messages.length, count);
  } finally {
    worker.terminate();
  }
});
