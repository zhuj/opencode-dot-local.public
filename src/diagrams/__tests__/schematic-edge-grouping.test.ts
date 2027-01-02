import assert from "node:assert/strict";
import test from "node:test";
import type { Bounds, ModelDocument, Point, PortDefinition, Profile } from "../contracts.js";
import { nodePortBounds, portTabs } from "../port-geometry.js";
import { portsForView } from "../port-placement.js";
import { planSchematicLayout } from "../schematic-layout.js";
import { routeSchematicEdges, type SchematicRoutingResult } from "../schematic-routing.js";
import type { SchematicEdge, SchematicNode } from "../schematic-types.js";

const tolerance = 0.00001;
const length = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y);
const same = (a: Point, b: Point) => length(a, b) <= tolerance;
const totalLength = (path: readonly Point[]) =>
  path.slice(1).reduce((sum, point, index) => sum + length(path[index], point), 0);
const port = (id: string, label = id): PortDefinition => ({
  id,
  label,
  side: "right",
  direction: "both",
});

function node(
  id: string,
  x: number,
  y: number,
  ports: PortDefinition[] = [],
  size = { width: 160, height: 100 },
): SchematicNode {
  const occurrence = { id, entityId: `entity-${id}`, x, y, ...size };
  return {
    occurrence,
    type: { id: "box", label: "Box", shape: "rect", color: "#444" },
    ports,
    envelope: nodePortBounds(occurrence, ports),
    band: { id: "test", order: 0 },
  };
}

function edge(
  id: string,
  source: string,
  target: string,
  options: {
    title?: string;
    type?: string;
    sourcePort?: string;
    targetPort?: string;
    caption?: string;
    groupingTitle?: string;
  } = {},
): SchematicEdge {
  const type = options.type ?? "flow",
    title = options.title ?? "Same title";
  return {
    occurrence: {
      id,
      relationshipId: `relation-${id}`,
      sourceOccurrenceId: source,
      targetOccurrenceId: target,
    },
    relationship: {
      id: `relation-${id}`,
      type,
      label: title,
      sourceId: `entity-${source}`,
      targetId: `entity-${target}`,
      ...(options.sourcePort === undefined ? {} : { sourcePortId: options.sourcePort }),
      ...(options.targetPort === undefined ? {} : { targetPortId: options.targetPort }),
      properties: {},
    },
    type: { id: type, label: "Same type caption", sources: ["box"], targets: ["box"] },
    role: { role: "association", direction: "forward" },
    caption: options.caption ?? "",
    ...(options.groupingTitle === undefined ? {} : { groupingTitle: options.groupingTitle }),
  };
}

/** Arc length of the continuously identical prefix, independent of bend subdivision. */
function commonPrefix(a: readonly Point[], b: readonly Point[]): number {
  if (!a.length || !b.length || !same(a[0], b[0])) return 0;
  let i = 1,
    j = 1,
    cursor = a[0],
    shared = 0;
  while (i < a.length && j < b.length) {
    const al = length(cursor, a[i]),
      bl = length(cursor, b[j]);
    if (al <= tolerance) {
      i++;
      continue;
    }
    if (bl <= tolerance) {
      j++;
      continue;
    }
    const ax = (a[i].x - cursor.x) / al,
      ay = (a[i].y - cursor.y) / al;
    const bx = (b[j].x - cursor.x) / bl,
      by = (b[j].y - cursor.y) / bl;
    if (Math.abs(ax - bx) > tolerance || Math.abs(ay - by) > tolerance) break;
    const step = Math.min(al, bl);
    shared += step;
    cursor = { x: cursor.x + ax * step, y: cursor.y + ay * step };
    if (al <= step + tolerance) i++;
    if (bl <= step + tolerance) j++;
  }
  return shared;
}

interface SharedRun {
  aStart: number;
  aEnd: number;
  bStart: number;
  bEnd: number;
}

