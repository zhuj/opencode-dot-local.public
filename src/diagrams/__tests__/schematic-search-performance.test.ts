import assert from "node:assert/strict";
import test from "node:test";
import type { Point } from "../contracts.js";
import { nodePortBounds, portOutward } from "../port-geometry.js";
import type { SchematicEndpointWork } from "../schematic-endpoints.js";
import { SchematicSpatialIndex, segmentCrossesRectangle } from "../schematic-geometry.js";
import { quickSchematicPath } from "../schematic-lanes.js";
import { routeSchematicEdges } from "../schematic-routing.js";
import {
  SchematicOverlapIndex,
  type SchematicRoutedEdge,
  schematicOverlapProblem,
  schematicSegmentOverlap,
} from "../schematic-sharing.js";
import { SchematicTerminalReservations } from "../schematic-terminals.js";
import type { SchematicEdge, SchematicNode } from "../schematic-types.js";

function edge(
  id: string,
  source: string,
  target: string,
  title = "Flow",
  type = "flow",
): SchematicEdge {
  return {
    occurrence: { id, relationshipId: id, sourceOccurrenceId: source, targetOccurrenceId: target },
    relationship: {
      id,
      type,
      label: title,
      sourceId: source,
      targetId: target,
      sourcePortId: "p",
      targetPortId: "p",
      properties: {},
    },
    type: { id: type, label: type, sources: ["box"], targets: ["box"] },
    role: { role: "association", direction: "forward" },
    caption: "",
  };
}
function node(id: string, x: number, y: number): SchematicNode {
  const occurrence = { id, entityId: id, x, y, width: 160, height: 100 };
  const ports = [{ id: "p", label: "Field", side: "right" as const, direction: "both" as const }];
  return {
    occurrence,
    ports,
    type: { id: "box", label: "Box", shape: "rect", color: "#444" },
    envelope: nodePortBounds(occurrence, ports),
    band: { id: "test", order: 0 },
  };
}

test("compact corridor search avoids obstacles and occupied segments while allowing point crossings", () => {
  const rectangles = [
    { x: 100, y: -20, width: 80, height: 50 },
    { x: -20, y: 40, width: 70, height: 30 },
  ];
  const obstacles = new SchematicSpatialIndex();
  rectangles.forEach((rect) => obstacles.add(rect));
  const source = { x: 0, y: 0 },
    target = { x: 300, y: 100 };
  const first = quickSchematicPath(source, target, rectangles, obstacles, []);
  assert(first);
  const second = quickSchematicPath(source, target, rectangles, obstacles, [first]);
  assert(second);
  for (const path of [first, second]) {
    assert.deepEqual(path[0], source);
    assert.deepEqual(path.at(-1), target);
    for (let i = 1; i < path.length; i++)
      assert(!rectangles.some((rect) => segmentCrossesRectangle(path[i - 1], path[i], rect)));
  }
  for (let i = 1; i < first.length; i++)
    for (let j = 1; j < second.length; j++) {
      assert.equal(
        schematicSegmentOverlap(first[i - 1], first[i], second[j - 1], second[j]),
        undefined,
      );
    }
});

test("indexed overlap checks report the same first conflict as the original checker, including near-axis segments", () => {
  let seed = 0x1234abcd;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const nodes = new Map(
    Array.from({ length: 8 }, (_, index) => [`n${index}`, node(`n${index}`, index * 400, 0)]),
  );
  const routes: SchematicRoutedEdge[] = [],
    index = new SchematicOverlapIndex(nodes);
  for (let i = 0; i < 100; i++) {
    let point = { x: Math.floor(random() * 12) * 10, y: Math.floor(random() * 12) * 10 };
    const points = [point];
    for (let j = 0; j < 5; j++) {
      point =
        j % 3
          ? { ...point, y: Math.floor(random() * 12) * 10 }
          : { ...point, x: Math.floor(random() * 12) * 10 };
      points.push(point);
    }
    const route = {
      edge: edge(`e${i}`, `n${i % 8}`, `n${(i * 3 + 1) % 8}`, `Title${i % 3}`, `t${i % 2}`),
      points,
    };
    routes.push(route);
    index.add(route);
  }
  for (let i = 0; i < 150; i++) {
    const points = routes[Math.floor(random() * routes.length)].points.map((point) => ({
      ...point,
    }));
    if (i % 2) points[Math.floor(random() * points.length)].x += 1e-7;
    if (i % 3 === 0) points.reverse();
    const candidate = {
      edge: edge(`candidate${i}`, `n${i % 8}`, `n${(i * 3 + 1) % 8}`, `Title${i % 3}`, `t${i % 2}`),
      points,
    };
    assert.deepEqual(
      index.problem(candidate),
      schematicOverlapProblem(candidate, routes, nodes),
      `candidate ${i}`,
    );
  }
});

