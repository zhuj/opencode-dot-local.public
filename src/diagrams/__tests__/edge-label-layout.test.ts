import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import { composeModelProfile } from "../composition.js";
import type { ModelDocument, Operation, Point } from "../contracts.js";
import { applyOperations, createDocument } from "../domain.js";
import { edgeLabelBindings, resolveEdgeLabelGeometry } from "../edge-label-geometry.js";
import { edgeLabelLayoutInput, edgeLabelLayoutOptions } from "../edge-label-layout.js";
import { routeEditsForBoundsChanges } from "../edge-route-editing.js";
import { planFiniteLayout } from "../finite-layout.js";
import { planViewLayout } from "../layout.js";
import { ProfileRegistry } from "../profiles.js";
import { projectView } from "../projections.js";
import { relationObjectId } from "../relation-objects.js";
import { planSchematicLayout } from "../schematic-layout.js";
import { planTypedViewLayout } from "../typed-layout/engine.js";

const registry = new ProfileRegistry();
const profile = composeModelProfile(
  { profile: { id: "archimate4", version: registry.get("archimate4").version } },
  registry.list(),
);
const annotation = profile.nodeTypes.find((type) => type.special === "annotation")!.id;
const annotates = profile.edgeTypes.find((type) => type.universalKind === "annotates")!.id;
const relation = relationObjectId("flow");

function fixture(): ModelDocument {
  const operations: Operation[] = [];
  for (const [id, type, x, y] of [
    ["a", "process", 40, 300],
    ["b", "process", 600, 300],
    ["note", annotation, 300, 0],
  ] as const)
    operations.push(
      {
        kind: "createEntity",
        entity: {
          id,
          type,
          label: id,
          properties: type === annotation ? { text: "Explain delivery" } : {},
        },
      },
      {
        kind: "addNodeOccurrence",
        viewId: "main",
        includeRelations: false,
        occurrence: { id, entityId: id, x, y, width: 160, height: 80 },
      },
    );
  operations.push(
    {
      kind: "createRelationship",
      relationship: {
        id: "flow",
        type: "flow",
        sourceId: "a",
        targetId: "b",
        label: "Delivers request",
        properties: {},
      },
    },
    {
      kind: "addEdgeOccurrence",
      viewId: "main",
      occurrence: {
        id: "flow",
        relationshipId: "flow",
        sourceOccurrenceId: "a",
        targetOccurrenceId: "b",
        routing: "polyline",
        routeMode: "auto",
      },
    },
    {
      kind: "addNodeOccurrence",
      viewId: "main",
      includeRelations: false,
      occurrence: { id: "anchor", entityId: relation, x: 5000, y: 6000, width: 180, height: 90 },
    },
    {
      kind: "addNodeOccurrence",
      viewId: "main",
      includeRelations: false,
      occurrence: { id: "card", entityId: relation, x: 900, y: 100, width: 180, height: 90 },
    },
    {
      kind: "updateViewLayout",
      viewId: "main",
      settings: { caption: "label", connectionRouting: "perpendicular" },
      nodeHints: { anchor: { edgeOccurrenceId: "flow" } },
    },
    {
      kind: "createRelationship",
      relationship: {
        id: "explanation",
        type: annotates,
        sourceId: "note",
        targetId: relation,
        properties: {},
      },
    },
    {
      kind: "addEdgeOccurrence",
      viewId: "main",
      occurrence: {
        id: "explanation",
        relationshipId: "explanation",
        sourceOccurrenceId: "note",
        targetOccurrenceId: "anchor",
        routing: "orthogonal-rounded",
        routeMode: "auto",
        routingPoints: [
          { x: 380, y: 180 },
          { x: 400, y: 180 },
        ],
      },
    },
  );
  const base = applyOperations(
    createDocument({ id: "edge-label-layout", name: "Edge label layout" }, profile),
    profile,
    operations.slice(0, 8),
  );
  return applyOperations(base, profile, operations.slice(8));
}