/** Positive-length geometric overlaps; perpendicular crossings and isolated points are excluded. */
function sharedRuns(a: readonly Point[], b: readonly Point[]): SharedRun[] {
  const runs: SharedRun[] = [];
  let aOffset = 0;
  for (let i = 1; i < a.length; i++) {
    const start = a[i - 1],
      end = a[i],
      size = length(start, end);
    if (size <= tolerance) continue;
    const x = (end.x - start.x) / size,
      y = (end.y - start.y) / size;
    let bOffset = 0;
    for (let j = 1; j < b.length; j++) {
      const other = b[j - 1],
        finish = b[j],
        otherSize = length(other, finish);
      if (otherSize <= tolerance) continue;
      const lineDistance = (point: Point) =>
        Math.abs((point.x - start.x) * y - (point.y - start.y) * x);
      if (lineDistance(other) <= tolerance && lineDistance(finish) <= tolerance) {
        const p = (other.x - start.x) * x + (other.y - start.y) * y;
        const q = (finish.x - start.x) * x + (finish.y - start.y) * y;
        const low = Math.max(0, Math.min(p, q)),
          high = Math.min(size, Math.max(p, q));
        if (high - low > tolerance) {
          const from = { x: start.x + x * low, y: start.y + y * low };
          const to = { x: start.x + x * high, y: start.y + y * high };
          const bFrom = length(other, from),
            bTo = length(other, to);
          runs.push({
            aStart: aOffset + low,
            aEnd: aOffset + high,
            bStart: bOffset + Math.min(bFrom, bTo),
            bEnd: bOffset + Math.max(bFrom, bTo),
          });
        }
      }
      bOffset += otherSize;
    }
    aOffset += size;
  }
  return runs;
}

function assertOnlyEndpointSharing(
  a: readonly Point[],
  b: readonly Point[],
  allowed: { source?: boolean; target?: boolean } = {},
): void {
  const prefix = allowed.source ? commonPrefix(a, b) : 0;
  const suffix = allowed.target ? commonPrefix([...a].reverse(), [...b].reverse()) : 0;
  const aLength = totalLength(a),
    bLength = totalLength(b);
  for (const run of sharedRuns(a, b)) {
    const source = run.aEnd <= prefix + tolerance && run.bEnd <= prefix + tolerance;
    const target =
      run.aStart >= aLength - suffix - tolerance && run.bStart >= bLength - suffix - tolerance;
    assert(
      source || target,
      `Forbidden shared run ${JSON.stringify(run)}; shared prefix=${prefix}, suffix=${suffix}; paths=${JSON.stringify([a, b])}`,
    );
  }
}

function enters(a: Point, b: Point, rectangle: Bounds): boolean {
  let from = 0,
    to = 1;
  for (const [start, delta, low, high] of [
    [a.x, b.x - a.x, rectangle.x + tolerance, rectangle.x + rectangle.width - tolerance],
    [a.y, b.y - a.y, rectangle.y + tolerance, rectangle.y + rectangle.height - tolerance],
  ]) {
    if (Math.abs(delta) <= tolerance) {
      if (start < low || start > high) return false;
    } else {
      const p = (low - start) / delta,
        q = (high - start) / delta;
      from = Math.max(from, Math.min(p, q));
      to = Math.min(to, Math.max(p, q));
    }
    if (to - from <= tolerance) return false;
  }
  return to - from > tolerance;
}