test("terminal reservations retain exact per-edge semantics and exclude only the current departure extension", () => {
  const work: SchematicEndpointWork[] = Array.from({ length: 12 }, (_, index) => {
    const anchor = { x: index * 40, y: (index % 3) * 20 },
      stub = { x: anchor.x + 10, y: anchor.y + (index % 2) };
    const target = { x: anchor.x + 200, y: anchor.y + 100 };
    return {
      edge: edge(`e${index}`, `n${index}`, `n${index + 1}`),
      source: { anchor, stub, side: "right", nodeId: `n${index}`, lead: [anchor, stub] },
      target: {
        anchor: target,
        stub: { ...target, x: target.x - 10 },
        side: "left",
        nodeId: `n${index + 1}`,
        lead: [target, { ...target, x: target.x - 10 }],
      },
    };
  });
  const reservations = new SchematicTerminalReservations(work);
  for (const current of work) {
    const original = work.flatMap((item) =>
      [item.source, item.target].map((endpoint) => {
        if (item === current) return endpoint.lead;
        const outward = portOutward(endpoint.side);
        return [
          ...endpoint.lead,
          { x: endpoint.stub.x + outward.x * 6, y: endpoint.stub.y + outward.y * 6 },
        ];
      }),
    );
    assert.deepEqual(reservations.pathsFor(current), original);
    const probes: Point[][] = [
      ...original,
      [
        { x: -500_000, y: 0 },
        { x: 500_000, y: 0 },
      ],
      [
        { x: 0, y: -200 },
        { x: 0, y: 500 },
      ],
    ];
    for (const probe of probes) {
      const expected = probe.some(
        (point, i) =>
          i > 0 &&
          original.some((path) =>
            path.some(
              (end, j) => j > 0 && schematicSegmentOverlap(probe[i - 1], point, path[j - 1], end),
            ),
          ),
      );
      assert.equal(reservations.overlaps(probe, current), expected);
    }
  }
});

test("large routing keeps endpoint-only sharing, rounded geometry, native loop/parallel fallbacks and monotonic progress", async () => {
  const positions = [
    [0, 400],
    [0, 900],
    [800, 0],
    [800, 400],
    [800, 900],
    [1400, 400],
    [1400, 900],
  ];
  const nodes = Array.from({ length: 64 }, (_, i) =>
    node(
      `n${i}`,
      positions[i]?.[0] ?? 5000 + (i % 8) * 400,
      positions[i]?.[1] ?? Math.floor(i / 8) * 220,
    ),
  );
  const edges = [
    edge("e0", "n0", "n2"),
    edge("e1", "n0", "n3"),
    edge("e2", "n1", "n4", "Other"),
    edge("e3", "n2", "n5"),
    edge("e4", "n6", "n6", "Loop"),
    edge("e5", "n4", "n5", "Parallel A"),
    edge("e6", "n4", "n5", "Parallel B"),
  ];
  const before = structuredClone({ nodes, edges });
  const progress: { completed: number; total: number }[] = [];
  const result = await routeSchematicEdges(nodes, edges, {
    onProgress: (event) => {
      if (event.stage === "routing" && event.completed !== undefined && event.total !== undefined)
        progress.push({ completed: event.completed, total: event.total });
    },
  });
  assert.deepEqual(result.failed, [], result.warnings.join("\n"));
  assert(result.fastPathCandidates > 0);
  assert(result.nativeFallbackEdges >= 3);
  assert(
    progress.every((event, index) => !index || event.completed >= progress[index - 1].completed),
  );
  assert.equal(progress.at(-1)?.completed, progress.at(-1)?.total);
  const byId = new Map(nodes.map((node) => [node.occurrence.id, node])),
    accepted: SchematicRoutedEdge[] = [];
  for (const item of edges) {
    assert.equal(
      result.edges[item.occurrence.id].routing,
      item.occurrence.routing,
      "Routing geometry preserves the raw style or view inheritance.",
    );
    const route = { edge: item, points: result.paths[item.occurrence.id] };
    assert.equal(schematicOverlapProblem(route, accepted, byId), undefined, item.occurrence.id);
    accepted.push(route);
  }
  assert.deepEqual({ nodes, edges }, before);
  const repeat = await routeSchematicEdges(nodes, [...edges].reverse());
  assert.deepEqual(repeat.edges, result.edges);
  assert.deepEqual(repeat.failed, result.failed);
});

