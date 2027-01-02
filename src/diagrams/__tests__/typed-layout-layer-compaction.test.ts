import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import type { Bounds, ModelDocument, Operation } from "../contracts.js";
import { applyOperations, createDocument } from "../domain.js";
import { compareEdgeLengthSummaries } from "../layered-layout/metrics.js";
import { ProfileRegistry } from "../profiles.js";
import { typedViewLayouts } from "../typed-layout/catalog.js";
import type { TypedLayoutCell, TypedLayoutOptions } from "../typed-layout/contracts.js";
import { planTypedViewLayout } from "../typed-layout/engine.js";
import { measureTypedLayerSpan, packTypedLayers, typedLayerGroups } from "../typed-layout/graph.js";

const profile = new ProfileRegistry().get("archimate4");
const options: TypedLayoutOptions = {
  algorithm: "typed",
  layoutId: "archimate.organization",
  relationDirection: "forward",
  direction: "down",
  spacing: 48,
  layerWrapping: true,
  maxLayerSpan: 700,
  routeEdges: false,
};
const immediate = { yield: async () => {} };

function organization(count = 12, repeats = true, parallel = 0): ModelDocument {
  const operations: Operation[] = [
    { kind: "setViewType", viewId: "main", viewTypeId: "organization" },
  ];
  for (let index = -1; index < count; index++) {
    const id = index < 0 ? "root" : `child-${String(index).padStart(2, "0")}`;
    operations.push(
      { kind: "createEntity", entity: { id, type: "businessActor", label: id, properties: {} } },
      {
        kind: "addNodeOccurrence",
        viewId: "main",
        occurrence: {
          id,
          entityId: id,
          x: index * 17,
          y: index * 23,
          width: 140 + ((index + 1) % 3) * 30,
          height: 70 + ((index + 1) % 3) * 10,
        },
      },
    );
    if (index >= 0)
      operations.push(
        {
          kind: "createRelationship",
          relationship: {
            id: `contains-${id}`,
            type: "composition",
            sourceId: "root",
            targetId: id,
            properties: {},
          },
        },
        {
          kind: "addEdgeOccurrence",
          viewId: "main",
          occurrence: {
            id: `contains-${id}`,
            relationshipId: `contains-${id}`,
            sourceOccurrenceId: "root",
            targetOccurrenceId: id,
          },
        },
      );
  }
  if (repeats)
    operations.push(
      {
        kind: "addNodeOccurrence",
        viewId: "main",
        occurrence: {
          id: "repeat-first",
          entityId: "child-00",
          x: 900,
          y: 400,
          width: 190,
          height: 84,
        },
      },
      {
        kind: "addEdgeOccurrence",
        viewId: "main",
        occurrence: {
          id: "contains-repeat",
          relationshipId: "contains-child-00",
          sourceOccurrenceId: "root",
          targetOccurrenceId: "repeat-first",
        },
      },
    );
  for (let index = 0; index < parallel; index++)
    operations.push({
      kind: "addEdgeOccurrence",
      viewId: "main",
      occurrence: {
        id: `parallel-${index}`,
        relationshipId: "contains-child-00",
        sourceOccurrenceId: "root",
        targetOccurrenceId: "child-00",
      },
    });
  return applyOperations(
    createDocument({ id: "compact", name: "Compact", profileId: profile.id }, profile),
    profile,
    operations,
  );
}
const overlaps = (a: Bounds, b: Bounds) =>
  a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
function assertClear(bounds: readonly Bounds[]): void {
  bounds.forEach((a, index) => bounds.slice(index + 1).forEach((b) => assert(!overlaps(a, b))));
}

test("only ten true rank/band algorithms opt into wrapping; seven semantic matrices stay intact", () => {
  assert.deepEqual(
    typedViewLayouts
      .filter((layout) => layout.layerAxis)
      .map((layout) => layout.id)
      .sort(),
    [
      "archimate.capability-map",
      "archimate.consumer-stack",
      "archimate.deployment",
      "archimate.information-hierarchy",
      "archimate.motivation",
      "archimate.motivation-up",
      "archimate.organization",
      "safe.governance",
      "safe.outcome-evidence",
      "safe.work-breakdown",
    ],
  );
  assert.deepEqual(
    typedViewLayouts
      .filter((layout) => !layout.layerAxis)
      .map((layout) => layout.id)
      .sort(),
    [
      "archimate.application-cooperation",
      "archimate.implementation",
      "archimate.process-spine",
      "archimate.realization-layers",
      "archimate.traceability",
      "safe.delivery-lanes",
      "safe.pi-board",
    ],
  );
});

