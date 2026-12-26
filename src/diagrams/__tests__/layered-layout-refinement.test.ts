import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_CONNECTION_PREFERENCES } from "../connection-preferences.js";
import {
  type Bounds,
  LAYOUT_DIRECTIONS,
  type LayoutDirection,
  type ModelDocument,
  type Profile,
} from "../contracts.js";
import { applyOperations } from "../domain.js";
import { automaticLayerSpan, packLayer } from "../layered-layout/compaction.js";
import { layeredLayoutAtDeadline } from "../layered-layout/execution.js";
import {
  compareEdgeLengthSummaries,
  polylineLength,
  summarizeEdgeLengths,
} from "../layered-layout/metrics.js";
import { type LayoutPlan, planViewLayout } from "../layout.js";
import { horizontalLayout, layoutPrimary } from "../layout-direction.js";
import { nodePortLayoutBounds } from "../port-geometry.js";
import { portsForView } from "../port-placement.js";
import { ALL_VIEW_ID, projectView } from "../projections.js";

const profile: Profile = {
  id: "layer-test",
  version: "1.0.0",
  label: "Layer test",
  description: "",
  constraints: [],
  nodeTypes: [{ id: "box", label: "Box", shape: "rect", color: "#456" }],
  edgeTypes: [
    {
      id: "flow",
      label: "Flow",
      sources: ["box"],
      targets: ["box"],
      allowParallel: true,
      allowSelf: true,
    },
  ],
};

function fixture(ids: string[], links: [string, string][]): ModelDocument {
  return {
    id: "layer-test",
    name: "Layer test",
    schemaVersion: 1,
    revision: 0,
    profile: { id: profile.id, version: profile.version },
    entities: Object.fromEntries(
      ids.map((id) => [id, { id, type: "box", label: id, properties: {} }]),
    ),
    relationships: Object.fromEntries(
      links.map(([sourceId, targetId], index) => [
        `edge${index}`,
        { id: `edge${index}`, type: "flow", sourceId, targetId, properties: {} },
      ]),
    ),
    views: {
      main: {
        id: "main",
        name: "Main",
        nodes: Object.fromEntries(
          ids.map((id, index) => [
            id,
            { id, entityId: id, x: index * 180, y: (index % 2) * 170, width: 120, height: 60 },
          ]),
        ),
        edges: Object.fromEntries(
          links.map(([sourceOccurrenceId, targetOccurrenceId], index) => [
            `edge${index}`,
            {
              id: `edge${index}`,
              relationshipId: `edge${index}`,
              sourceOccurrenceId,
              targetOccurrenceId,
            },
          ]),
        ),
      },
    },
  };
}

function fanout(): ModelDocument {
  const children = Array.from(
    { length: 12 },
    (_, index) => `child${String(index).padStart(2, "0")}`,
  );
  const model = fixture(
    ["root", ...children, "sink"],
    children.flatMap(
      (id) =>
        [
          ["root", id],
          [id, "sink"],
        ] as [string, string][],
    ),
  );
  for (const [index, id] of children.entries())
    Object.assign(model.views.main.nodes[id], {
      width: 80 + (index % 3) * 45,
      height: 45 + (index % 4) * 13,
    });
  return model;
}

function crossSpan(values: Bounds[], direction: LayoutDirection): number {
  return horizontalLayout(direction)
    ? Math.max(...values.map((value) => value.y + value.height)) -
        Math.min(...values.map((value) => value.y))
    : Math.max(...values.map((value) => value.x + value.width)) -
        Math.min(...values.map((value) => value.x));
}

function assertNoOverlap(values: Bounds[]): void {
  for (let a = 0; a < values.length; a++)
    for (let b = a + 1; b < values.length; b++) {
      const first = values[a],
        second = values[b];
      assert(
        !(
          first.x < second.x + second.width &&
          second.x < first.x + first.width &&
          first.y < second.y + second.height &&
          second.y < first.y + first.height
        ),
        `${a} overlaps ${b}`,
      );
    }
}

