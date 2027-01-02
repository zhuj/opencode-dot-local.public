import assert from "node:assert/strict";
import test from "node:test";
import { CompletedLayoutPlans } from "../client/layout-plan-cache.js";
import { type LayoutTaskContext, startLayoutTask } from "../client/layout-task.js";
import type { ModelSnapshot, Profile } from "../contracts.js";
import type { FiniteLayoutOptions } from "../finite-layout.js";
import type { LayoutPlan } from "../layout.js";

const profile: Profile = {
  id: "cache-test",
  version: "1",
  label: "Cache test",
  description: "",
  constraints: [],
  nodeTypes: [{ id: "box", label: "Box", shape: "rect", color: "#333" }],
  edgeTypes: [],
};
const snapshot: ModelSnapshot = {
  checksum: "base",
  document: {
    schemaVersion: 1,
    id: "model",
    name: "Model",
    revision: 4,
    profile: { id: profile.id, version: profile.version },
    entities: { a: { id: "a", type: "box", label: "A", properties: {} } },
    relationships: {},
    views: {
      main: {
        id: "main",
        name: "Main",
        nodes: { a: { id: "a", entityId: "a", x: 0, y: 0, width: 100, height: 60 } },
        edges: {},
      },
    },
  },
};
const input = { snapshot, profile, viewId: "main" };
const options: FiniteLayoutOptions = {
  algorithm: "grid",
  direction: "right",
  spacing: 72,
  nodeIds: ["a"],
};
const plan: LayoutPlan = {
  operations: [
    {
      kind: "updateNodeOccurrence",
      viewId: "main",
      occurrenceId: "a",
      bounds: { x: 80, y: 40, width: 100, height: 60 },
    },
  ],
  nodeCount: 1,
  edgeCount: 0,
  warnings: [],
};

function fixture(maxEntries = 4, maxCharacters = 4_000_000) {
  const cache = new CompletedLayoutPlans(maxEntries, maxCharacters);
  let calls = 0;
  const compute = async () => {
    calls++;
    return structuredClone(plan);
  };
  return {
    cache,
    compute,
    get calls() {
      return calls;
    },
  };
}

test("completed previews are reused by value without exposing mutable cached operations", async () => {
  const f = fixture();
  const first = await f.cache.plan(input, options, f.compute);
  first.operations.length = 0;
  const second = await f.cache.plan(
    { ...input, snapshot: { ...snapshot } },
    structuredClone(options),
    f.compute,
  );
  assert.deepEqual(second, plan);
  second.warnings.push("caller edit");
  assert.deepEqual(await f.cache.plan(input, options, f.compute), plan);
  assert.equal(f.calls, 1);
});

test("a pending working edit with unchanged server metadata cannot reuse an older preview", async () => {
  const f = fixture();
  await f.cache.plan(input, options, f.compute);
  const pending = {
    ...snapshot,
    document: {
      ...snapshot.document,
      entities: {
        ...snapshot.document.entities,
        a: { ...snapshot.document.entities.a, label: "A much longer pending label" },
      },
    },
  };
  assert.equal(pending.checksum, snapshot.checksum);
  assert.equal(pending.document.revision, snapshot.document.revision);
  const updatedPlan = { ...plan, warnings: ["Recomputed for pending local content"] };
  let recalculated = 0;
  const actual = await f.cache.plan({ ...input, snapshot: pending }, options, async () => {
    recalculated++;
    return updatedPlan;
  });
  assert.equal(recalculated, 1);
  assert.deepEqual(actual, updatedPlan);
  assert.deepEqual(
    await f.cache.plan({ ...input, snapshot: { ...pending } }, options, async () =>
      assert.fail("The same working document should reuse its completed plan."),
    ),
    updatedPlan,
  );
  assert.deepEqual(await f.cache.plan(input, options, f.compute), plan);
  assert.equal(f.calls, 1, "The prior immutable document retains its own bounded cache entry.");
});