test("overlap index preserves tolerance at cell boundaries and handles diagonal/overflow segments", () => {
  const nodes = new Map(["a", "b", "c", "d"].map((id, i) => [id, node(id, i * 400, 0)]));
  const epsilon = 1e-6;
  const cases = [
    {
      stored: [
        { x: 500, y: 512 - 0.4 * epsilon },
        { x: 600, y: 512 - 0.4 * epsilon },
      ],
      candidate: [
        { x: 530, y: 512 + 0.4 * epsilon },
        { x: 560, y: 512 + 0.4 * epsilon },
      ],
    },
    {
      stored: [
        { x: 500, y: 512 - 0.4 * epsilon },
        { x: 700, y: 512 + 0.4 * epsilon },
      ],
      candidate: [
        { x: 550, y: 512 },
        { x: 650, y: 512 },
      ],
    },
    {
      stored: [
        { x: 511, y: 511 },
        { x: 1013, y: 1013 },
      ],
      candidate: [
        { x: 513, y: 513 },
        { x: 900, y: 900 },
      ],
    },
    {
      stored: [
        { x: -1_000_000, y: 128 },
        { x: 1_000_000, y: 128 },
      ],
      candidate: [
        { x: 512, y: 128 },
        { x: 600, y: 128 },
      ],
    },
    {
      stored: [
        { x: 500, y: 128 },
        { x: 600, y: 128 },
      ],
      candidate: [
        { x: -1_000_000, y: 128 },
        { x: 1_000_000, y: 128 },
      ],
    },
    {
      stored: [
        { x: 500, y: 512 },
        { x: 600, y: 512 },
      ],
      candidate: [
        { x: 600 - 0.5 * epsilon, y: 512 },
        { x: 650, y: 512 },
      ],
    },
  ];
  for (const [position, item] of cases.entries()) {
    const stored = { edge: edge("stored", "a", "b"), points: item.stored };
    const candidate = { edge: edge("candidate", "c", "d"), points: item.candidate };
    const index = new SchematicOverlapIndex(nodes);
    index.add(stored);
    const expected = schematicOverlapProblem(candidate, [stored], nodes);
    assert.equal(!!expected, position !== cases.length - 1);
    assert.deepEqual(index.problem(candidate), expected, `boundary case ${position}`);
  }
  const far = {
    edge: edge("first-inserted", "a", "b"),
    points: [
      { x: 8000, y: 512 },
      { x: 8200, y: 512 },
    ],
  };
  const near = {
    edge: edge("second-inserted", "a", "b"),
    points: [
      { x: 500, y: 512 },
      { x: 600, y: 512 },
    ],
  };
  const candidate = {
    edge: edge("candidate", "c", "d"),
    points: [
      { x: 0, y: 512 },
      { x: 9000, y: 512 },
    ],
  };
  const index = new SchematicOverlapIndex(nodes);
  index.add(far);
  index.add(near);
  assert.deepEqual(
    index.problem(candidate),
    schematicOverlapProblem(candidate, [far, near], nodes),
  );
});