test("shared measured packing wraps contiguous rank members without reversing their order or shrinking envelopes", () => {
  const items = [120, 100, 150, 90, 80].map((crossSize, index) => ({
    id: String(index),
    crossSize,
    primarySize: 50 + index * 7,
  }));
  const packed = packLayer(items, { spacing: 20, maxSpan: 300 });
  assert.deepEqual(
    packed.items.map((item) => item.id),
    items.map((item) => item.id),
  );
  assert.deepEqual(
    packed.items.map((item) => item.band),
    [0, 0, 1, 1, 2],
  );
  assert.equal(packed.crossSpan, 260);
  assert.equal(packed.bands, 3);
  assert.equal(packed.overflow, 0);
  assertNoOverlap(
    packed.items.map((item, index) => ({
      x: item.primary,
      y: item.cross,
      width: items[index].primarySize,
      height: items[index].crossSize,
    })),
  );
  const large = packLayer([{ id: "wide", primarySize: 100, crossSize: 420 }], {
    spacing: 20,
    maxSpan: 300,
  });
  assert.equal(large.crossSpan, 420);
  assert.equal(large.overflow, 120);
  assert(automaticLayerSpan(items, 20) >= 640);
  assert(automaticLayerSpan(Array(500).fill(items[0]), 100) <= 2400);
});

test("edge summaries count parallel edges separately, self-loops once per node, and keep isolated nodes", () => {
  const samples = [
    { id: "parallel-b", sourceId: "a", targetId: "b", length: 20 },
    { id: "parallel-a", sourceId: "a", targetId: "b", length: 10 },
    { id: "loop", sourceId: "a", targetId: "a", length: 30 },
  ];
  const summary = summarizeEdgeLengths(samples, ["a", "b", "isolated"]);
  assert.equal(summary.edgeCount, 3);
  assert.equal(summary.totalLength, 60);
  assert.equal(summary.maxLength, 30);
  assert.deepEqual(summary.byNode.a, { edgeCount: 3, maxLength: 30, totalLength: 60 });
  assert.deepEqual(summary.byNode.b, { edgeCount: 2, maxLength: 20, totalLength: 30 });
  assert.deepEqual(summary.byNode.isolated, { edgeCount: 0, maxLength: 0, totalLength: 0 });
  assert.deepEqual(summarizeEdgeLengths([...samples].reverse(), ["isolated", "b", "a"]), summary);
  assert.equal(
    polylineLength([
      { x: 0, y: 0 },
      { x: 3, y: 4 },
      { x: 3, y: 10 },
    ]),
    11,
  );
  assert.throws(() => polylineLength([{ x: Infinity, y: 1 }]));
  assert.throws(() =>
    summarizeEdgeLengths([{ id: "invalid", sourceId: "a", targetId: "b", length: -1 }]),
  );
});

test("replacement summaries recompute unique longest incident edges instead of subtracting an obsolete maximum", () => {
  const samples = [
    { id: "long", sourceId: "a", targetId: "b", length: 100 },
    { id: "short", sourceId: "a", targetId: "c", length: 30 },
  ];
  const before = summarizeEdgeLengths(samples);
  const replaced = summarizeEdgeLengths([{ ...samples[0], length: 5 }, samples[1]]);
  const removed = summarizeEdgeLengths(samples.slice(1), ["a", "b", "c"]);
  assert.equal(before.byNode.a.maxLength, 100);
  assert.equal(replaced.byNode.a.maxLength, 30);
  assert.equal(replaced.totalLength, 35);
  assert.equal(removed.byNode.b.maxLength, 0);
  assert.equal(removed.byNode.a.totalLength, 30);
});