test("version, model, view, profile, scope and every option participate in plan identity", async () => {
  const changes: ((value: typeof input, config: FiniteLayoutOptions) => void)[] = [
    (value) => {
      value.snapshot.checksum = "changed";
    },
    (value) => {
      value.snapshot.document.revision++;
    },
    (value) => {
      value.snapshot.document.id = "another-model";
    },
    (value) => {
      value.viewId = "another-view";
    },
    (value) => {
      value.profile.nodeTypes[0].shape = "ellipse";
    },
    (_value, config) => {
      config.spacing++;
    },
    (_value, config) => {
      config.nodeIds!.push("another-node");
    },
    (_value, config) => {
      config.direction = "down";
    },
  ];
  for (const change of changes) {
    const f = fixture(),
      value = structuredClone(input),
      config = structuredClone(options);
    await f.cache.plan(value, config, f.compute);
    change(value, config);
    await f.cache.plan(value, config, f.compute);
    assert.equal(
      f.calls,
      2,
      "Changed inputs must calculate a fresh plan, including in-place profile edits.",
    );
  }
});

test("a failed calculation can be retried and never becomes a completed entry", async () => {
  const f = fixture();
  await assert.rejects(
    f.cache.plan(input, options, async () => {
      throw new Error("worker stopped");
    }),
    /worker stopped/,
  );
  assert.deepEqual(await f.cache.plan(input, options, f.compute), plan);
  assert.equal(f.calls, 1);
});

test("cancelled calculations and already-cancelled cache hits return AbortError", async () => {
  const f = fixture(),
    abort = new AbortController();
  await assert.rejects(
    f.cache.plan(
      input,
      options,
      async () => {
        abort.abort();
        return structuredClone(plan);
      },
      { signal: abort.signal },
    ),
    { name: "AbortError" },
  );
  await f.cache.plan(input, options, f.compute);
  assert.equal(f.calls, 1, "The cancelled result was not cached.");
  await assert.rejects(f.cache.plan(input, options, f.compute, { signal: abort.signal }), {
    name: "AbortError",
  });
  const duringProgress = new AbortController();
  await assert.rejects(
    f.cache.plan(input, options, f.compute, {
      signal: duringProgress.signal,
      onProgress: () => duringProgress.abort(),
    }),
    { name: "AbortError" },
  );
  assert.equal(f.calls, 1);
});

test("the least recently used plan is evicted and oversized plans are not retained", async () => {
  const f = fixture(2);
  const a = { ...options, spacing: 40 },
    b = { ...options, spacing: 80 },
    c = { ...options, spacing: 120 };
  await f.cache.plan(input, a, f.compute);
  await f.cache.plan(input, b, f.compute);
  await f.cache.plan(input, a, f.compute);
  await f.cache.plan(input, c, f.compute);
  assert.equal(f.calls, 3);
  await f.cache.plan(input, a, f.compute);
  assert.equal(f.calls, 3);
  await f.cache.plan(input, b, f.compute);
  assert.equal(f.calls, 4);
  const tiny = fixture(4, 1);
  await tiny.cache.plan(input, options, tiny.compute);
  await tiny.cache.plan(input, options, tiny.compute);
  assert.equal(tiny.calls, 2);
});

test("reusing a preview cannot bypass the Apply task freshness guard", async () => {
  const f = fixture();
  await f.cache.plan(input, options, f.compute);
  let current = true,
    submitted = 0,
    discarded = 0;
  const context: LayoutTaskContext = {
    prepare: async () => input,
    isCurrent: () => current,
    plan: (value, config, controls) => f.cache.plan(value, config, f.compute, controls),
    progress: (value) => {
      if (value.stage === "finalizing") current = false;
    },
    submit: async () => {
      submitted++;
      return snapshot;
    },
    complete: () => assert.fail("A changed model cannot accept the cached layout."),
    stale: () => {
      discarded++;
    },
    report: (error) => {
      throw error;
    },
    finish: () => undefined,
  };
  await startLayoutTask(options, context).done;
  assert.equal(f.calls, 1);
  assert.equal(submitted, 0);
  assert.equal(discarded, 1);
});