function assertRoutes(
  result: SchematicRoutingResult,
  nodes: readonly SchematicNode[],
  edges: readonly SchematicEdge[],
): void {
  assert.deepEqual(result.failed, [], result.warnings.join("\n"));
  assert.deepEqual(
    Object.keys(result.paths).sort(),
    edges.map((item) => item.occurrence.id).sort(),
  );
  for (const item of edges) {
    const points = result.paths[item.occurrence.id];
    assert(points.length >= 2);
    assert(points.every((point) => Number.isFinite(point.x) && Number.isFinite(point.y)));
    for (let index = 1; index < points.length; index++)
      for (const obstacle of nodes) {
        assert(
          !enters(points[index - 1], points[index], obstacle.occurrence),
          `${item.occurrence.id} enters body ${obstacle.occurrence.id}`,
        );
        for (const tab of portTabs(obstacle.ports, obstacle.occurrence)) {
          // Open interiors permit zero-length contact with the edge's own anchor.
          const bounds = {
            x: obstacle.occurrence.x + tab.x,
            y: obstacle.occurrence.y + tab.y,
            width: tab.width,
            height: tab.height,
          };
          assert(
            !enters(points[index - 1], points[index], bounds),
            `${item.occurrence.id} enters named tab ${obstacle.occurrence.id}/${tab.id}`,
          );
        }
        if (
          ![item.occurrence.sourceOccurrenceId, item.occurrence.targetOccurrenceId].includes(
            obstacle.occurrence.id,
          )
        ) {
          const rect = obstacle.envelope;
          assert(
            !enters(points[index - 1], points[index], {
              x: rect.x - 9,
              y: rect.y - 9,
              width: rect.width + 18,
              height: rect.height + 18,
            }),
            `${item.occurrence.id} loses clearance around unrelated obstacle ${obstacle.occurrence.id}`,
          );
        }
      }
  }
}

const fanout = () => [node("common", 0, 200), node("upper", 750, 0), node("lower", 750, 400)];

test("matching directed fanout and fanin have a real shared endpoint trunk", async () => {
  for (const incoming of [false, true]) {
    const nodes = fanout();
    const edges = incoming
      ? [edge("first", "upper", "common"), edge("second", "lower", "common")]
      : [edge("first", "common", "upper"), edge("second", "common", "lower")];
    const before = structuredClone({ nodes, edges });
    const result = await routeSchematicEdges(nodes, edges, { edgeOverlap: "all" });
    assertRoutes(result, nodes, edges);
    const a = result.paths.first,
      b = result.paths.second;
    const shared = incoming ? commonPrefix([...a].reverse(), [...b].reverse()) : commonPrefix(a, b);
    assert(
      shared > tolerance,
      `Matching ${incoming ? "fanin" : "fanout"} should share a trunk, not just touch: ${JSON.stringify([a, b])}`,
    );
    assertOnlyEndpointSharing(a, b, incoming ? { target: true } : { source: true });
    assert.deepEqual(
      { nodes, edges },
      before,
      "routing must not mutate semantic relationships, ports or node geometry",
    );
  }
});

test("different semantic titles or exact edge types stay separate even when display captions match or are hidden", async () => {
  for (const mismatch of ["title", "type"] as const)
    for (const named of [false, true])
      for (const incoming of [false, true]) {
        const nodes = fanout();
        if (named) nodes[0] = node("common", 0, 200, [port("slot", "Common field")]);
        const options = named ? (incoming ? { targetPort: "slot" } : { sourcePort: "slot" }) : {};
        const edges = [
          edge("first", incoming ? "upper" : "common", incoming ? "common" : "upper", {
            ...options,
            caption: "",
          }),
          edge("second", incoming ? "lower" : "common", incoming ? "common" : "lower", {
            ...options,
            caption: "",
            ...(mismatch === "title" ? { title: "Different title" } : { type: "other-flow" }),
          }),
        ];
        const result = await routeSchematicEdges(nodes, edges);
        assertRoutes(result, nodes, edges);
        assertOnlyEndpointSharing(result.paths.first, result.paths.second);
      }
});

test("common named-port names and their actual attachment points govern endpoint sharing", async () => {
  const nodes = fanout();
  nodes[0] = node("common", 0, 200, [
    port("one", "Same field"),
    port("two", "Different field"),
    port("alias", "Same field"),
  ]);
  for (const secondPort of ["one", "two", "alias", undefined])
    for (const incoming of [false, true]) {
      const second =
        secondPort === undefined
          ? {}
          : incoming
            ? { targetPort: secondPort }
            : { sourcePort: secondPort };
      const edges = incoming
        ? [
            edge("first", "upper", "common", { targetPort: "one" }),
            edge("second", "lower", "common", second),
          ]
        : [
            edge("first", "common", "upper", { sourcePort: "one" }),
            edge("second", "common", "lower", second),
          ];
      const result = await routeSchematicEdges(nodes, edges, { edgeOverlap: "all" });
      assertRoutes(result, nodes, edges);
      assertOnlyEndpointSharing(
        result.paths.first,
        result.paths.second,
        secondPort === "one" ? (incoming ? { target: true } : { source: true }) : {},
      );
      if (secondPort === "one") {
        const shared = incoming
          ? commonPrefix([...result.paths.first].reverse(), [...result.paths.second].reverse())
          : commonPrefix(result.paths.first, result.paths.second);
        assert(shared > tolerance, "matching named field should share its endpoint trunk");
      }
    }
});

