import assert from "node:assert/strict";
import test from "node:test";
import { OptimisticEdits } from "../client/optimistic-edits.js";
import {
  canRebaseOptimisticOperations,
  optimisticGuardChangeExplained,
  projectOptimisticOperations,
} from "../client/optimistic-projection.js";
import type { ModelDocument, ModelSnapshot, Operation, Profile } from "../contracts.js";
import { applyOperations, createDocument } from "../domain.js";
import { ALL_VIEW_ID } from "../projections.js";

const profile: Profile = {
  id: "routing-guards",
  version: "1.0.0",
  label: "Routing guards",
  description: "",
  constraints: [],
  nodeTypes: [{ id: "box", label: "Box", shape: "rect", color: "#444" }],
  edgeTypes: [{ id: "flow", label: "Flow", sources: ["box"], targets: ["box"] }],
};
function fixture(): ModelDocument {
  const document = createDocument({ id: "routing-guards", name: "Routing guards" }, profile),
    view = document.views.main;
  view.layout = {
    connectionRouting: "perpendicular",
    minimumEdgeDistance: 24,
    edgeOverlap: "none",
  };
  for (const [id, x, y] of [
    ["a", 0, 0],
    ["b", 500, 0],
    ["c", 0, 200],
    ["d", 500, 200],
  ] as const) {
    document.entities[id] = { id, type: "box", label: id, properties: {} };
    view.nodes[id] = { id, entityId: id, x, y, width: 100, height: 70 };
  }
  for (const [id, sourceId, targetId] of [
    ["ab", "a", "b"],
    ["cd", "c", "d"],
  ] as const) {
    document.relationships[id] = { id, type: "flow", sourceId, targetId, properties: {} };
    view.edges[id] = {
      id,
      relationshipId: id,
      sourceOccurrenceId: sourceId,
      targetOccurrenceId: targetId,
      routeMode: id === "ab" ? "auto" : "manual",
      routingPoints: [],
    };
  }
  return document;
}
const move: Operation = {
  kind: "updateNodeOccurrence",
  viewId: "main",
  occurrenceId: "a",
  bounds: { x: 20, y: 0, width: 100, height: 70 },
};
const snapshot = (document: ModelDocument, generation = 1): ModelSnapshot => ({
  document,
  checksum: `guard-${generation}`,
  projectionEpoch: "guard",
  projectionGeneration: generation,
  persistence: { source: "committed", index: "fresh" },
});

test("a queued automatic perpendicular move guards unrelated fixed routes, obstacles, ports, preferences, and membership", () => {
  const before = fixture(),
    frozen = structuredClone(before);
  const changes: [string, (document: ModelDocument) => void][] = [
    [
      "manual route",
      (document) => {
        document.views.main.edges.cd.routingPoints = [{ x: 250, y: 100 }];
      },
    ],
    [
      "unrelated obstacle",
      (document) => {
        document.views.main.nodes.c.y = 80;
      },
    ],
    [
      "node ports",
      (document) => {
        document.entities.c.ports = [
          { id: "p", label: "A wide attached port", side: "right", direction: "both" },
        ];
      },
    ],
    [
      "port placement",
      (document) => {
        document.views.main.nodeHints = { c: { ports: { p: { side: "left" } } } };
      },
    ],
    [
      "node-edge gap",
      (document) => {
        document.views.main.layout!.minimumNodeEdgeDistance = 40;
      },
    ],
    [
      "minimum gap",
      (document) => {
        document.views.main.layout!.minimumEdgeDistance = 40;
      },
    ],
    [
      "overlap policy",
      (document) => {
        document.views.main.layout!.edgeOverlap = "all";
      },
    ],
    [
      "view style",
      (document) => {
        document.views.main.layout!.connectionRouting = "smooth";
      },
    ],
    [
      "new obstacle",
      (document) => {
        document.entities.wall = { id: "wall", type: "box", label: "Wall", properties: {} };
        document.views.main.nodes.wall = {
          id: "wall",
          entityId: "wall",
          x: 240,
          y: -20,
          width: 100,
          height: 100,
        };
      },
    ],
  ];
  const projection = projectOptimisticOperations(before, [move], profile);
  assert(
    projection.guards.some((guard) => guard.path.join("/") === "views/main/nodes/c"),
    "Even an unchanged reused route reads obstacles.",
  );
  for (const [label, change] of changes) {
    const latest = structuredClone(before);
    change(latest);
    assert.equal(canRebaseOptimisticOperations(before, latest, [move], profile), false, label);
  }
  assert.deepEqual(before, frozen);
});