test("length objectives use declared lexicographic priority, then the worst per-node incident profile", () => {
  const make = (lengths: number[]) =>
    summarizeEdgeLengths(
      lengths.map((length, index) => ({
        id: String(index),
        sourceId: `a${index}`,
        targetId: `b${index}`,
        length,
      })),
    );
  const maxFirst = make([10, 10]),
    totalFirst = make([12, 4]);
  assert(compareEdgeLengthSummaries(maxFirst, totalFirst, "longest-first") < 0);
  assert(compareEdgeLengthSummaries(totalFirst, maxFirst, "total-first") < 0);
  const hub = summarizeEdgeLengths([
    { id: "1", sourceId: "hub", targetId: "a", length: 10 },
    { id: "2", sourceId: "hub", targetId: "b", length: 10 },
  ]);
  assert(compareEdgeLengthSummaries(maxFirst, hub) < 0);
  assert(compareEdgeLengthSummaries(maxFirst, hub, "total-first") < 0);
});

test("fixed comparison precision is transitive for nearly equal lengths and retains raw measurements", () => {
  const summaries = [0.0004, 0.0008, 0.0012, 0.0016, 0.0021].map((length) =>
    summarizeEdgeLengths([{ id: "x", sourceId: "a", targetId: "b", length }]),
  );
  for (const a of summaries)
    for (const b of summaries)
      for (const c of summaries) {
        if (compareEdgeLengthSummaries(a, b) <= 0 && compareEdgeLengthSummaries(b, c) <= 0)
          assert(compareEdgeLengthSummaries(a, c) <= 0);
      }
  assert.equal(summaries[0].totalLength, 0.0004);
  assert.equal(compareEdgeLengthSummaries(summaries[1], summaries[2]), 0);
});

for (const direction of LAYOUT_DIRECTIONS)
  test(`wide heterogeneous ranks wrap ${direction} while preserving rank sequence, graph meaning and repeat geometry`, () => {
    const document = fanout(),
      before = structuredClone(document);
    const options = {
      algorithm: "layered-enhanced" as const,
      relationDirection: "forward" as const,
      direction,
      spacing: 24,
      maxLayerSpan: 360,
    };
    const plan = planViewLayout(document, profile, "main", options),
      after = applyOperations(document, profile, plan.operations);
    const nodes = after.views.main.nodes,
      children = Object.values(nodes).filter((node) => node.id.startsWith("child"));
    assert(plan.layeredRefinement && plan.layeredRefinement.wrappedLayers > 0);
    assert(crossSpan(children, direction) <= 360.001);
    assertNoOverlap(Object.values(nodes));
    const primarySize = (node: Bounds) => (horizontalLayout(direction) ? node.width : node.height);
    assert(
      layoutPrimary(nodes.root, direction) + primarySize(nodes.root) <
        Math.min(...children.map((node) => layoutPrimary(node, direction))),
    );
    assert(
      Math.max(...children.map((node) => layoutPrimary(node, direction) + primarySize(node))) <
        layoutPrimary(nodes.sink, direction),
    );
    assert.equal(children.length, 12);
    assert.deepEqual(after.entities, before.entities);
    assert.deepEqual(after.relationships, before.relationships);
    assert.deepEqual(after.views.main.edges, before.views.main.edges);
    assert.deepEqual(document, before);
    assert.deepEqual(planViewLayout(after, profile, "main", options).operations, []);
  });

test("classic Layered keeps a wide semantic rank in one strip without refinement", () => {
  const document = fanout();
  for (const node of Object.values(document.views.main.nodes))
    Object.assign(node, { width: 120, height: 60 });
  const plan = planViewLayout(document, profile, "main", {
    algorithm: "layered",
    relationDirection: "forward",
    direction: "down",
    spacing: 24,
  });
  const children = Object.values(
    applyOperations(document, profile, plan.operations).views.main.nodes,
  ).filter((node) => node.id.startsWith("child"));
  assert.equal(plan.layeredRefinement, undefined);
  assert.equal(new Set(children.map((node) => node.y)).size, 1);
  assert.equal(crossSpan(children, "down"), 12 * 120 + 11 * 24);
});

