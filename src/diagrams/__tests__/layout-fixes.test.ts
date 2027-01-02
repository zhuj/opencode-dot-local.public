import assert from "node:assert/strict";
import test from "node:test";
import { effectiveEdgeRouting } from "../connection-preferences.js";
import { applyOperations, createDocument } from "../domain.js";
import { settledViewGeometry } from "../edge-route-editing.js";
import { dependencyKeys, planLayoutFix } from "../layout-fixes.js";
import { resolveLayoutGroups } from "../layout-groups.js";
import { compareReadability, readableCandidate } from "../layout-readability.js";
import { ProfileRegistry } from "../profiles.js";
import { projectView } from "../projections.js";
import { emptyRouteQuality } from "../typed-layout/route-quality.js";

const profile = new ProfileRegistry().get("archimate4");
function sample() {
  const doc = createDocument({ id: "claims", name: "Claims", profileId: profile.id }, profile);
  const view = doc.views.main;
  view.viewTypeId = "process";
  view.layout = { connectionRouting: "direct", caption: "hidden" };
  for (const [id, x, y] of [
    ["a", 0, 0],
    ["b", 300, 160],
    ["c", 0, 160],
    ["d", 300, 0],
  ] as const) {
    doc.entities[id] = { id, type: "process", label: id, properties: {} };
    view.nodes[id] = { id, entityId: id, x, y, width: 120, height: 60 };
  }
  for (const [sourceId, targetId] of [
    ["a", "b"],
    ["c", "d"],
  ]) {
    const id = sourceId + targetId;
    doc.relationships[id] = { id, type: "triggering", sourceId, targetId, properties: {} };
    view.edges[id] = {
      id,
      relationshipId: id,
      sourceOccurrenceId: sourceId,
      targetOccurrenceId: targetId,
    };
  }
  return doc;
}

test("readable routing prefers an uncrossed path over shorter crossing paths", () => {
  const doc = sample();
  const rank = readableCandidate(doc, profile, projectView(doc, profile, "main"));
  assert(rank);
  const quality = emptyRouteQuality();
  const crossed = rank([], quality);
  const straight = rank(
    [
      {
        kind: "updateViewLayout",
        viewId: "main",
        nodes: {
          b: { x: 800, y: 0, width: 120, height: 60 },
          d: { x: 800, y: 160, width: 120, height: 60 },
        },
      },
    ],
    quality,
  );
  assert(straight && crossed);
  assert(compareReadability(straight, crossed) < 0);
  assert(compareReadability(crossed, straight) > 0);
});

test("a reviewed swap reduces crossings, preserves meaning and previews the exact single operation", async () => {
  const doc = sample(),
    saved = structuredClone(doc);
  const plan = await planLayoutFix(doc, profile, {
    viewId: "main",
    action: "reduce-crossings",
    nodeIds: ["b", "d"],
  });
  assert.deepEqual(doc, saved);
  assert.equal(plan.operations.length, 1);
  assert.equal(plan.readability.before.crossings, 1);
  assert.equal(plan.readability.after.crossings, 0);
  const next = applyOperations(doc, profile, plan.operations);
  assert.deepEqual(next.views.main, plan.proposed.views.main);
  assert.deepEqual(next.relationships, doc.relationships);
  assert.deepEqual(next.views.main.nodes.a, doc.views.main.nodes.a);
});

test("crossing search skips peers unrelated to any crossed connection", async () => {
  const doc = sample();
  for (const [id, y] of [
    ["extra", 400],
    ["other", 550],
  ] as const) {
    doc.entities[id] = { ...doc.entities.a, id };
    doc.views.main.nodes[id] = { ...doc.views.main.nodes.a, id, entityId: id, y };
  }
  await assert.rejects(
    () =>
      planLayoutFix(doc, profile, {
        viewId: "main",
        action: "reduce-crossings",
        nodeIds: ["extra", "other"],
      }),
    /endpoint of a crossing/i,
  );
});

test("no partial or unprotected fixes on pins, manual endpoints, wrong IDs or new overlaps", async () => {
  const doc = sample(),
    view = doc.views.main;
  const fix = () =>
    planLayoutFix(doc, profile, { viewId: "main", action: "size-peers", nodeIds: ["a", "b"] });
  view.nodes.b.width = 150;
  view.nodeHints = { a: { pinned: true } };
  await assert.rejects(fix, /protected|pinned/i);
  view.nodeHints = {};
  view.edges.ab.routeMode = "manual";
  await assert.rejects(fix, /protected|manual/i);
  delete view.edges.ab.routeMode;
  view.edges.ab.routingPoints = [{ x: 210, y: 100 }];
  await assert.rejects(fix, /protected|manual/i);
  view.edges.ab.routeMode = "auto";
  assert.equal((await fix()).proposed.views.main.nodes.a.width, 150);
  view.nodes.b.width = 375;
  await assert.rejects(fix, /overlap/i);
  await assert.rejects(
    () =>
      planLayoutFix(doc, profile, {
        viewId: "main",
        action: "align-domains",
        nodeIds: ["a", "missing"],
      }),
    /occurrence/i,
  );
});

