import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { projectOptimisticOperations } from "../client/optimistic-projection.js";
import { viewRoutePoints } from "../client/view-route-geometry.js";
import type { ModelDocument, Operation, Profile } from "../contracts.js";
import { applyOperations, createDocument } from "../domain.js";
import { routeEditsForBoundsChanges } from "../edge-route-editing.js";
import { EdgeSpacingIndex, edgeSpacingConflict, minimumEdgeDistance } from "../edge-spacing.js";
import { restoreOperations } from "../editing.js";
import { portsForView } from "../port-placement.js";
import { ALL_VIEW_ID, projectView } from "../projections.js";
import { planSchematicLayout } from "../schematic-layout.js";
import { routeSchematicEdgesSync } from "../schematic-routing.js";
import type { SchematicRoutedEdge } from "../schematic-sharing.js";
import type { SchematicEdge, SchematicNode } from "../schematic-types.js";
import {
  createTypedRouteQualityContext,
  measureTypedRoutePair,
  prepareTypedRoute,
  scoreTypedRoutes,
} from "../typed-layout/route-quality.js";

const profile: Profile = {
  id: "edge-gap",
  version: "1.0.0",
  label: "Edge gap",
  description: "",
  constraints: [],
  nodeTypes: [{ id: "box", label: "Box", shape: "rect", color: "#333" }],
  edgeTypes: [{ id: "flow", label: "Flow", sources: ["box"], targets: ["box"] }],
};
const node = (id: string, x: number, y: number): SchematicNode => {
  const occurrence = { id, entityId: id, x, y, width: 100, height: 70 };
  return {
    occurrence,
    type: profile.nodeTypes[0],
    envelope: occurrence,
    ports: [],
    band: { id: "", order: 0 },
  };
};
const edge = (id: string, source = `${id}-s`, target = `${id}-t`): SchematicEdge => ({
  occurrence: {
    id,
    relationshipId: id,
    sourceOccurrenceId: source,
    targetOccurrenceId: target,
    routeMode: "auto",
  },
  relationship: {
    id,
    type: "flow",
    sourceId: source,
    targetId: target,
    properties: {},
    label: "Same title",
  },
  type: profile.edgeTypes[0],
  role: { role: "association", direction: "forward" },
  caption: "",
});
const path = (id: string, y: number, reverse = false): SchematicRoutedEdge => ({
  edge: edge(id),
  points: reverse
    ? [
        { x: 500, y },
        { x: 0, y },
      ]
    : [
        { x: 0, y },
        { x: 500, y },
      ],
});
function documentFixture(): ModelDocument {
  const document = createDocument({ id: "edge-gap", name: "Edge gap" }, profile);
  document.views.main.layout = { connectionRouting: "perpendicular", minimumEdgeDistance: 24 };
  for (const value of [
    node("a", 0, 0),
    node("b", 500, 0),
    node("c", 0, 180),
    node("d", 500, 180),
  ]) {
    document.entities[value.occurrence.id] = {
      id: value.occurrence.id,
      type: "box",
      label: value.occurrence.id,
      properties: {},
    };
    document.views.main.nodes[value.occurrence.id] = value.occurrence;
  }
  for (const value of [edge("ab", "a", "b"), edge("cd", "c", "d")]) {
    document.relationships[value.occurrence.id] = value.relationship;
    document.views.main.edges[value.occurrence.id] = value.occurrence;
  }
  return document;
}
function displayed(document: ModelDocument): SchematicRoutedEdge[] {
  const view = document.views.main,
    ports = portsForView(document, profile, view);
  return Object.values(view.edges).map((occurrence) => ({
    edge: {
      ...edge(occurrence.id),
      occurrence,
      relationship: document.relationships[occurrence.relationshipId],
    },
    points: viewRoutePoints(
      document,
      occurrence,
      view.nodes[occurrence.sourceOccurrenceId],
      view.nodes[occurrence.targetOccurrenceId],
      ports,
      profile.nodeTypes[0],
      profile.nodeTypes[0],
      view.layout,
    ),
  }));
}

test("editor maintenance neither schedules nor reports a settled-view spacing scan", () => {
  const editor = readFileSync(new URL("../client/main.ts", import.meta.url), "utf8");
  const scans = editor.match(/connectionSpacingWarnings|EdgeSpacingIndex|edgeSpacingConflict/g);
  assert.equal(scans, null, "Only routing should check edge spacing, not editor maintenance");
  assert(!editor.includes('"connection-spacing"'));
  assert(!editor.includes('"Connection spacing"'));
});