test("routing guards permit unrelated titles, properties, route labels, and other views", () => {
  const before = fixture(),
    latest = structuredClone(before);
  latest.entities.a.label = "New endpoint title";
  latest.entities.c.label = "New obstacle title";
  latest.entities.c.properties.note = "Documentation";
  latest.relationships.cd.label = "New relationship title";
  latest.relationships.cd.properties.note = "No geometry change";
  latest.views.main.layout!.minimumNodeDistance = 90;
  latest.views.main.name = "Renamed view";
  latest.views.main.edges.cd.labelPlacement = { segment: 0, ratio: 0.2, offset: 50 };
  latest.views.other = { id: "other", name: "Other", nodes: {}, edges: {} };
  assert.equal(canRebaseOptimisticOperations(before, latest, [move], profile), true);
});

test("All-view automatic movement captures projected obstacle geometry and inherited preferences", () => {
  const before = fixture();
  before.allLayout = {
    nodes: Object.fromEntries(
      Object.entries(before.views.main.nodes).map(([id, { x, y, width, height }]) => [
        id,
        { x, y, width, height },
      ]),
    ),
    edges: {
      ab: { routeMode: "auto", routingPoints: [] },
      cd: { routeMode: "manual", routingPoints: [] },
    },
    layout: { ...before.views.main.layout },
  };
  const operation: Operation = { ...move, viewId: ALL_VIEW_ID };
  const latest = structuredClone(before);
  latest.allLayout!.nodes.c.y = 80;
  assert.equal(canRebaseOptimisticOperations(before, latest, [operation], profile), false);
  const labels = structuredClone(before);
  labels.entities.c.label = "Other title";
  assert.equal(canRebaseOptimisticOperations(before, labels, [operation], profile), true);
});

test("a foreign manual-route change blocks queued moves but an own pending route is a dependency", () => {
  const before = fixture(),
    base = snapshot(before);
  const edits = new OptimisticEdits({ snapshot: base, profile });
  edits.enqueue("move", [move]);
  const route: Operation = {
    kind: "updateEdgeOccurrence",
    viewId: "main",
    occurrenceId: "cd",
    routingPoints: [{ x: 250, y: 100 }],
  };
  edits.observe(snapshot(applyOperations(before, profile, [route]), 2));
  assert.equal(edits.get("move")?.status, "conflict");
  assert.equal(edits.prepare("move"), undefined);
  const own = new OptimisticEdits({ snapshot: base, profile });
  own.enqueue("route", [route]);
  own.sending("route");
  own.enqueue("move", [move]);
  assert(own.get("move")?.dependsOn.includes("route"));
  const saved = snapshot(applyOperations(before, profile, [route]), 2);
  own.observe(saved);
  assert.equal(own.get("move")?.status, "queued");
  own.confirm("route", saved);
  assert(own.prepare("move"));
});

test("an own membership write cannot explain a different concurrent obstacle addition", () => {
  const document = fixture();
  const guard = { path: ["@keys", "views", "main", "nodes"], value: ["a", "b"] };
  const ownWrites = [["views", "main", "nodes", "c"]];
  assert.equal(
    optimisticGuardChangeExplained(document, guard, ownWrites),
    false,
    "The extra d member remains foreign.",
  );
  assert.equal(
    optimisticGuardChangeExplained(document, guard, [
      ...ownWrites,
      ["views", "main", "nodes", "d"],
    ]),
    true,
  );
});