test("enhanced packs aligned rows by type and brings each type’s children toward their preceding-layer parents", () => {
  const rootIds = ["p-left", "p-right"];
  const children = [
    "a-right",
    "b-left",
    "c-right",
    "d-left",
    "e-right",
    "f-left",
    "g-right",
    "h-left",
  ];
  const links: [string, string][] = children.map((id) => [
    id.endsWith("left") ? rootIds[0] : rootIds[1],
    id,
  ]);
  const document = fixture(
    [...rootIds, ...children, "sink"],
    [...links, ...children.map((id): [string, string] => [id, "sink"]), ["p-right", "sink"]],
  );
  const typedProfile = {
    ...profile,
    nodeTypes: [...profile.nodeTypes, { ...profile.nodeTypes[0], id: "other" }],
    edgeTypes: profile.edgeTypes.map((type) => ({
      ...type,
      sources: ["box", "other"],
      targets: ["box", "other"],
    })),
  };
  for (const id of ["c-right", "d-left", "g-right", "h-left"]) document.entities[id].type = "other";
  const options = {
    algorithm: "layered-enhanced" as const,
    relationDirection: "forward" as const,
    direction: "down" as const,
    spacing: 24,
    maxLayerSpan: 288,
  };
  const plan = planViewLayout(document, typedProfile, "main", options);
  const nodes = applyOperations(document, typedProfile, plan.operations).views.main.nodes;
  const order = children.map((id) => nodes[id]).sort((a, b) => a.y - b.y || a.x - b.x);
  assert.deepEqual(
    order.map((node) => document.entities[node.entityId].type),
    ["box", "box", "box", "box", "other", "other", "other", "other"],
  );
  assert.equal(new Set(order.map((node) => node.x)).size, 2);
  assert.equal(new Set(order.map((node) => node.y)).size, 4);
  assert(nodes["b-left"].x < nodes["a-right"].x);
  assert(nodes["d-left"].x < nodes["c-right"].x);
  assert.equal(plan.layeredRefinement?.edgeLengths.edgeCount, children.length * 2);
  assertNoOverlap(Object.values(nodes));

  const changed = fixture(
    [...rootIds, ...children, "sink"],
    [...links, ["a-right", "sink"], ["h-left", "sink"], ["p-left", "sink"]],
  );
  changed.entities = document.entities;
  const after = applyOperations(
    changed,
    typedProfile,
    planViewLayout(changed, typedProfile, "main", options).operations,
  ).views.main.nodes;
  for (const id of children)
    assert.deepEqual(
      [nodes[id].x - nodes["p-left"].x, nodes[id].y - nodes["p-left"].y],
      [after[id].x - after["p-left"].x, after[id].y - after["p-left"].y],
    );
});

test("wrapping can be disabled without changing semantic ranks and explicit settings persist in saved and All views", () => {
  const document = fanout(),
    options = {
      algorithm: "layered-enhanced" as const,
      relationDirection: "forward" as const,
      direction: "down" as const,
      spacing: 24,
      layerWrapping: false,
      maxLayerSpan: 360,
      edgeLengthPriority: "total-first" as const,
    };
  for (const viewId of ["main", ALL_VIEW_ID]) {
    const plan = planViewLayout(document, profile, viewId, options),
      after = applyOperations(document, profile, plan.operations);
    const view = projectView(after, profile, viewId),
      children = Object.values(view.nodes).filter((node) => node.entityId.startsWith("child"));
    assert(crossSpan(children, "down") > 360);
    assert.equal(plan.layeredRefinement?.wrappedLayers, 0);
    const saved = viewId === ALL_VIEW_ID ? after.allLayout?.layout : after.views.main.layout;
    assert.equal(saved?.layerWrapping, false);
    assert.equal(saved?.maxLayerSpan, 360);
    assert.equal(saved?.edgeLengthPriority, "total-first");
  }
});