test("four incompatible relations can leave or enter one named slot without sharing their initial leads", async () => {
  for (const incoming of [false, true]) {
    const nodes = [
      node("common", 0, 300, [port("slot", "One attachment")]),
      ...[0, 1, 2, 3].map((index) => node(`peer-${index}`, 750, index * 200)),
    ];
    const edges = [0, 1, 2, 3].map((index) =>
      edge(
        `edge-${index}`,
        incoming ? `peer-${index}` : "common",
        incoming ? "common" : `peer-${index}`,
        {
          title: `Distinct ${index}`,
          ...(incoming ? { targetPort: "slot" } : { sourcePort: "slot" }),
        },
      ),
    );
    const result = await routeSchematicEdges(nodes, edges);
    assertRoutes(result, nodes, edges);
    for (let first = 0; first < edges.length; first++)
      for (let second = first + 1; second < edges.length; second++)
        assertOnlyEndpointSharing(
          result.paths[edges[first].occurrence.id],
          result.paths[edges[second].occurrence.id],
        );
  }
});

test("a short named slot fans out between longer neighboring tabs without clipping either tab", async () => {
  const long = "A much longer neighboring field label";
  for (const incoming of [false, true]) {
    const nodes = [
      node("common", 0, 300, [port("above", long), port("slot", "S"), port("below", long)]),
      ...[0, 1, 2, 3].map((index) => node(`peer-${index}`, 750, index * 200)),
    ];
    const edges = [0, 1, 2, 3].map((index) =>
      edge(
        `edge-${index}`,
        incoming ? `peer-${index}` : "common",
        incoming ? "common" : `peer-${index}`,
        {
          title: `Distinct ${index}`,
          ...(incoming ? { targetPort: "slot" } : { sourcePort: "slot" }),
        },
      ),
    );
    const result = await routeSchematicEdges(nodes, edges);
    assertRoutes(result, nodes, edges);
    for (let first = 0; first < edges.length; first++)
      for (let second = first + 1; second < edges.length; second++)
        assertOnlyEndpointSharing(
          result.paths[edges[first].occurrence.id],
          result.paths[edges[second].occurrence.id],
        );
  }
});

test("opposite directions and unrelated endpoints never share positive-length runs", async () => {
  const cases = [
    {
      nodes: [node("a", 0, 100), node("b", 750, 100)],
      edges: [edge("first", "a", "b"), edge("second", "b", "a")],
    },
    {
      nodes: [node("a", 0, 200), node("b", 750, 200), node("c", 380, -150), node("d", 380, 550)],
      edges: [edge("first", "a", "b"), edge("second", "c", "d")],
    },
  ];
  for (const { nodes, edges } of cases) {
    const result = await routeSchematicEdges(nodes, edges);
    assertRoutes(result, nodes, edges);
    assertOnlyEndpointSharing(result.paths.first, result.paths.second);
  }
});

test("self-loops with incompatible titles use separate tracks and clear the node body", async () => {
  const nodes = [node("self", 200, 200)];
  const edges = [
    edge("first", "self", "self"),
    edge("second", "self", "self", { title: "Other loop" }),
  ];
  const result = await routeSchematicEdges(nodes, edges);
  assertRoutes(result, nodes, edges);
  assertOnlyEndpointSharing(result.paths.first, result.paths.second);
  for (const points of Object.values(result.paths)) assert(totalLength(points) > 160);
});

