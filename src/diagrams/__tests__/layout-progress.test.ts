import assert from "node:assert/strict";
import test from "node:test";
import { createLayoutRunner } from "../client/schematic-layout-runner.js";
import type { Operation } from "../contracts.js";
import { applyOperations, createDocument } from "../domain.js";
import { planFiniteLayout } from "../finite-layout.js";
import { planViewLayout } from "../layout.js";
import { type LayoutProgress, throttleLayoutProgress } from "../layout-progress.js";
import { ProfileRegistry } from "../profiles.js";

const profile = new ProfileRegistry().get("mindmap");
function fixture() {
  const nodes: Operation[] = ["a", "b", "c", "d"].flatMap((id, index) => [
    { kind: "createEntity", entity: { id, type: "topic", label: id, properties: {} } },
    {
      kind: "addNodeOccurrence",
      viewId: "main",
      occurrence: {
        id,
        entityId: id,
        x: index === 0 ? 0 : 600,
        y: index === 0 ? 200 : (index - 1) * 200,
        width: 160,
        height: 100,
      },
    },
  ]);
  const edges: Operation[] = ["b", "c", "d"].flatMap((id) => [
    {
      kind: "createRelationship",
      relationship: {
        id: `edge-${id}`,
        type: "parent",
        sourceId: "a",
        targetId: id,
        label: "Child",
        properties: {},
      },
    },
    {
      kind: "addEdgeOccurrence",
      viewId: "main",
      occurrence: {
        id: `edge-${id}`,
        relationshipId: `edge-${id}`,
        sourceOccurrenceId: "a",
        targetOccurrenceId: id,
      },
    },
  ]);
  return applyOperations(
    createDocument({ id: "progress", name: "Progress", profileId: profile.id }, profile),
    profile,
    [...nodes, ...edges],
  );
}

test("progress throttling preserves stage changes, measurable totals, retries and exact completion", () => {
  const updates: LayoutProgress[] = [];
  let clock = 0;
  const report = throttleLayoutProgress((update) => updates.push(update), {
    now: () => clock,
    intervalMs: 80,
  });
  report({ stage: "preparing" });
  report({ stage: "preparing" });
  report({ stage: "arranging" });
  report({ stage: "routing" });
  report({ stage: "routing", completed: 0, total: 100 });
  for (let completed = 1; completed < 40; completed++)
    report({ stage: "routing", completed, total: 100 });
  clock = 80;
  report({ stage: "routing", completed: 40, total: 100 });
  for (let completed = 41; completed <= 100; completed++)
    report({ stage: "routing", completed, total: 100 });
  report({ stage: "routing" }); // A fallback pass has no native-search percentage.
  report({ stage: "finalizing", completed: 0, total: 100 });
  report({ stage: "finalizing", completed: 100, total: 100 });
  assert.deepEqual(updates, [
    { stage: "preparing" },
    { stage: "arranging" },
    { stage: "routing" },
    { stage: "routing", completed: 0, total: 100 },
    { stage: "routing", completed: 40, total: 100 },
    { stage: "routing", completed: 100, total: 100 },
    { stage: "routing" },
    { stage: "finalizing", completed: 0, total: 100 },
    { stage: "finalizing", completed: 100, total: 100 },
  ]);
});

for (const algorithm of ["layered", "layered-enhanced", "radial", "grid", "circle"] as const) {
  test(`${algorithm} runs in the actual disposable worker and returns the unchanged planner result`, async () => {
    const document = fixture(),
      before = structuredClone(document);
    const options = { algorithm, direction: "right", spacing: 72 } as const;
    const progress: LayoutProgress[] = [];
    const runner = createLayoutRunner({
      workerFactory: () =>
        new Worker(new URL("../client/schematic-layout-worker.ts", import.meta.url).href, {
          type: "module",
        }),
      timeoutMs: 10_000,
    });
    try {
      const plan = await runner.plan(document, profile, "main", options, {
        onProgress: (update) => progress.push(update),
      });
      assert.deepEqual(plan, planViewLayout(document, profile, "main", options));
      assert.deepEqual(document, before);
      assert.deepEqual(
        [...new Set(progress.map((update) => update.stage))],
        algorithm === "layered-enhanced"
          ? ["preparing", "arranging", "improving", "verifying", "finalizing"]
          : ["preparing", "arranging", "finalizing"],
      );
      assert.ok(
        progress.every((update) => update.completed === undefined && update.total === undefined),
      );
    } finally {
      runner.dispose();
    }
  });
}