test("measured shelves preserve exact members, stable order and contiguous semantic ranks", () => {
  const cells: TypedLayoutCell[] = Array.from({ length: 9 }, (_, index) => ({
    id: `n${index}`,
    row: Math.floor(index / 6),
    column: index % 6,
  }));
  const envelopes = new Map(
    cells.map((cell, index) => [
      cell.id,
      { x: 0, y: 0, width: 160 + (index % 3) * 20, height: 65 + (index % 2) * 20 },
    ]),
  );
  const result = packTypedLayers(cells, envelopes, "row", 32, 640);
  assert.equal(result.positions.size, cells.length);
  assert.equal(result.wrappedLayers, 2);
  assertClear([...result.positions.values()]);
  assert.deepEqual(
    [...result.positions],
    [...packTypedLayers([...cells].reverse(), envelopes, "row", 32, 640).positions],
  );
  assert.equal(measureTypedLayerSpan(cells, result.positions, "row", 640).overflow, 0);
  const [first, second] = typedLayerGroups(cells, "row").map((group) =>
    group.map((cell) => result.positions.get(cell.id)!),
  );
  assert(
    Math.max(...first.map((bounds) => bounds.y + bounds.height)) <
      Math.min(...second.map((bounds) => bounds.y)),
  );
  assert.deepEqual(
    [...result.positions.keys()],
    cells.map((cell) => cell.id),
  );
});

test("oversized cards report irreducible overflow instead of resizing or omitting them", () => {
  const cells = [
    { id: "large", row: 0, column: 0 },
    { id: "next", row: 0, column: 1 },
  ];
  const envelopes = new Map([
    ["large", { x: 0, y: 0, width: 800, height: 90 }],
    ["next", { x: 0, y: 0, width: 160, height: 70 }],
  ]);
  const result = packTypedLayers(cells, envelopes, "row", 48, 640);
  assert.equal(result.positions.get("large")!.width, 800);
  assert.equal(result.positions.size, 2);
  assert.deepEqual(measureTypedLayerSpan(cells, result.positions, "row", 640), {
    target: 640,
    maximum: 800,
    overflow: 160,
  });
  assertClear([...result.positions.values()]);
});

test("wide organization ranks wrap in all directions with distinct occurrences, unchanged semantics and repeatable coordinates", async () => {
  for (const direction of ["down", "up", "right", "left"] as const) {
    const before = organization(),
      copy = structuredClone(before);
    const plan = await planTypedViewLayout(
      before,
      profile,
      "main",
      { ...options, direction },
      undefined,
      immediate,
    );
    const stats = plan.stats.typedRefinement!;
    assert.equal(stats.stopReason, "positions-only");
    assert(stats.iterations >= 4);
    assert.equal(
      stats.qualityAfter,
      undefined,
      "Position estimates must not claim verified routed paths.",
    );
    assert.equal(stats.placementAfter!.edgeLengthBasis, "center-and-retained-route-estimate");
    assert.equal(stats.placementAfter!.edgeLengths.edgeCount, 13);
    assert.equal(Object.keys(stats.placementAfter!.edgeLengths.byNode).length, 14);
    assert.equal(stats.placementAfter!.layerSpan!.overflow, 0);
    const after = applyOperations(before, profile, plan.operations),
      nodes = Object.values(after.views.main.nodes);
    const root = after.views.main.nodes.root,
      children = nodes.filter((node) => node.id !== "root");
    assertClear(nodes);
    const primary = direction === "down" || direction === "up" ? "y" : "x";
    assert(new Set(children.map((node) => node[primary])).size > 1);
    for (const child of children) {
      if (direction === "down") assert(root.y + root.height < child.y);
      if (direction === "up") assert(root.y > child.y + child.height);
      if (direction === "right") assert(root.x + root.width < child.x);
      if (direction === "left") assert(root.x > child.x + child.width);
    }
    assert.deepEqual(before, copy);
    assert.deepEqual(after.entities, before.entities);
    assert.deepEqual(after.relationships, before.relationships);
    assert.deepEqual(
      Object.keys(after.views.main.nodes).sort(),
      Object.keys(before.views.main.nodes).sort(),
    );
    assert.equal(after.views.main.nodes["repeat-first"].entityId, "child-00");
    assert.equal(after.views.main.layout!.layerWrapping, true);
    assert.equal(after.views.main.layout!.maxLayerSpan, 700);
    assert.equal(after.views.main.layout!.edgeLengthPriority, "longest-first");
    const repeated = await planTypedViewLayout(
      after,
      profile,
      "main",
      { ...options, direction },
      undefined,
      immediate,
    );
    assert.deepEqual(repeated.operations, [], `${direction} geometry must be stable after save.`);
  }
});