test("enhanced Layered replaces saved schematic or typed presets and restores all applied controls without losing unrelated preferences", () => {
  for (const preset of ["schematic", "typed"] as const) {
    const document = fanout();
    document.views.main.layout = {
      preset,
      ...(preset === "typed" ? { typedLayout: { id: "archimate.process-spine", version: 1 } } : {}),
      direction: "right",
      spacing: 64,
      arrangement: "banded",
      caption: "hidden",
      routingSpace: "compact",
      layerWrapping: false,
      maxLayerSpan: 1200,
      edgeLengthPriority: "longest-first",
    };
    const options = {
      algorithm: "layered-enhanced" as const,
      relationDirection: "forward" as const,
      direction: "up" as const,
      spacing: 92,
      layerWrapping: true,
      maxLayerSpan: 540,
      edgeLengthPriority: "total-first" as const,
    };
    const plan = planViewLayout(document, profile, "main", options),
      after = applyOperations(document, profile, plan.operations);
    assert.deepEqual(after.views.main.layout, {
      ...DEFAULT_CONNECTION_PREFERENCES,
      relationDirection: "forward",
      preset: "layered-enhanced",
      direction: "up",
      spacing: 92,
      arrangement: "banded",
      caption: "hidden",
      routingSpace: "compact",
      layerWrapping: true,
      maxLayerSpan: 540,
      edgeLengthPriority: "total-first",
    });
    assert.deepEqual(
      planViewLayout(after, profile, "main", options).operations,
      [],
      `${preset} -> Layered must be a repeat no-op`,
    );
    assert.deepEqual(after.entities, document.entities);
    assert.deepEqual(after.relationships, document.relationships);
  }
});

test("SCC cycles stay in one semantic rank, selected roots reverse presentation only, and disconnected occurrences remain", () => {
  const document = fixture(
    ["a", "b", "c", "d", "other1", "other2", "isolated"],
    [
      ["a", "b"],
      ["b", "c"],
      ["c", "b"],
      ["c", "d"],
      ["other1", "other2"],
    ],
  );
  const options = {
    algorithm: "layered-enhanced" as const,
    relationDirection: "forward" as const,
    direction: "down" as const,
    spacing: 30,
    maxLayerSpan: 160,
  };
  const after = applyOperations(
      document,
      profile,
      planViewLayout(document, profile, "main", options).operations,
    ),
    nodes = after.views.main.nodes;
  assert(nodes.a.y + nodes.a.height < Math.min(nodes.b.y, nodes.c.y));
  assert(Math.max(nodes.b.y + nodes.b.height, nodes.c.y + nodes.c.height) < nodes.d.y);
  assert.deepEqual(Object.keys(nodes).sort(), Object.keys(document.views.main.nodes).sort());
  assertNoOverlap(Object.values(nodes));
  const rooted = applyOperations(
    document,
    profile,
    planViewLayout(document, profile, "main", { ...options, rootIds: ["d"] }).operations,
  ).views.main.nodes;
  assert(rooted.d.y < rooted.c.y && rooted.d.y < rooted.b.y);
  assert(rooted.b.y < rooted.a.y && rooted.c.y < rooted.a.y);
  assert.deepEqual(after.relationships, document.relationships);
});

test("physical named-port envelopes participate in layer span and remain unchanged", () => {
  const document = fanout(),
    display = { mode: "structree-with-slots" } as const;
  for (const entity of Object.values(document.entities))
    entity.ports = [
      { id: "links", label: "Long named reference slot", side: "right", direction: "both" },
    ];
  for (const edge of Object.values(document.relationships)) {
    edge.sourcePortId = "links";
    edge.targetPortId = "links";
  }
  const options = {
    algorithm: "layered-enhanced" as const,
    relationDirection: "forward" as const,
    direction: "down" as const,
    spacing: 24,
    maxLayerSpan: 600,
    display,
  };
  const plan = planViewLayout(document, profile, "main", options),
    after = applyOperations(document, profile, plan.operations);
  const view = after.views.main,
    ports = portsForView(after, profile, view, display);
  const envelopes = Object.values(view.nodes).map((node) => ({
    id: node.id,
    ...nodePortLayoutBounds(node, ports.get(node.id)),
  }));
  assert(
    crossSpan(
      envelopes.filter((value) => value.id.startsWith("child")),
      "down",
    ) <= 600.001,
  );
  assertNoOverlap(envelopes);
  for (const [id, node] of Object.entries(view.nodes))
    assert.deepEqual(
      [node.width, node.height],
      [document.views.main.nodes[id].width, document.views.main.nodes[id].height],
    );
  assert.deepEqual(after.entities, document.entities);
});

