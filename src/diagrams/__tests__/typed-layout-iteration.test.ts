import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import {
  createLayoutRunner,
  type LayoutRequest,
  type LayoutResponse,
  type LayoutWorkerPort,
} from "../client/schematic-layout-runner.js";
import type { ModelDocument, Operation } from "../contracts.js";
import { applyOperations, createDocument } from "../domain.js";
import { ProfileRegistry } from "../profiles.js";
import { SchematicSpatialIndex } from "../schematic-geometry.js";
import { quickSchematicPath } from "../schematic-lanes.js";
import type { SchematicLayoutPlan } from "../schematic-layout.js";
import {
  createServerLayoutRunner,
  type ServerLayoutRequest,
  type ServerLayoutResponse,
} from "../server/layout-runner.js";
import type { TypedLayoutOptions } from "../typed-layout/contracts.js";
import { planTypedViewLayout } from "../typed-layout/engine.js";
import { TYPED_LAYOUT_BUDGET_MS, TypedLayoutBudget } from "../typed-layout/execution.js";
import { compareRouteQuality } from "../typed-layout/route-quality.js";

const profile = new ProfileRegistry().get("archimate4");
const options: TypedLayoutOptions = {
  algorithm: "typed",
  layoutId: "archimate.process-spine",
  direction: "right",
  spacing: 64,
};
function fixture(): ModelDocument {
  const operations: Operation[] = [{ kind: "setViewType", viewId: "main", viewTypeId: "process" }];
  for (const [index, id] of ["start", "a", "b", "finish"].entries())
    operations.push(
      {
        kind: "createEntity",
        entity: {
          id,
          type: id === "start" || id === "finish" ? "event" : "process",
          label: id,
          properties: {},
        },
      },
      {
        kind: "addNodeOccurrence",
        viewId: "main",
        occurrence: { id, entityId: id, x: index * 29, y: index * 23, width: 140, height: 76 },
      },
    );
  for (const [id, sourceId, targetId] of [
    ["first", "start", "a"],
    ["second", "a", "b"],
    ["third", "b", "finish"],
  ])
    operations.push(
      {
        kind: "createRelationship",
        relationship: { id, type: "triggering", sourceId, targetId, properties: {} },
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
  return applyOperations(
    createDocument({ id: "iteration", name: "Iteration", profileId: profile.id }, profile),
    profile,
    operations,
  );
}

test("typed layout compares shorter placements after verifying a straight chain and never changes model semantics", async () => {
  const document = fixture(),
    before = structuredClone(document),
    stages: string[] = [],
    checkpoints: SchematicLayoutPlan[] = [];
  const plan = await planTypedViewLayout(
    document,
    profile,
    "main",
    options,
    (update) => stages.push(update.stage),
    { checkpoint: (value) => checkpoints.push(value) },
  );
  const stats = plan.stats.typedRefinement!;
  assert.equal(stats.budgetMs, TYPED_LAYOUT_BUDGET_MS);
  assert.equal(stats.stopReason, "quality");
  assert(stats.iterations >= 2 && stats.elapsedMs < TYPED_LAYOUT_BUDGET_MS);
  assert(stages.includes("verifying"));
  assert(checkpoints.length > 0);
  assert.equal(stats.qualityAfter!.invalidRoutes, 0);
  assert.equal(stats.qualityAfter!.obstacleViolations, 0);
  assert.equal(stats.qualityAfter!.axisReversals, 0);
  assert.equal(stats.qualityAfter!.overlaps, 0);
  assert(compareRouteQuality(stats.qualityAfter!, stats.qualityBefore!) <= 0);
  assert(stats.qualityAfter!.edgeLengths.maxLength < stats.qualityBefore!.edgeLengths.maxLength);
  assert(
    stats.qualityAfter!.edgeLengths.totalLength < stats.qualityBefore!.edgeLengths.totalLength,
  );
  assert.deepEqual(document, before);
  const after = applyOperations(document, profile, plan.operations);
  assert.deepEqual(after.entities, before.entities);
  assert.deepEqual(after.relationships, before.relationships);
  assert.equal(Object.keys(after.views.main.edges).length, 3);
  for (const edge of Object.values(after.views.main.edges)) assert.equal(edge.routeMode, "auto");
});

test("a shared deadline returns the complete checkpoint and discards the unfinished pass", async () => {
  let clock = 0;
  const checkpoints: SchematicLayoutPlan[] = [];
  const plan = await planTypedViewLayout(fixture(), profile, "main", options, undefined, {
    now: () => clock,
    checkpoint: (value) => {
      checkpoints.push(value);
      clock = 5_001;
    },
    yield: async () => {},
  });
  assert(checkpoints.length > 0);
  assert.deepEqual(plan.operations, checkpoints.at(-1)!.operations);
  assert.equal(plan.stats.typedRefinement!.stopReason, "budget");
  assert.equal(plan.stats.typedRefinement!.qualityAfter!.complete, true);
  assert(plan.warnings.some((value) => value.includes("best fully verified")));
});

test("expiry before initial verification returns no operations; cancellation rejects instead", async () => {
  const document = fixture(),
    before = structuredClone(document);
  const plan = await planTypedViewLayout(document, profile, "main", options, undefined, {
    budgetMs: 0,
    now: () => 0,
  });
  assert.deepEqual(plan.operations, []);
  assert.equal(plan.stats.typedRefinement!.stopReason, "budget");
  assert.deepEqual(document, before);
  const abort = new AbortController();
  abort.abort();
  await assert.rejects(
    planTypedViewLayout(document, profile, "main", options, undefined, { signal: abort.signal }),
    { name: "AbortError" },
  );
  assert.equal(new TypedLayoutBudget({ budgetMs: 99_000, now: () => 10 }).deadline, 5_010);
});

test("a later routing pass can choose a clear corridor around an avoidable crossing within the same deadline", () => {
  const source = { x: 0, y: 0 },
    target = { x: 100, y: 0 },
    occupied = [
      [
        { x: 50, y: -10 },
        { x: 50, y: 10 },
      ],
    ];
  const obstacles = new SchematicSpatialIndex<import("../contracts.js").Bounds>();
  assert.deepEqual(quickSchematicPath(source, target, [], obstacles, occupied), [source, target]);
  const improved = quickSchematicPath(source, target, [], obstacles, occupied, () => false, 160)!;
  assert(improved.length > 2);
  assert.deepEqual(improved[0], source);
  assert.deepEqual(improved.at(-1), target);
  for (let index = 1; index < improved.length; index++) {
    const a = improved[index - 1],
      b = improved[index];
    assert(a.x === b.x || a.y === b.y);
    if (a.y === b.y && Math.min(a.x, b.x) < 50 && Math.max(a.x, b.x) > 50)
      assert(Math.abs(a.y) > 10);
  }
  assert.equal(
    quickSchematicPath(source, target, [], obstacles, occupied, () => true, 160),
    undefined,
  );
});

class FakeWorker implements LayoutWorkerPort {
  requests: LayoutRequest[] = [];
  terminated = 0;
  onmessage: LayoutWorkerPort["onmessage"] = null;
  onerror: LayoutWorkerPort["onerror"] = null;
  onmessageerror: LayoutWorkerPort["onmessageerror"] = null;
  postMessage(request: LayoutRequest): void {
    this.requests.push(request);
  }
  terminate(): void {
    this.terminated++;
  }
  message(data: LayoutResponse): void {
    this.onmessage?.({ data } as MessageEvent<LayoutResponse>);
  }
}
const checkpointPlan: SchematicLayoutPlan = {
  operations: [
    {
      kind: "updateViewLayout",
      viewId: "main",
      nodes: { a: { x: 200, y: 300, width: 140, height: 76 } },
    },
  ],
  nodeCount: 1,
  edgeCount: 0,
  warnings: [],
  stats: {
    selectedNodes: 4,
    movedNodes: 1,
    routedEdges: 0,
    preservedManualEdges: 0,
    failedEdges: 0,
    elkUsed: false,
    libavoidUsed: false,
  },
};

test("browser watchdog returns the last verified checkpoint, terminates work, and ignores late results", async () => {
  const worker = new FakeWorker(),
    runner = createLayoutRunner({ workerFactory: () => worker, timeoutMs: 15 });
  try {
    const promise = runner.plan(fixture(), profile, "main", options);
    const request = worker.requests[0];
    assert(request.deadlineAt);
    worker.message({ id: request.id, checkpoint: checkpointPlan });
    const result = (await promise) as SchematicLayoutPlan;
    assert.deepEqual(result.operations, checkpointPlan.operations);
    assert.equal(result.stats.typedRefinement!.stopReason, "budget");
    assert.equal(worker.terminated, 1);
    assert.equal(worker.onmessage, null);
  } finally {
    runner.dispose();
  }
});

test("explicit cancellation after a checkpoint never applies that checkpoint", async () => {
  const worker = new FakeWorker(),
    runner = createLayoutRunner({ workerFactory: () => worker });
  const promise = runner.plan(fixture(), profile, "main", options);
  worker.message({ id: worker.requests[0].id, checkpoint: checkpointPlan });
  runner.cancel();
  await assert.rejects(promise, { name: "AbortError" });
  runner.dispose();
});

test("server watchdog has the same best-checkpoint fallback and releases its admission slot", async () => {
  const workers: Array<{
    onmessage: ((event: MessageEvent<ServerLayoutResponse>) => void) | null;
    request?: ServerLayoutRequest;
    terminated: number;
  }> = [];
  const runner = createServerLayoutRunner({
    timeoutMs: 15,
    workerFactory: () => {
      const worker = {
        onmessage: null as ((event: MessageEvent<ServerLayoutResponse>) => void) | null,
        onerror: null,
        onmessageerror: null,
        terminated: 0,
        request: undefined as ServerLayoutRequest | undefined,
        postMessage(request: ServerLayoutRequest) {
          this.request = request;
        },
        terminate() {
          this.terminated++;
        },
        addEventListener() {},
        removeEventListener() {},
      };
      workers.push(worker);
      return worker as unknown as Worker;
    },
  });
  try {
    const pending = runner.plan(fixture(), profile, "main", options),
      worker = workers[0];
    assert(worker.request?.deadlineAt);
    worker.onmessage!({
      data: { id: worker.request.id, checkpoint: checkpointPlan },
    } as MessageEvent<ServerLayoutResponse>);
    const result = await pending;
    assert.deepEqual(result.operations, checkpointPlan.operations);
    assert.equal(worker.terminated, 1);
    const next = await runner.plan(fixture(), profile, "main", options);
    assert.deepEqual(next.operations, []);
    assert.equal(workers[1].terminated, 1);
  } finally {
    runner.dispose();
  }
});