test("Schematic reports indeterminate native search followed by actual edge and caption counts", async () => {
  const document = fixture(),
    before = structuredClone(document);
  const progress: LayoutProgress[] = [];
  const plan = await planFiniteLayout(
    document,
    profile,
    "main",
    {
      operation: "route-only",
      arrangement: "staggered",
      direction: "right",
      spacing: 72,
      caption: "label",
      preserveManualRoutes: false,
      connectionRouting: "perpendicular",
      relationDirection: "forward",
    },
    (update) => progress.push(update),
  );
  assert.deepEqual(document, before);
  assert.equal(plan.stats.routedEdges + plan.stats.failedEdges, 3);
  const routing = progress.filter((update) => update.stage === "routing");
  assert.deepEqual(routing[0], { stage: "routing" });
  assert.deepEqual(
    routing.filter((update) => update.total !== undefined).map((update) => update.completed),
    [0, 1, 2, 3],
  );
  assert.ok(
    routing.filter((update) => update.total !== undefined).every((update) => update.total === 3),
  );
  assert.deepEqual(
    progress
      .filter((update) => update.stage === "finalizing" && update.total !== undefined)
      .map((update) => update.completed),
    [0, 1, 2, 3],
  );
});

test("Schematic aggregates work counters across an arrangement retry while keeping final success counts", async () => {
  const document = fixture(),
    view = document.views.main;
  document.relationships["edge-d"] = { ...document.relationships["edge-d"], sourceId: "c" };
  view.edges["edge-d"] = { ...view.edges["edge-d"], sourceOccurrenceId: "c" };
  // Keep a real pinned overlap without turning the parent into an enclosing
  // group frame: this test measures the ordinary router's native retries.
  view.nodes.b = { ...view.nodes.b, x: view.nodes.a.x + 1, y: view.nodes.a.y };
  view.nodeHints = { a: { pinned: true }, b: { pinned: true } };
  const plan = await planFiniteLayout(document, profile, "main", {
    operation: "arrange-route",
    arrangement: "staggered",
    direction: "right",
    spacing: 72,
    caption: "label",
    connectionRouting: "perpendicular",
    relationDirection: "forward",
    respectPins: true,
  });
  assert.equal(plan.stats.routingAttempts, 2);
  assert.equal(plan.stats.routedEdges, 1);
  assert.equal(plan.stats.failedEdges, 2);
  assert.equal(plan.stats.nativeFallbackEdges, 2);
  assert.equal(plan.stats.libavoidUsed, true);
  assert.equal(plan.nodeCount, 0);
});

test("oversized scoped layout input is rejected before arranging", () => {
  const count = 2001;
  const ids = Array.from({ length: count }, (_, index) => `node-${index}`);
  const document = {
    id: "oversized",
    name: "Oversized",
    schemaVersion: 1,
    revision: 0,
    profile: { id: profile.id, version: profile.version },
    entities: Object.fromEntries(
      ids.map((id) => [id, { id, type: "topic", label: id, properties: {} }]),
    ),
    relationships: {},
    allLayout: {
      nodes: {},
      edges: {},
      layout: { representation: "structree", slotDisplay: "expanded" },
    },
    views: {
      main: {
        id: "main",
        name: "Main",
        layout: { representation: "structree", slotDisplay: "expanded" },
        nodes: Object.fromEntries(
          ids.map((id, index) => [
            id,
            {
              id,
              entityId: id,
              x: (index % 50) * 200,
              y: Math.floor(index / 50) * 200,
              width: 160,
              height: 100,
            },
          ]),
        ),
        edges: {},
      },
    },
  } as Parameters<typeof planViewLayout>[0];
  for (const algorithm of ["layered", "layered-enhanced"] as const) {
    const progress: LayoutProgress[] = [];
    const plan = planViewLayout(
      document,
      profile,
      "main",
      { algorithm, direction: "right", spacing: 72 },
      (update) => progress.push(update),
    );
    assert.deepEqual(plan.operations, []);
    assert.deepEqual(plan.warnings, [
      "This layout exceeds the model limit of 2000 nodes and 4000 relationships per view. Choose a smaller scope.",
    ]);
    assert.deepEqual(
      progress.map((update) => update.stage),
      ["preparing"],
      `${algorithm} must reject before arranging`,
    );
    if (algorithm === "layered") {
      assert.equal(plan.nodeCount, count);
      assert.equal(plan.edgeCount, 0);
    }
  }
});