test("wrapping can be disabled and never folds realization matrix coordinates", async () => {
  const before = organization();
  const unwrapped = applyOperations(
    before,
    profile,
    (
      await planTypedViewLayout(
        before,
        profile,
        "main",
        { ...options, layerWrapping: false },
        undefined,
        immediate,
      )
    ).operations,
  );
  assert.equal(
    new Set(
      Object.values(unwrapped.views.main.nodes)
        .filter((node) => node.id !== "root")
        .map((node) => node.y + node.height / 2),
    ).size,
    1,
  );
  before.views.main.viewTypeId = "business";
  const matrix = { ...options, layoutId: "archimate.realization-layers", maxLayerSpan: 160 };
  const first = await planTypedViewLayout(before, profile, "main", matrix, undefined, immediate);
  const second = await planTypedViewLayout(
    before,
    profile,
    "main",
    { ...matrix, layerWrapping: false },
    undefined,
    immediate,
  );
  assert.deepEqual(
    applyOperations(before, profile, first.operations).views.main.nodes,
    applyOperations(before, profile, second.operations).views.main.nodes,
  );
  assert.equal(first.stats.typedRefinement!.placementAfter!.layerSpan, undefined);
  assert.equal(
    applyOperations(before, profile, first.operations).views.main.layout!.layerWrapping,
    undefined,
  );
});

test("a narrow layer target cannot fold explicit PI timebox columns or team responsibility lanes", async () => {
  const safe = new ProfileRegistry().get("safe"),
    operations: Operation[] = [{ kind: "setViewType", viewId: "main", viewTypeId: "planning" }];
  const types: Record<string, string> = {
    pi: "pi",
    teamA: "agileTeam",
    teamB: "agileTeam",
    first: "iteration",
    second: "iteration",
    third: "iteration",
  };
  for (let index = 0; index < 12; index++) types[`story${index}`] = "story";
  for (const [index, [id, type]] of Object.entries(types).entries())
    operations.push(
      { kind: "createEntity", entity: { id, type, label: id, properties: {} } },
      {
        kind: "addNodeOccurrence",
        viewId: "main",
        occurrence: { id, entityId: id, x: index * 20, y: index * 30, width: 160, height: 80 },
      },
    );
  const connect = (id: string, type: string, sourceId: string, targetId: string) =>
    operations.push(
      {
        kind: "createRelationship",
        relationship: { id, type, sourceId, targetId, properties: {} },
      },
      {
        kind: "addEdgeOccurrence",
        viewId: "main",
        occurrence: {
          id,
          relationshipId: id,
          sourceOccurrenceId: sourceId,
          targetOccurrenceId: targetId,
        },
      },
    );
  for (const id of ["first", "second", "third"]) connect(`schedule-${id}`, "schedules", "pi", id);
  for (let index = 0; index < 12; index++) {
    connect(`owner-${index}`, "delivers", index < 6 ? "teamA" : "teamB", `story${index}`);
    connect(`plan-${index}`, "plans", ["first", "second", "third"][index % 3], `story${index}`);
  }
  const before = applyOperations(
    createDocument({ id: "matrix", name: "Matrix", profileId: safe.id }, safe),
    safe,
    operations,
  );
  const matrix: TypedLayoutOptions = {
    ...options,
    layoutId: "safe.pi-board",
    direction: "right",
    maxLayerSpan: 160,
  };
  const compact = await planTypedViewLayout(before, safe, "main", matrix, undefined, immediate);
  const plain = await planTypedViewLayout(
    before,
    safe,
    "main",
    { ...matrix, layerWrapping: false },
    undefined,
    immediate,
  );
  const nodes = applyOperations(before, safe, compact.operations).views.main.nodes;
  assert.deepEqual(nodes, applyOperations(before, safe, plain.operations).views.main.nodes);
  assert.equal(compact.stats.typedRefinement!.placementAfter!.layerSpan, undefined);
  assert.equal(nodes.first.x, nodes.story0.x);
  assert.equal(nodes.second.x, nodes.story1.x);
  assert.equal(nodes.third.x, nodes.story2.x);
  assert(nodes.story0.y < nodes.story6.y);
  assertClear(Object.values(nodes));
});

test("the first compact verified placement is available before the common deadline stops later alternatives", async () => {
  let clock = 0;
  const plan = await planTypedViewLayout(organization(18), profile, "main", options, undefined, {
    now: () => clock,
    yield: async () => {},
    checkpoint: () => {
      clock = 5_001;
    },
  });
  assert.equal(plan.stats.typedRefinement!.stopReason, "budget");
  assert.equal(plan.stats.typedRefinement!.iterations, 1);
  assert.equal(plan.stats.typedRefinement!.placementAfter!.layerSpan!.overflow, 0);
  assert(plan.operations.length > 0);
  assertClear(
    Object.values(applyOperations(organization(18), profile, plan.operations).views.main.nodes),
  );
});