test("a node larger than the chosen cap is preserved and reported, never silently shrunk", () => {
  const document = fanout();
  document.views.main.nodes.child03.width = 720;
  const plan = planViewLayout(document, profile, "main", {
    algorithm: "layered-enhanced",
    relationDirection: "forward",
    direction: "down",
    spacing: 24,
    maxLayerSpan: 160,
  });
  const after = applyOperations(document, profile, plan.operations);
  assert.equal(after.views.main.nodes.child03.width, 720);
  assert(plan.warnings.some((value) => value.includes("exceeds the maximum layer span")));
  assertNoOverlap(Object.values(after.views.main.nodes));
});

test("pins, unselected nodes and manual route endpoints stay fixed; explicit route reset only releases the route protection", () => {
  const document = fixture(
    ["a", "b", "c", "outside"],
    [
      ["a", "b"],
      ["b", "c"],
    ],
  );
  document.views.main.nodes.a.x = 0;
  document.views.main.nodes.a.y = 0;
  document.views.main.nodes.b.x = 200;
  document.views.main.nodes.b.y = 0;
  document.views.main.nodes.outside.x = 2000;
  document.views.main.nodes.outside.y = 1000;
  document.views.main.nodeHints = { a: { pinned: true } };
  document.views.main.edges.edge0 = {
    ...document.views.main.edges.edge0,
    routeMode: "manual",
    routingPoints: [{ x: 150, y: 30 }],
  };
  const options = {
    algorithm: "layered-enhanced" as const,
    relationDirection: "forward" as const,
    direction: "right" as const,
    spacing: 80,
    nodeIds: ["a", "b", "c"],
    respectPins: true,
    preserveManualRoutes: true,
  };
  const after = applyOperations(
    document,
    profile,
    planViewLayout(document, profile, "main", options).operations,
  );
  for (const id of ["a", "b", "outside"])
    assert.deepEqual(after.views.main.nodes[id], document.views.main.nodes[id]);
  assert.deepEqual(after.views.main.edges.edge0, document.views.main.edges.edge0);
  const reset = applyOperations(
    document,
    profile,
    planViewLayout(document, profile, "main", { ...options, spacing: 40, resetRoutes: true })
      .operations,
  );
  assert.deepEqual(reset.views.main.nodes.a, document.views.main.nodes.a);
  assert.notEqual(reset.views.main.nodes.b.x, document.views.main.nodes.b.x);
  assert.deepEqual(reset.views.main.edges.edge0.routingPoints, []);
});