test("parallel runs respect the selected positive gap in either traversal direction", () => {
  for (const distance of [4, 18, 24, 120])
    for (const reverse of [false, true]) {
      assert(edgeSpacingConflict(path("a", 0), path("b", distance - 1, reverse), distance));
      assert.equal(
        edgeSpacingConflict(path("a", 0), path("b", distance, reverse), distance),
        undefined,
      );
    }
  for (const value of [0, 3, 121, NaN, Infinity]) assert.throws(() => minimumEdgeDistance(value));
});

test("positive spacing separates same-title/type bundles after their short shared-node fan", () => {
  const first = {
    edge: edge("first", "source", "target"),
    points: [
      { x: 0, y: 0 },
      { x: 400, y: 0 },
    ],
  };
  const second = {
    edge: edge("second", "source", "target"),
    points: [
      { x: 0, y: 0 },
      { x: 400, y: 0 },
    ],
  };
  assert(
    edgeSpacingConflict(first, second, 18),
    "semantic equality does not permit a long shared trunk",
  );
  assert(
    edgeSpacingConflict(
      {
        ...first,
        points: [
          { x: 0, y: 0 },
          { x: 20, y: 0 },
        ],
      },
      {
        ...second,
        points: [
          { x: 0, y: 0 },
          { x: 20, y: 0 },
        ],
      },
      18,
    ),
    "terminal exemptions never swallow an entire short route",
  );
});

test("a common endpoint fan is bounded; unrelated near endpoints and short runs are checked", () => {
  const first = {
    edge: edge("first", "source", "a"),
    points: [
      { x: 0, y: 0 },
      { x: 20, y: 0 },
      { x: 20, y: 100 },
      { x: 200, y: 100 },
    ],
  };
  const second = {
    edge: edge("second", "source", "b"),
    points: [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: -100 },
      { x: 200, y: -100 },
    ],
  };
  assert.equal(edgeSpacingConflict(first, second, 18, undefined, "all"), undefined);
  assert(
    edgeSpacingConflict(
      {
        edge: edge("x"),
        points: [
          { x: 0, y: 0 },
          { x: 10, y: 0 },
        ],
      },
      {
        edge: edge("y"),
        points: [
          { x: 0, y: 10 },
          { x: 10, y: 10 },
        ],
      },
      18,
    ),
  );
});

test("near-node overlap policies compare exact relationship types without allowing a long shared trunk", () => {
  const first = {
    edge: edge("first", "source", "a"),
    points: [
      { x: 0, y: 0 },
      { x: 20, y: 0 },
      { x: 20, y: 100 },
      { x: 200, y: 100 },
    ],
  };
  const same = {
    edge: edge("second", "source", "b"),
    points: [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: -100 },
      { x: 200, y: -100 },
    ],
  };
  const different = {
    ...same,
    edge: { ...same.edge, relationship: { ...same.edge.relationship, type: "Flow" } },
  };
  assert(edgeSpacingConflict(first, same, 18, undefined, "none"));
  assert.equal(edgeSpacingConflict(first, same, 18, undefined, "all"), undefined);
  assert.equal(edgeSpacingConflict(first, different, 18, undefined, "all"), undefined);
  assert.equal(edgeSpacingConflict(first, same, 18, undefined, "by-type"), undefined);
  assert(
    edgeSpacingConflict(first, different, 18, undefined, "by-type"),
    "matching is exact and case-sensitive",
  );
  for (const policy of ["all", "by-type", "none"] as const) {
    const trunk = [
      { x: 0, y: 0 },
      { x: 400, y: 0 },
    ];
    assert(
      edgeSpacingConflict(
        { ...first, points: trunk },
        { ...same, points: trunk },
        18,
        undefined,
        policy,
      ),
    );
  }
});

test("perpendicular point crossings are separate from parallel-track clearance and the index copies coordinates", () => {
  const first = path("first", 0),
    index = new EdgeSpacingIndex(24);
  index.add(first);
  Object.assign(first.points[0], { y: -500 });
  assert(index.problem(path("near", 20)));
  assert.equal(
    index.problem({
      edge: edge("cross"),
      points: [
        { x: 250, y: -100 },
        { x: 250, y: 100 },
      ],
    }),
    undefined,
  );
});