test("eligible fanout cannot split and later rejoin an interior run of a fixed route", async () => {
  const nodes = [node("common", 0, 200), node("upper", 750, 200), node("lower", 1050, 500)];
  const fixed = edge("fixed", "common", "upper");
  const points = [
    { x: 160, y: 250 },
    { x: 200, y: 250 },
    { x: 200, y: 100 },
    { x: 230, y: 100 },
    { x: 230, y: 250 },
    { x: 750, y: 250 },
  ];
  const edges = [edge("new", "common", "lower")];
  const before = structuredClone(points);
  const result = await routeSchematicEdges(nodes, edges, {
    fixedRoutes: [{ edge: fixed, points }],
  });
  assertRoutes(result, nodes, edges);
  assertOnlyEndpointSharing(points, result.paths.new, { source: true });
  assert.deepEqual(points, before, "a fixed route remains unchanged");
});

test("shared routing is deterministic and keeps obstacle clearance while separating incompatible neighbors", async () => {
  const nodes = [...fanout(), node("blocker", 320, 100, [], { width: 190, height: 320 })];
  const edges = [
    edge("first", "common", "upper"),
    edge("second", "common", "lower"),
    edge("different", "common", "lower", { title: "Different title" }),
  ];
  const first = await routeSchematicEdges(nodes, edges),
    second = await routeSchematicEdges(nodes, edges);
  assertRoutes(first, nodes, edges);
  assert.deepEqual(second, first);
  assertOnlyEndpointSharing(first.paths.first, first.paths.second, { source: true });
  assertOnlyEndpointSharing(first.paths.first, first.paths.different);
  assertOnlyEndpointSharing(first.paths.second, first.paths.different);
});

test("ellipse and diamond body lanes attach to their outlines while sharing only compatible endpoint trunks", async () => {
  for (const shape of ["ellipse", "diamond"] as const)
    for (const incoming of [false, true]) {
      const nodes = fanout().map((item) => ({ ...item, type: { ...item.type, shape } }));
      const edges = incoming
        ? [
            edge("first", "upper", "common"),
            edge("second", "lower", "common"),
            edge("different", "lower", "common", { title: "Different title" }),
          ]
        : [
            edge("first", "common", "upper"),
            edge("second", "common", "lower"),
            edge("different", "common", "lower", { title: "Different title" }),
          ];
      const result = await routeSchematicEdges(nodes, edges, { edgeOverlap: "all" });
      assert.deepEqual(result.failed, [], result.warnings.join("\n"));
      assert.deepEqual(
        Object.keys(result.paths).sort(),
        edges.map((item) => item.occurrence.id).sort(),
      );
      let offAxisAnchor = false;
      for (const item of edges) {
        const path = result.paths[item.occurrence.id];
        assert(
          path.length >= 2 &&
            path.every((point) => Number.isFinite(point.x) && Number.isFinite(point.y)),
        );
        for (const end of ["source", "target"] as const) {
          const nodeId =
            end === "source"
              ? item.occurrence.sourceOccurrenceId
              : item.occurrence.targetOccurrenceId;
          const bounds = nodes.find((value) => value.occurrence.id === nodeId)!.occurrence;
          const anchor = end === "source" ? path[0] : path.at(-1)!;
          const outside = end === "source" ? path[1] : path.at(-2)!;
          const coordinates = (point: Point) => ({
            x: (point.x - bounds.x - bounds.width / 2) / (bounds.width / 2),
            y: (point.y - bounds.y - bounds.height / 2) / (bounds.height / 2),
          });
          const outline = (point: Point) => {
            const { x, y } = coordinates(point);
            return shape === "ellipse" ? x * x + y * y : Math.abs(x) + Math.abs(y);
          };
          assert(
            Math.abs(outline(anchor) - 1) < 0.0001,
            `${shape} ${item.occurrence.id}/${end} misses its outline: ${JSON.stringify(anchor)}`,
          );
          assert(
            outline(outside) > 1,
            `${shape} ${item.occurrence.id}/${end} must leave the actual body`,
          );
          const { x, y } = coordinates(anchor);
          offAxisAnchor ||= Math.abs(x) > tolerance && Math.abs(y) > tolerance;
        }
      }
      assert(
        offAxisAnchor,
        "the fixture must exercise lane anchors inside the outline’s bounding rectangle",
      );
      const shared = incoming
        ? commonPrefix([...result.paths.first].reverse(), [...result.paths.second].reverse())
        : commonPrefix(result.paths.first, result.paths.second);
      assert(shared > tolerance);
      assertOnlyEndpointSharing(
        result.paths.first,
        result.paths.second,
        incoming ? { target: true } : { source: true },
      );
      assertOnlyEndpointSharing(result.paths.first, result.paths.different);
      assertOnlyEndpointSharing(result.paths.second, result.paths.different);
    }
});