test("enhanced scores only adjacent layers within the selected subgraph and preserves unselected geometry", () => {
  const document = fixture(
    ["a", "b", "outside", "fixed1", "fixed2"],
    [
      ["a", "b"],
      ["b", "outside"],
      ["fixed1", "fixed2"],
    ],
  );
  Object.assign(document.views.main.nodes.a, { x: 0, y: 0 });
  Object.assign(document.views.main.nodes.b, { x: 500, y: 0 });
  Object.assign(document.views.main.nodes.outside, { x: 1800, y: 1800 });
  Object.assign(document.views.main.nodes.fixed1, { x: -3000, y: -2000 });
  Object.assign(document.views.main.nodes.fixed2, { x: 3000, y: -2000 });
  const plan = planViewLayout(document, profile, "main", {
    algorithm: "layered-enhanced",
    relationDirection: "forward",
    direction: "right",
    spacing: 40,
    nodeIds: ["a", "b"],
  });
  const after = applyOperations(document, profile, plan.operations),
    nodes = after.views.main.nodes;
  assert.equal(nodes.a.y, nodes.b.y);
  for (const id of ["outside", "fixed1", "fixed2"])
    assert.deepEqual(nodes[id], document.views.main.nodes[id]);
  assert.equal(plan.layeredRefinement?.edgeLengthBasis, "adjacent-layer-center-estimate");
  assert.equal(plan.layeredRefinement?.edgeLengths.edgeCount, 1);
  assert.equal(plan.layeredRefinement?.edgeLengths.maxLength, 160);
});

test("one shared deadline returns the last fully verified candidate and never a partially positioned view", () => {
  const document = fanout(),
    options = {
      algorithm: "layered-enhanced" as const,
      relationDirection: "forward" as const,
      direction: "down" as const,
      spacing: 24,
      maxLayerSpan: 360,
    };
  let expired = false,
    checkpoint: LayoutPlan | undefined;
  const plan = planViewLayout(document, profile, "main", options, undefined, {
    now: () => (expired ? 5001 : 0),
    checkpoint: (value) => {
      checkpoint = structuredClone(value);
      expired = true;
    },
  });
  assert(checkpoint);
  assert.deepEqual(plan.operations, checkpoint.operations);
  assert.equal(plan.layeredRefinement?.stopReason, "budget");
  assertNoOverlap(
    Object.values(applyOperations(document, profile, plan.operations).views.main.nodes),
  );
  const beforeAny = planViewLayout(document, profile, "main", options, undefined, { budgetMs: 0 });
  assert.deepEqual(beforeAny.operations, []);
  assert(beforeAny.warnings.some((value) => value.includes("No complete layered arrangement")));
  assert.throws(
    () =>
      planViewLayout(document, profile, "main", options, undefined, {
        signal: AbortSignal.abort(),
      }),
    { name: "AbortError" },
  );
});

test("deadline diagnostics retain a verified no-op checkpoint and report the actual request budget", () => {
  const document = fixture(["a", "b"], [["a", "b"]]);
  const options = {
    algorithm: "layered-enhanced" as const,
    relationDirection: "forward" as const,
    direction: "down" as const,
    spacing: 24,
  };
  const arranged = applyOperations(
    document,
    profile,
    planViewLayout(document, profile, "main", options).operations,
  );
  let expired = false;
  const plan = planViewLayout(arranged, profile, "main", options, undefined, {
    budgetMs: 250,
    now: () => (expired ? 251 : 0),
    checkpoint: (value) => {
      assert.deepEqual(value.operations, []);
      expired = true;
    },
  });
  assert.deepEqual(plan.operations, []);
  assert.equal(plan.layeredRefinement?.stopReason, "budget");
  assert(
    plan.warnings.some(
      (value) =>
        value.includes("250-millisecond") && value.includes("fully verified and needs no changes"),
    ),
  );
  assert(!plan.warnings.some((value) => value.includes("No complete layered arrangement")));
  const missing = layeredLayoutAtDeadline(undefined, 1250);
  assert(
    missing.warnings.some(
      (value) => value.includes("1.25-second") && value.includes("No complete layered arrangement"),
    ),
  );
});

test("invalid wrapping options are rejected before proposing changes", () => {
  for (const maxLayerSpan of [0, 159, 10001, Infinity, NaN]) {
    const plan = planViewLayout(fanout(), profile, "main", {
      algorithm: "layered-enhanced",
      relationDirection: "forward",
      direction: "down",
      spacing: 24,
      maxLayerSpan,
    });
    assert.deepEqual(plan.operations, []);
    assert(plan.warnings.some((value) => value.includes("maximum layer span")));
  }
});