test("the bounded router separates parallel/facing edges without moving node bodies or assigning styles", () => {
  const nodes = [node("a", 0, 0), node("b", 500, 0)].map((value) => ({
    ...value,
    occurrence: { ...value.occurrence, height: 200 },
    envelope: { ...value.envelope, height: 200 },
  }));
  for (const distance of [8, 24, 48]) {
    const edges = [edge("one", "a", "b"), edge("two", "a", "b"), edge("back", "b", "a")];
    const before = structuredClone({ nodes, edges });
    const result = routeSchematicEdgesSync(nodes, edges, { minimumEdgeDistance: distance });
    assert.deepEqual(result.failed, [], result.warnings.join("\n"));
    for (const [i, first] of edges.entries())
      for (const second of edges.slice(i + 1))
        assert.equal(
          edgeSpacingConflict(
            { edge: first, points: result.paths[first.occurrence.id] },
            { edge: second, points: result.paths[second.occurrence.id] },
            distance,
          ),
          undefined,
        );
    for (const geometry of Object.values(result.edges))
      assert.equal(Object.hasOwn(geometry, "routing"), false, "view inheritance remains absent");
    assert.deepEqual({ nodes, edges }, before);
  }
});

test("view defaults persist on empty views and inherited smooth/direct edges never become perpendicular", async () => {
  const empty = createDocument({ id: "empty-gap", name: "Empty" }, profile);
  for (const connectionRouting of ["smooth", "direct", "perpendicular"] as const) {
    const plan = await planSchematicLayout(empty, profile, "main", {
      operation: "route-only",
      arrangement: "banded",
      direction: "right",
      spacing: 72,
      caption: "hidden",
      connectionRouting,
      minimumEdgeDistance: 30,
    });
    const after = applyOperations(empty, profile, plan.operations);
    assert.equal(after.views.main.layout?.connectionRouting, connectionRouting);
    assert.equal(after.views.main.layout?.minimumEdgeDistance, 30);
  }
  for (const connectionRouting of ["smooth", "direct"] as const) {
    const before = documentFixture();
    before.views.main.layout = { connectionRouting };
    const plan = await planSchematicLayout(before, profile, "main", {
      operation: "route-only",
      arrangement: "banded",
      direction: "right",
      spacing: 72,
      caption: "hidden",
    });
    const after = applyOperations(before, profile, plan.operations);
    for (const occurrence of Object.values(after.views.main.edges)) {
      assert.equal(occurrence.routing, undefined);
      assert.deepEqual(occurrence.routingPoints ?? [], []);
    }
  }
});

test("a finite plan honors explicit edge styles while inherited perpendicular geometry is repeatable", async () => {
  const before = documentFixture();
  before.views.main.edges.cd.routing = "smooth";
  const options = {
    operation: "route-only" as const,
    arrangement: "banded" as const,
    direction: "right" as const,
    spacing: 72,
    caption: "hidden" as const,
  };
  const plan = await planSchematicLayout(before, profile, "main", options);
  assert.equal(plan.stats.failedEdges, 0, plan.warnings.join("\n"));
  const after = applyOperations(before, profile, plan.operations);
  assert.equal(after.views.main.edges.ab.routing, undefined);
  assert.equal(after.views.main.edges.cd.routing, "smooth");
  const again = await planSchematicLayout(after, profile, "main", options);
  assert.deepEqual(
    again.operations,
    [],
    "a saved route satisfying the same clearance remains unchanged",
  );
});

test("changing the overlap policy invalidates saved common fans before reusing automatic paths", () => {
  const nodes = [node("source", 0, 200), node("a", 600, 0), node("b", 600, 400)];
  const edges = [edge("one", "source", "a"), edge("two", "source", "b")];
  const first = routeSchematicEdgesSync(nodes, edges, {
    edgeOverlap: "all",
    minimumEdgeDistance: 18,
  });
  assert.deepEqual(first.failed, []);
  const saved = edges.map((value) => ({
    ...value,
    occurrence: { ...value.occurrence, ...first.edges[value.occurrence.id] },
  }));
  const strict = routeSchematicEdgesSync(nodes, saved, {
    reuseRoutes: true,
    edgeOverlap: "none",
    minimumEdgeDistance: 18,
  });
  assert.deepEqual(strict.failed, [], strict.warnings.join("\n"));
  assert(
    strict.invalidatedRoutes > 0,
    "a saved shared departure must be rechecked under Never overlap",
  );
  assert.equal(
    edgeSpacingConflict(
      { edge: edges[0], points: strict.paths.one },
      { edge: edges[1], points: strict.paths.two },
      18,
    ),
    undefined,
  );
});

