import assert from "node:assert/strict";
import test from "node:test";
import { createDocument } from "../domain.js";
import { planLayoutFix } from "../layout-fixes.js";
import { reviewLayout } from "../layout-review.js";
import { ProfileRegistry } from "../profiles.js";

const profile = new ProfileRegistry().get("archimate4");

function sample(count = 2) {
  const doc = createDocument({ id: "claims", name: "Claims", profileId: profile.id }, profile);
  const view = doc.views.main;
  view.viewTypeId = "process";
  view.layout = { caption: "hidden", connectionRouting: "direct" };
  for (let i = 0; i < count; i++) {
    const id = `p${i}`;
    doc.entities[id] = { id, type: "process", label: id, properties: {} };
    view.nodes[id] = { id, entityId: id, x: i * 240, y: 0, width: 120, height: 60 };
  }
  doc.relationships.next = {
    id: "next",
    type: "triggering",
    sourceId: "p0",
    targetId: "p1",
    properties: {},
  };
  view.edges.sequence = {
    id: "sequence",
    relationshipId: "next",
    sourceOccurrenceId: "p0",
    targetOccurrenceId: "p1",
  };
  return doc;
}

test("review reports occurrence identities and conflicting pins without changing the input", () => {
  const doc = sample(),
    view = doc.views.main;
  view.nodes.copy = { ...view.nodes.p0, id: "copy", x: 245 };
  view.nodeHints = { copy: { pinned: true } };
  const before = structuredClone(doc);
  const report = reviewLayout(doc, profile, "main");
  assert.equal(report.metrics.nodeOverlaps, 1);
  const overlap = report.findings.find((item) => item.code === "node-overlap");
  assert.deepEqual(overlap?.targets.sort(), ["node:copy", "node:p1"]);
  assert.equal(overlap?.protected, true);
  assert(report.findings.some((item) => item.code === "common-domain"));
  assert.deepEqual(doc, before);
});

test("review uses visible order, not semantic rewrites, and checks what flows", () => {
  const doc = sample();
  doc.views.main.layout = { direction: "right", relationDirection: "reverse" };
  const report = reviewLayout(doc, profile, "main");
  assert.equal(report.metrics.backwards, 1);
  assert.deepEqual(report.findings.find((f) => f.code === "sequence-direction")?.targets, [
    "edge:sequence",
  ]);
  doc.views.main.layout.direction = "left";
  assert.equal(reviewLayout(doc, profile, "main").metrics.backwards, 0);
  doc.relationships.next.type = "flow";
  assert(reviewLayout(doc, profile, "main").findings.some((f) => f.code === "flow-label"));
  doc.relationships.next.label = "Claim";
  assert(!reviewLayout(doc, profile, "main").findings.some((f) => f.code === "flow-label"));
});

test("review measures a retained direct edge through a box and a crossing between separate edges", () => {
  const doc = sample(4),
    view = doc.views.main;
  view.nodes.p1.x = 480;
  view.nodes.p2.x = 240;
  view.edges.sequence.routeMode = "manual";
  const obstructed = reviewLayout(doc, profile, "main");
  assert.equal(obstructed.metrics.routeObstacles, 1);
  const finding = obstructed.findings.find((item) => item.code === "route-obstacle");
  assert.deepEqual(finding?.targets, ["edge:sequence"]);
  assert.equal(finding?.protected, true);
  assert.deepEqual(finding?.obstacles, { nodeIds: ["p2"], omitted: 0 });
  view.nodes.p2.y = -200;
  Object.assign(view.nodes.p3, { x: 240, y: 200 });
  doc.relationships.across = {
    ...doc.relationships.next,
    id: "across",
    sourceId: "p2",
    targetId: "p3",
  };
  view.edges.across = {
    id: "across",
    relationshipId: "across",
    sourceOccurrenceId: "p2",
    targetOccurrenceId: "p3",
  };
  const report = reviewLayout(doc, profile, "main");
  assert.equal(report.metrics.crossings, 1);
  assert.equal(report.metrics.mainPathCrossings, 1);
  assert.equal(report.metrics.routeObstacles, 0);
});