test("fit and tidy are scoped to an existing enclosure, never inferred parentage", async () => {
  const doc = sample(),
    view = doc.views.main;
  doc.entities.frame = { id: "frame", type: "process", label: "Claim", properties: {} };
  view.nodes.frame = { id: "frame", entityId: "frame", x: -100, y: -100, width: 900, height: 600 };
  const fix = (action: "fit-container" | "tidy-container") =>
    planLayoutFix(doc, profile, { viewId: "main", action, nodeIds: ["frame"] });
  await assert.rejects(() => fix("fit-container"), /container/i);
  for (const targetId of ["a", "b", "c", "d"]) {
    const id = `owns-${targetId}`;
    doc.relationships[id] = {
      id,
      type: "composition",
      sourceId: "frame",
      targetId,
      properties: {},
    };
  }
  const fitted = await fix("fit-container");
  assert(fitted.proposed.views.main.nodes.frame.width < 900);
  const tidy = await fix("tidy-container");
  assert.deepEqual(tidy.proposed.views.main.nodes.frame, view.nodes.frame);
  assert.equal(
    resolveLayoutGroups(tidy.proposed, profile, "main").groups.get("frame")?.memberIds.length,
    4,
  );
});

for (const connectionRouting of ["direct", "smooth", "perpendicular"] as const)
  test(`route repair under ${connectionRouting} renders as planned without changing defaults or manual routes`, async () => {
    const doc = sample(),
      view = doc.views.main;
    view.layout = { ...view.layout, connectionRouting };
    view.edges.cd.routeMode = "manual";
    const plan = await planLayoutFix(doc, profile, {
      viewId: "main",
      action: "repair-connections",
      nodeIds: ["a", "b", "c", "d"],
    });
    const applied = applyOperations(doc, profile, plan.operations);
    const next = applied.views.main;
    assert.deepEqual(next.nodes, view.nodes);
    assert.deepEqual(next.layout, view.layout);
    assert.deepEqual(next.edges.cd, view.edges.cd);
    assert.notDeepEqual(next.edges.ab, view.edges.ab);
    assert.equal(effectiveEdgeRouting(next.edges.ab, next.layout), "orthogonal-rounded");
    if (connectionRouting === "perpendicular") assert.equal(next.edges.ab.routing, undefined);
    const { routes } = settledViewGeometry(applied, profile, "main");
    const points = routes.find((r) => r.edge.occurrence.id === "ab")!.points;
    assert(points.length > 2);
    for (const [i, point] of points.slice(1).entries())
      assert(point.x === points[i].x || point.y === points[i].y);
  });

for (const connectionRouting of ["direct", "smooth"] as const)
  test(`repair retains reusable automatic bends but overrides inherited ${connectionRouting}`, async () => {
    const doc = sample();
    const view = doc.views.main;
    view.layout = { ...view.layout, connectionRouting };
    view.edges.cd.routeMode = "manual";
    view.edges.ab.routeMode = "auto";
    view.edges.ab.routingPoints = [
      { x: 280, y: 30 },
      { x: 280, y: 190 },
    ];
    const plan = await planLayoutFix(doc, profile, {
      viewId: "main",
      action: "repair-connections",
      nodeIds: ["a", "b", "c", "d"],
    });
    assert.deepEqual(applyOperations(doc, profile, plan.operations).views.main, {
      ...view,
      edges: { ...view.edges, ab: { ...view.edges.ab, routing: "orthogonal-rounded" } },
    });
  });

test("dependency selection traces incoming serving/realization without selecting unrelated edges or looping", () => {
  const doc = sample();
  doc.relationships.ab.type = "serving";
  doc.relationships.cd.type = "realization";
  doc.views.main.edges.cd.targetOccurrenceId = "a";
  doc.relationships.cd.targetId = "a";
  assert.deepEqual(dependencyKeys(doc, profile, "main", ["b"]).sort(), [
    "edge:ab",
    "edge:cd",
    "node:a",
    "node:b",
    "node:c",
  ]);
});