test("view-default application protects explicit paths, with a separate request for explicit perpendicular spacing repairs", async () => {
  const before = documentFixture(),
    view = before.views.main;
  view.edges.ab.routing = "orthogonal-rounded";
  view.edges.cd.routing = "orthogonal-rounded";
  view.edges.ab.routingPoints = [
    { x: 120, y: 35 },
    { x: 120, y: 100 },
    { x: 480, y: 100 },
    { x: 480, y: 35 },
  ];
  view.edges.cd.routingPoints = [
    { x: 140, y: 215 },
    { x: 140, y: 108 },
    { x: 460, y: 108 },
    { x: 460, y: 215 },
  ];
  const options = {
    operation: "route-only" as const,
    arrangement: "banded" as const,
    direction: "right" as const,
    spacing: 72,
    caption: "hidden" as const,
    inheritedOnly: true,
    connectionRouting: "smooth" as const,
    minimumEdgeDistance: 30,
  };
  const shape = applyOperations(
    before,
    profile,
    (await planSchematicLayout(before, profile, "main", options)).operations,
  );
  assert.deepEqual(
    shape.views.main.edges,
    before.views.main.edges,
    "changing the view shape does not clear explicit bends",
  );
  const plan = await planSchematicLayout(before, profile, "main", {
    ...options,
    includeExplicitPerpendicular: true,
  });
  assert.equal(plan.stats.failedEdges, 0, plan.warnings.join("\n"));
  const spaced = applyOperations(before, profile, plan.operations),
    routes = displayed(spaced);
  assert.equal(edgeSpacingConflict(routes[0], routes[1], 30), undefined);
  for (const occurrence of Object.values(spaced.views.main.edges))
    assert.equal(occurrence.routing, "orthogonal-rounded");
});

test("moving nodes keeps direct/smooth/polyline overrides and route protection untouched", () => {
  for (const routing of ["smooth", "polyline"] as const) {
    const before = documentFixture();
    before.views.main.edges.ab.routing = routing;
    before.views.main.edges.ab.routingPoints = [{ x: 250, y: -100 }];
    const operation: Operation = {
      kind: "updateNodeOccurrence",
      viewId: "main",
      occurrenceId: "a",
      bounds: { x: 20, y: 40, width: 100, height: 70 },
    };
    const after = applyOperations(before, profile, [operation]);
    assert.equal(after.views.main.edges.ab.routing, routing);
    assert.equal(after.views.main.edges.ab.routeMode, "auto");
    assert.deepEqual(
      after.views.main.edges.ab.routingPoints,
      before.views.main.edges.ab.routingPoints,
    );
  }
});

test("automatic perpendicular movement uses one deterministic normalized edit and exact undo", async () => {
  const original = documentFixture();
  const plan = await planSchematicLayout(original, profile, "main", {
    operation: "route-only",
    arrangement: "banded",
    direction: "right",
    spacing: 72,
    caption: "hidden",
  });
  const before = applyOperations(original, profile, plan.operations),
    frozen = structuredClone(before);
  const operations: Operation[] = [
    {
      kind: "updateNodeOccurrence",
      viewId: "main",
      occurrenceId: "c",
      bounds: { x: 0, y: 105, width: 100, height: 70 },
    },
  ];
  const after = applyOperations(before, profile, operations);
  assert.deepEqual(
    projectOptimisticOperations(before, operations, profile).document.views,
    after.views,
  );
  assert.equal(after.views.main.edges.cd.routing, undefined);
  assert.equal(after.views.main.edges.cd.routeMode, "auto");
  const routes = displayed(after);
  assert.equal(edgeSpacingConflict(routes[0], routes[1], 24), undefined);
  const restored = applyOperations(after, profile, restoreOperations(after, before, profile));
  assert.deepEqual(restored.views, before.views);
  assert.deepEqual(before, frozen);
});

test("new inherited perpendicular auto edges get routes, while explicit saved geometry wins", () => {
  const before = documentFixture();
  delete before.views.main.edges.ab;
  before.entities.blocker = { id: "blocker", type: "box", label: "Blocker", properties: {} };
  before.views.main.nodes.blocker = {
    id: "blocker",
    entityId: "blocker",
    x: 230,
    y: 0,
    width: 100,
    height: 70,
  };
  const occurrence = edge("ab", "a", "b").occurrence;
  const operations: Operation[] = [{ kind: "addEdgeOccurrence", viewId: "main", occurrence }];
  const after = applyOperations(before, profile, operations);
  assert.equal(after.views.main.edges.ab.routing, undefined);
  assert.equal(after.views.main.edges.ab.routeMode, "auto");
  assert(
    after.views.main.edges.ab.routingPoints?.length,
    "a new automatic edge routes around the existing obstacle",
  );
  const saved = [
    { x: 270, y: -90 },
    { x: 400, y: -90 },
  ];
  const explicit = applyOperations(before, profile, [
    {
      kind: "addEdgeOccurrence",
      viewId: "main",
      occurrence: { ...occurrence, routingPoints: saved },
    },
  ]);
  assert.deepEqual(explicit.views.main.edges.ab.routingPoints, saved);
});