test("the schematic planner preserves semantic grouping titles when display captions are hidden or replaced by type", async () => {
  const nodes = fanout().map((item) =>
    node(item.occurrence.id, item.occurrence.x, item.occurrence.y, [port("slot", "Field")]),
  );
  const edges = [
    edge("first", "common", "upper", {
      title: "First meaning",
      sourcePort: "slot",
      targetPort: "slot",
    }),
    edge("second", "common", "lower", {
      title: "Second meaning",
      sourcePort: "slot",
      targetPort: "slot",
    }),
  ];
  const profile: Profile = {
    id: "grouping",
    version: "1",
    label: "Grouping",
    description: "",
    nodeTypes: [nodes[0].type],
    edgeTypes: [edges[0].type],
    constraints: [],
  };
  const document: ModelDocument = {
    id: "model",
    name: "Grouping",
    schemaVersion: 1,
    revision: 0,
    profile: { id: profile.id, version: profile.version },
    entities: Object.fromEntries(
      nodes.map((item) => [
        item.occurrence.entityId,
        {
          id: item.occurrence.entityId,
          type: "box",
          label: item.occurrence.id,
          properties: {},
          ports: [...(item.ports ?? [])],
        },
      ]),
    ),
    relationships: Object.fromEntries(
      edges.map((item) => [item.relationship.id, item.relationship]),
    ),
    views: {
      main: {
        id: "main",
        name: "Main",
        layout: { representation: "structree", slotDisplay: "expanded" },
        nodes: Object.fromEntries(nodes.map((item) => [item.occurrence.id, item.occurrence])),
        edges: Object.fromEntries(edges.map((item) => [item.occurrence.id, item.occurrence])),
      },
    },
  };
  const before = structuredClone(document);
  const ports = portsForView(document, profile, document.views.main, {
    mode: "structree-with-slots",
  });
  const anchor = (id: string): Point => {
    const bounds = document.views.main.nodes[id];
    const tab = portTabs(ports.get(id), bounds).find((item) => item.id === "slot");
    assert(tab);
    return { x: bounds.x + tab.anchor.x, y: bounds.y + tab.anchor.y };
  };
  for (const caption of ["hidden", "type"] as const) {
    const plan = await planSchematicLayout(document, profile, "main", {
      display: { mode: "structree-with-slots" },
      operation: "route-only",
      arrangement: "staggered",
      direction: "right",
      spacing: 72,
      caption,
      preserveManualRoutes: false,
    });
    assert.equal(plan.stats.failedEdges, 0, plan.warnings.join("\n"));
    assert.equal(plan.stats.routedEdges, 2);
    const change = plan.operations.find((item) => item.kind === "updateViewLayout");
    assert(change?.kind === "updateViewLayout" && change.edges);
    const path = (item: SchematicEdge) => {
      const geometry = change.edges?.[item.occurrence.id];
      assert(geometry);
      return [
        anchor(item.occurrence.sourceOccurrenceId),
        ...(geometry.routingPoints ?? []),
        anchor(item.occurrence.targetOccurrenceId),
      ];
    };
    assertOnlyEndpointSharing(path(edges[0]), path(edges[1]));
    assert.deepEqual(document, before);
  }
});