function writtenNodes(operations: readonly Operation[]): string[] {
  return operations.flatMap((operation) =>
    operation.kind === "updateNodeOccurrence"
      ? [operation.occurrenceId]
      : operation.kind === "updateViewLayout"
        ? Object.keys(operation.nodes ?? {})
        : [],
  );
}

function assertOnBorder(
  point: Point,
  node: { x: number; y: number; width: number; height: number },
): void {
  const dx = Math.abs((point.x - node.x - node.width / 2) / (node.width / 2));
  const dy = Math.abs((point.y - node.y - node.height / 2) / (node.height / 2));
  assert(
    Math.abs(Math.max(dx, dy) - 1) < 0.001,
    "The dependent route reaches the current caption border.",
  );
}

test("ordinary and enhanced layout omit label anchors while retaining independent relation cards", async () => {
  for (const algorithm of ["grid", "layered-enhanced"] as const) {
    const document = fixture(),
      original = structuredClone(document);
    const plan = await planFiniteLayout(document, profile, "main", {
      algorithm,
      direction: "right",
      spacing: 64,
    });
    assert(plan.operations.length);
    assert(!writtenNodes(plan.operations).includes("anchor"));
    assert(writtenNodes(plan.operations).includes("card"));
    const next = applyOperations(document, profile, plan.operations);
    assert.deepEqual(next.views.main!.nodes.anchor, document.views.main!.nodes.anchor);
    assert.deepEqual(next.entities, document.entities);
    assert.deepEqual(next.relationships, document.relationships);
    assert.deepEqual(Object.keys(next.views.main!.nodes), Object.keys(document.views.main!.nodes));
    const resolved = resolveEdgeLabelGeometry(next, profile, projectView(next, profile, "main"));
    assertOnBorder(resolved.routes.get("explanation")!.at(-1)!, resolved.nodes.anchor!);
    assert(
      resolved.nodes.anchor!.x < 5000,
      "Saved placeholder coordinates never become a layout card.",
    );
    assert.deepEqual(document, original, "Planning must be read-only.");
  }
});

test("all-model layout leaves canonical relationship objects derived and never returns semantic writes", () => {
  const document = fixture(),
    original = structuredClone(document);
  const view = projectView(document, profile, "@all");
  assert.equal(edgeLabelBindings(document, view).get(relation), "flow");
  const plan = planViewLayout(document, profile, "@all", {
    algorithm: "grid",
    direction: "right",
    spacing: 72,
  });
  assert(!writtenNodes(plan.operations).includes(relation));
  assert(
    plan.operations.every((operation) =>
      ["updateViewLayout", "updateNodeOccurrence", "updateEdgeOccurrence"].includes(operation.kind),
    ),
  );
  const next = applyOperations(document, profile, plan.operations);
  assert.deepEqual(next.entities, document.entities);
  assert.deepEqual(next.relationships, document.relationships);
  assert.deepEqual(document, original);
});

test("typed placement keeps label endpoints out of process cells and retains view membership", async () => {
  const document = fixture();
  document.views.main!.viewTypeId = "process";
  const plan = await planTypedViewLayout(document, profile, "main", {
    algorithm: "typed",
    layoutId: "archimate.process-spine",
    direction: "right",
    spacing: 64,
    routeEdges: false,
    preserveManualRoutes: false,
    respectPins: false,
  });
  assert(!writtenNodes(plan.operations).includes("anchor"));
  const next = applyOperations(document, profile, plan.operations);
  assert.deepEqual(next.views.main!.nodes.anchor, document.views.main!.nodes.anchor);
  assert.deepEqual(next.views.main!.nodeHints, document.views.main!.nodeHints);
  assert.equal(next.views.main!.layout?.typedLayout?.id, "archimate.process-spine");
});