test("new All-view relationships inherit perpendicular routing without a raw style override", () => {
  const before = documentFixture();
  before.allLayout = {
    edges: {},
    layout: { connectionRouting: "perpendicular", minimumEdgeDistance: 24 },
    nodes: Object.fromEntries(
      Object.entries(before.views.main.nodes).map(([id, value]) => [
        id,
        { x: value.x, y: value.y, width: value.width, height: value.height },
      ]),
    ),
  };
  const after = applyOperations(before, profile, [
    {
      kind: "createRelationship",
      relationship: { id: "ad", type: "flow", sourceId: "a", targetId: "d", properties: {} },
    },
    { kind: "updateEdgeOccurrence", viewId: ALL_VIEW_ID, occurrenceId: "ad", routeMode: "auto" },
  ]);
  const occurrence = projectView(after, profile, ALL_VIEW_ID).edges.ad;
  assert.equal(occurrence.routing, undefined);
  assert.equal(occurrence.routeMode, "auto");
  assert(
    occurrence.routingPoints?.length,
    "the newly projected diagonal endpoint pair receives perpendicular controls",
  );
});

test("quality counts insufficient positive gaps independently from exact overlap and crossings", () => {
  const nodes = [
    node("a-s", -100, -35),
    node("a-t", 500, -35),
    node("b-s", -100, -15),
    node("b-t", 500, -15),
  ];
  const quality = scoreTypedRoutes({
    nodes,
    routes: [path("a", 0), path("b", 20)],
    minimumEdgeDistance: 24,
  });
  assert.equal(quality.overlaps, 0);
  assert.equal(quality.crossings, 0);
  assert.equal(quality.spacingViolations, 1);
  assert.equal(quality.spacingDeficit, 4);
});

test("quality honors the same bounded all/by-type/none endpoint fan policy regardless of titles", () => {
  const first = {
    edge: edge("first", "source", "a"),
    points: [
      { x: 0, y: 0 },
      { x: 20, y: 0 },
      { x: 20, y: 100 },
      { x: 200, y: 100 },
    ],
  };
  const second = {
    edge: { ...edge("second", "source", "b"), groupingTitle: "Different title" },
    points: [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: -100 },
      { x: 200, y: -100 },
    ],
  };
  for (const policy of ["all", "by-type", "none"] as const)
    for (const sameType of [false, true]) {
      const other = {
        ...second,
        edge: {
          ...second.edge,
          relationship: { ...second.edge.relationship, type: sameType ? "flow" : "Flow" },
        },
      };
      const context = createTypedRouteQualityContext([], 18, policy);
      const score = measureTypedRoutePair(
        prepareTypedRoute(first, context),
        prepareTypedRoute(other, context),
      );
      const permitted = policy === "all" || (policy === "by-type" && sameType);
      assert.equal(score.overlaps === 0, permitted, `${policy}/${sameType}`);
      assert.equal(score.spacingViolations === 0, permitted, `${policy}/${sameType}`);
      const trunk = [
        { x: 0, y: 0 },
        { x: 400, y: 0 },
      ];
      const long = measureTypedRoutePair(
        prepareTypedRoute({ ...first, points: trunk }, context),
        prepareTypedRoute({ ...other, points: trunk }, context),
      );
      assert(
        long.overlaps > 0 && long.spacingViolations > 0,
        "No policy exempts a long common trunk.",
      );
    }
});

test("a blocked automatic repair reports a limitation and never changes routing metadata", () => {
  const before = documentFixture(),
    after = structuredClone(before),
    warnings: string[] = [];
  after.views.main.nodes.a.x = 500;
  after.views.main.nodes.a.y = 0;
  const patches = routeEditsForBoundsChanges(
    before,
    after,
    profile,
    [
      {
        kind: "updateNodeOccurrence",
        viewId: "main",
        occurrenceId: "a",
        bounds: { x: 500, y: 0, width: 100, height: 70 },
      },
    ],
    warnings,
  );
  assert(warnings.length, "the impossible occupied departure must not be reported as clean");
  for (const patch of patches) {
    assert.equal(Object.hasOwn(patch, "routing"), false);
    assert.equal(Object.hasOwn(patch, "routeMode"), false);
  }
});