test("positions-only alternatives compare complete length estimates even when wrapping is disabled", async () => {
  const plan = await planTypedViewLayout(
    organization(9, false),
    profile,
    "main",
    { ...options, layerWrapping: false },
    undefined,
    immediate,
  );
  const stats = plan.stats.typedRefinement!;
  assert(stats.iterations > 1);
  assert(stats.improvements > 0);
  assert.equal(
    compareEdgeLengthSummaries(
      stats.placementAfter!.edgeLengths,
      stats.placementBefore!.edgeLengths,
    ),
    -1,
  );
});

test("the explicit longest-first versus total-first preference selects different bounded placement tradeoffs", async () => {
  const before = organization(8, false, 10);
  const longest = await planTypedViewLayout(
    before,
    profile,
    "main",
    { ...options, maxLayerSpan: 1100, edgeLengthPriority: "longest-first" },
    undefined,
    immediate,
  );
  const total = await planTypedViewLayout(
    before,
    profile,
    "main",
    { ...options, maxLayerSpan: 1100, edgeLengthPriority: "total-first" },
    undefined,
    immediate,
  );
  const a = longest.stats.typedRefinement!.placementAfter!,
    b = total.stats.typedRefinement!.placementAfter!;
  assert.equal(a.layerSpan!.overflow, 0);
  assert.equal(b.layerSpan!.overflow, 0);
  assert(a.edgeLengths.maxLength < b.edgeLengths.maxLength);
  assert(a.edgeLengths.totalLength > b.edgeLengths.totalLength);
  assert.equal(compareEdgeLengthSummaries(a.edgeLengths, b.edgeLengths, "longest-first"), -1);
  assert.equal(compareEdgeLengthSummaries(b.edgeLengths, a.edgeLengths, "total-first"), -1);
  assert.equal(a.edgeLengths.edgeCount, 18);
  assert.equal(b.edgeLengths.byNode["child-00"].edgeCount, 11);
  assertClear(Object.values(applyOperations(before, profile, longest.operations).views.main.nodes));
  assertClear(Object.values(applyOperations(before, profile, total.operations).views.main.nodes));
});

test("position estimates retain fixed manual paths and include every connection across the selected scope", async () => {
  const before = organization(8, false);
  Object.assign(before.views.main.nodes.root, { x: 0, y: 0 });
  Object.assign(before.views.main.nodes["child-00"], { x: 900, y: 0 });
  before.views.main.edges["contains-child-00"].routeMode = "manual";
  before.views.main.edges["contains-child-00"].routingPoints = [
    { x: 300, y: -400 },
    { x: 600, y: -400 },
  ];
  const fixed = structuredClone(before.views.main.edges["contains-child-00"]);
  const selected = Object.keys(before.views.main.nodes).filter(
    (id) => id !== "root" && id !== "child-00",
  );
  const plan = await planTypedViewLayout(
    before,
    profile,
    "main",
    { ...options, nodeIds: selected },
    undefined,
    immediate,
  );
  const after = applyOperations(before, profile, plan.operations),
    metrics = plan.stats.typedRefinement!.placementAfter!.edgeLengths;
  assert.deepEqual(after.views.main.nodes.root, before.views.main.nodes.root);
  assert.deepEqual(after.views.main.nodes["child-00"], before.views.main.nodes["child-00"]);
  assert.deepEqual(after.views.main.edges["contains-child-00"], fixed);
  assert.equal(metrics.edgeCount, 8);
  assert.equal(metrics.byNode.root.edgeCount, 8);
  assert.equal(Object.keys(metrics.byNode).length, 9);
  assert(metrics.byNode["child-00"].totalLength > 1000);
  assertClear(Object.values(after.views.main.nodes));
});

test("routed wide layers retain a complete verified compact checkpoint and exact whole-visible length metrics", async () => {
  const before = organization(8, false);
  const plan = await planTypedViewLayout(before, profile, "main", {
    ...options,
    maxLayerSpan: 650,
    routeEdges: true,
  });
  const stats = plan.stats.typedRefinement!,
    quality = stats.qualityAfter!;
  assert(quality.complete);
  assert.equal(quality.invalidRoutes, 0);
  assert.equal(quality.obstacleViolations, 0);
  assert.equal(quality.selfIntersections, 0);
  assert.equal(quality.edgeLengths.edgeCount, 8);
  assert.equal(quality.edgeLengths.byNode.root.edgeCount, 8);
  assert.equal(quality.layerSpan!.overflow, 0);
  assert.equal(stats.placementAfter, undefined);
  assert(stats.elapsedMs <= 5000);
  assertClear(Object.values(applyOperations(before, profile, plan.operations).views.main.nodes));
});