test("route-only layout recenters dependent connections without moving label occurrences", async () => {
  const document = fixture(),
    original = structuredClone(document);
  const plan = await planSchematicLayout(document, profile, "main", {
    operation: "route-only",
    arrangement: "staggered",
    direction: "right",
    spacing: 64,
    caption: "label",
    connectionRouting: "perpendicular",
    preserveManualRoutes: false,
  });
  assert.deepEqual(writtenNodes(plan.operations), []);
  const next = applyOperations(document, profile, plan.operations);
  const resolved = resolveEdgeLabelGeometry(next, profile, projectView(next, profile, "main"));
  const bends = next.views.main!.edges.explanation!.routingPoints!;
  assert(bends.length > 0);
  assert(
    Math.abs(bends.at(-1)!.x - (resolved.nodes.anchor!.x + resolved.nodes.anchor!.width / 2)) <
      0.001,
  );
  assertOnBorder(resolved.routes.get("explanation")!.at(-1)!, resolved.nodes.anchor!);
  assert.deepEqual(document, original);
});

test("protected manual label connections keep their bends and backing endpoint geometry", async () => {
  const document = fixture();
  document.views.main!.edges.explanation!.routeMode = "manual";
  const input = edgeLabelLayoutInput(document, profile, "main")!;
  const adjusted = edgeLabelLayoutOptions(input, {
    nodeIds: undefined as string[] | undefined,
    preserveManualRoutes: true,
  });
  assert.deepEqual(adjusted.nodeIds, ["card"]);
  const plan = planViewLayout(document, profile, "main", {
    algorithm: "grid",
    direction: "right",
    spacing: 72,
    preserveManualRoutes: true,
  });
  const next = plan.operations.length
    ? applyOperations(document, profile, plan.operations)
    : document;
  for (const id of ["a", "b", "note"])
    assert.deepEqual(next.views.main!.nodes[id], document.views.main!.nodes[id]);
  assert.deepEqual(next.views.main!.edges.explanation, document.views.main!.edges.explanation);
  const balanced = await planSchematicLayout(document, profile, "main", {
    operation: "route-only",
    arrangement: "staggered",
    crossingPolicy: "balanced",
    direction: "right",
    spacing: 64,
    caption: "label",
    connectionRouting: "perpendicular",
  });
  const routed = balanced.operations.length
    ? applyOperations(document, profile, balanced.operations)
    : document;
  assert.deepEqual(
    routed.views.main!.edges.explanation,
    document.views.main!.edges.explanation,
    "Balanced route-only retains the existing default to protect manual connections.",
  );
});

test("moving a backing node or label repairs dependent orthogonal ends using derived caption geometry", () => {
  for (const operation of [
    {
      kind: "updateNodeOccurrence",
      viewId: "main",
      occurrenceId: "a",
      bounds: { x: 100, y: 420, width: 160, height: 80 },
    },
    {
      kind: "updateEdgeOccurrence",
      viewId: "main",
      occurrenceId: "flow",
      labelPlacement: { segment: 0, ratio: 0.25, offset: -80 },
    },
  ] satisfies Operation[]) {
    const document = fixture();
    const after = structuredClone(document);
    if (operation.kind === "updateNodeOccurrence")
      Object.assign(after.views.main!.nodes.a!, operation.bounds);
    else after.views.main!.edges.flow!.labelPlacement = operation.labelPlacement;
    const edits = routeEditsForBoundsChanges(document, after, profile, [operation]);
    const dependent = edits.find((edit) => edit.occurrenceId === "explanation");
    assert(
      dependent?.routingPoints?.length,
      "The derived endpoint participates in terminal route repair.",
    );
    const saved = applyOperations(document, profile, [operation]);
    assert.deepEqual(saved.views.main!.nodes.anchor, document.views.main!.nodes.anchor);
    const geometry = resolveEdgeLabelGeometry(saved, profile, projectView(saved, profile, "main"));
    assertOnBorder(geometry.routes.get("explanation")!.at(-1)!, geometry.nodes.anchor!);
    assert(
      !edits.some((edit) => edit.occurrenceId === "flow"),
      "A backing edge is never rerouted around its own label anchor.",
    );
  }
});

test("an anchor-only layout scope does not move unrelated cards", () => {
  const document = fixture();
  const plan = planViewLayout(document, profile, "main", {
    algorithm: "grid",
    direction: "right",
    spacing: 72,
    nodeIds: ["anchor"],
  });
  assert.deepEqual(plan.operations, []);
  assert.deepEqual(document, fixture());
});