test("route obstacle evidence is bounded, deterministic and does not expand repair targets", () => {
  const doc = sample(36),
    view = doc.views.main;
  view.nodes.p1.x = 36 * 240;
  view.nodeHints = { p2: { pinned: true } };
  const expected = Object.keys(view.nodes)
    .filter((id) => id !== "p0" && id !== "p1")
    .sort();
  for (const id of expected) view.nodes[id].y = 38;
  const before = structuredClone(doc);
  const report = reviewLayout(doc, profile, "main");
  const finding = report.findings.find((item) => item.code === "route-obstacle");
  assert.equal(report.metrics.routeObstacles, 34);
  assert.deepEqual(finding?.obstacles, { nodeIds: expected.slice(0, 16), omitted: 18 });
  assert.deepEqual(finding?.targets, ["edge:sequence"]);
  assert.equal(finding?.protected, false);
  assert.deepEqual(doc, before);
});

test("review suggestions point to planned fixes by occurrence and skip protected peers", () => {
  const doc = sample();
  const view = doc.views.main;
  view.nodes.p1.width = 160;
  const peers = () =>
    reviewLayout(doc, profile, "main").findings.find((item) => item.code === "peer-size");
  assert.deepEqual(peers()?.fix, { action: "size-peers", nodeIds: ["p0", "p1"] });
  view.nodeHints = { p0: { pinned: true } };
  assert.equal(peers()?.fix, undefined);
});

test("density guidelines use strict thresholds and report incomplete large reviews", () => {
  for (const count of [20, 21, 40, 41]) {
    const report = reviewLayout(sample(count), profile, "main");
    assert.equal(
      report.findings.find((item) => item.code === "density")?.severity,
      count > 40 ? "warning" : count > 20 ? "info" : undefined,
    );
  }
  assert.equal(reviewLayout(sample(501), profile, "main").complete, false);
});

test("review distinguishes small alignment drift from intentional rows", () => {
  const doc = sample();
  doc.views.main.nodes.p1.y = 4;
  const drift = () =>
    reviewLayout(doc, profile, "main").findings.some((f) => f.code === "peer-alignment");
  assert(drift());
  doc.views.main.nodes.p1.y = 120;
  assert(!drift());
});

test("legacy bend points protect endpoints unless explicitly automatic", () => {
  const doc = sample(),
    view = doc.views.main;
  view.nodes.p1.width = 160;
  view.edges.sequence.routingPoints = [{ x: 170, y: 30 }];
  const peers = () =>
    reviewLayout(doc, profile, "main").findings.find((f) => f.code === "peer-size");
  assert.equal(peers()?.protected, true);
  assert.equal(peers()?.fix, undefined);
  view.edges.sequence.routeMode = "auto";
  assert.equal(peers()?.protected, false);
});

test("review limits rendered curve comparisons and refuses fixes before auditing partial paths", async () => {
  const doc = sample();
  const view = doc.views.main;
  view.layout = { connectionRouting: "smooth", caption: "hidden" };
  view.edges.sequence.routingPoints = Array.from({ length: 100 }, (_, i) => ({
    x: i * 500,
    y: i % 2 ? 1000 : -1000,
  }));
  const report = reviewLayout(doc, profile, "main");
  assert.equal(report.complete, false);
  assert(report.findings.some((finding) => finding.code === "review-limit"));
  assert.equal(report.metrics.routes, 0);
  await assert.rejects(
    planLayoutFix(doc, profile, { viewId: "main", nodeIds: ["p0", "p1"], action: "size-peers" }),
    /review limit/i,
  );
});

test("dense reviews bound findings but retain exact metrics, priority and omitted count", () => {
  const doc = sample(50);
  for (const node of Object.values(doc.views.main.nodes)) node.x = 0;
  doc.views.main.edges = {};
  const report = reviewLayout(doc, profile, "main");
  assert.equal(report.metrics.nodeOverlaps, 1225);
  assert.equal(report.findings.length, 100);
  assert(report.findings.every((f) => f.code === "node-overlap"));
  assert.equal(report.omitted, 1225 + 50 + 2 - 100);
});
