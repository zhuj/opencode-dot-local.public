/** biome-ignore-all lint/complexity/useLiteralKeys: bracket access is the intentional way these tests reach private DynamicLayoutUI members */
import assert from "node:assert/strict";
import test from "node:test";
import type { DiagramCanvas } from "../client/canvas.js";
import { DynamicLayoutUI } from "../client/dynamic-layout-ui.js";
import type {
  ForceLayoutWorkerPort,
  ForceLayoutWorkerRequest,
  ForceLayoutWorkerResponse,
} from "../client/force-layout-runner.js";
import { liveRoutingSignature } from "../client/live-routing-state.js";
import { getDisplayOptions } from "../client/presentation-state.js";
import type { ModelSnapshot, Profile } from "../contracts.js";
import { type ForceLayoutOptions, forceLayoutOptions } from "../force-layout.js";
import type { LiveHierarchyRoutingQuality } from "../live-hierarchy-routing.js";

function deferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void, reject!: (error: unknown) => void;
  const promise = new Promise<T>((done, fail) => {
    resolve = done;
    reject = fail;
  });
  return { promise, resolve, reject };
}

async function deadline<T>(pending: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      pending,
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(
          () => reject(new Error("Live layout retirement waited for obsolete canvas work.")),
          1000,
        );
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/** Small lifecycle boundary: the real stop/save/drain code runs with controllable canvas promises. */
async function withRun(
  runTest: (state: ReturnType<typeof fixture>) => Promise<void>,
): Promise<void> {
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, "window"),
    previousDocument = Object.getOwnPropertyDescriptor(globalThis, "document");
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: { clearInterval, clearTimeout, removeEventListener() {} },
  });
  Object.defineProperty(globalThis, "document", {
    configurable: true,
    value: { getElementById: () => undefined, removeEventListener() {} },
  });
  try {
    await runTest(fixture());
  } finally {
    if (previousWindow) Object.defineProperty(globalThis, "window", previousWindow);
    else Reflect.deleteProperty(globalThis, "window");
    if (previousDocument) Object.defineProperty(globalThis, "document", previousDocument);
    else Reflect.deleteProperty(globalThis, "document");
  }
}

function fixture(injectRun = true) {
  const snapshot: ModelSnapshot = {
    checksum: "base",
    document: {
      schemaVersion: 1,
      id: "model",
      name: "Model",
      revision: 0,
      profile: { id: "test", version: "1.0.0" },
      entities: { node: { id: "node", type: "test", label: "Node", properties: {} } },
      relationships: {},
      views: {
        main: {
          id: "main",
          name: "Main",
          nodes: { node: { id: "node", entityId: "node", x: 0, y: 0, width: 100, height: 60 } },
          edges: {},
        },
      },
    },
  };
  const profile: Profile = {
    id: "test",
    version: "1.0.0",
    label: "Test",
    description: "",
    constraints: [],
    nodeTypes: [{ id: "test", label: "Test", shape: "rect", color: "#123456" }],
    edgeTypes: [],
  };
  const calls: string[] = [],
    errors: unknown[] = [];
  const canvasMethods = {
    async bufferLayout(_placements: Parameters<DiagramCanvas["bufferLayout"]>[0]) {
      calls.push("buffer");
    },
    async flushGeometry() {
      calls.push("flush");
      return true;
    },
    async clearLayoutPreview() {
      calls.push("clear");
    },
    async previewLayout(_placements: Parameters<DiagramCanvas["previewLayout"]>[0]) {
      calls.push("preview");
    },
  };
  const persistence = {
    async confirm(
      _modelId: string,
      _viewId: string,
      _positions: readonly { occurrenceId: string; x: number; y: number }[],
      _signal: AbortSignal,
    ) {
      return true;
    },
    async route(
      _modelId: string,
      _viewId: string,
      _options: ForceLayoutOptions,
      _signal: AbortSignal,
    ): Promise<LiveHierarchyRoutingQuality | undefined> {
      return {
        crossings: 0,
        overlaps: 0,
        spacingViolations: 0,
        obstacleViolations: 0,
        selfIntersections: 0,
        invalidRoutes: 0,
        complete: true,
        preservedManualEdges: 0,
        failedEdges: 0,
      };
    },
  };
  const canvas = canvasMethods as unknown as DiagramCanvas;
  const ui = new DynamicLayoutUI({
    snapshot: () => snapshot,
    profile: () => profile,
    viewId: () => "main",
    canvas: () => canvas,
    selection: () => (injectRun ? [] : ["node:node"]),
    report: (error) => errors.push(error),
    changed: () => calls.push("changed"),
    confirmLayout: (...args) => persistence.confirm(...args),
    routeHierarchy: async (...args) => {
      const quality = await persistence.route(...args);
      return (
        quality && {
          quality,
          signature: liveRoutingSignature(
            snapshot.document,
            profile,
            "main",
            getDisplayOptions(snapshot.document.id),
          ),
        }
      );
    },
  });
  const run = {
    modelId: "model",
    viewId: "main",
    canvas,
    snapshot,
    profile,
    runner: {
      pause() {
        calls.push("pause");
      },
      dispose() {
        calls.push("dispose");
      },
    },
    panel: {
      dataset: {},
      remove() {
        calls.push("remove");
      },
    },
    pause: { disabled: false, textContent: "" },
    status: { textContent: "" },
    detail: { textContent: "" },
    mutatingControls: [],
    close: { disabled: false },
    stop: { disabled: false, textContent: "Stop and keep layout" },
    error: { hidden: true, textContent: "" },
    options: forceLayoutOptions(),
    pinned: new Set<string>(),
    pins: { textContent: "" },
    pinButton: { disabled: false },
    unpinButton: { disabled: false },
    positions: new Map([["node", { x: 20, y: 30, width: 100, height: 60 }]]),
    manualPaused: false,
    gesture: false,
    disposed: false,
    discard: new AbortController(),
    generation: 1,
    bufferedGeneration: 0,
    timer: 0,
    painting: undefined as Promise<void> | undefined,
    pendingPaint: undefined,
    saving: undefined as Promise<void> | undefined,
  };
  // Inject an already-running simulation, avoiding DOM layout and worker timing
  // while exercising the public lifecycle entry points against their real run state.
  if (injectRun) Reflect.set(ui, "run", run);
  const removeView = () => {
    delete snapshot.document.views.main;
  };
  const retired = (changes = 1) => {
    assert.equal(ui.active(), false);
    assert.equal(run.disposed, true);
    assert.equal(calls.filter((value) => value === "dispose").length, 1);
    assert.equal(calls.filter((value) => value === "remove").length, 1);
    assert.equal(calls.filter((value) => value === "changed").length, changes);
  };
  return { ui, run, snapshot, canvasMethods, calls, errors, removeView, retired, persistence };
}

test("normal stop drains paint, saves once and flushes a surviving view before retirement", () =>
  withRun(async (state) => {
    const painted = deferred<void>();
    state.run.painting = painted.promise;
    const stopping = state.ui.stop(true);
    assert.deepEqual(state.calls, ["pause"]);
    painted.resolve();
    await deadline(stopping);
    assert.deepEqual(state.calls, [
      "pause",
      "buffer",
      "flush",
      "dispose",
      "clear",
      "remove",
      "changed",
    ]);
    assert.equal(state.run.bufferedGeneration, 1);
    state.retired();
    assert.deepEqual(state.errors, []);
  }));

test("deleting the view downgrades an in-flight saving stop without waiting for its old paint", () =>
  withRun(async (state) => {
    const painted = deferred<void>();
    state.run.painting = painted.promise;
    const stopping = state.ui.stop(true);
    state.removeView();
    const discarded = state.ui.stop(false);
    await deadline(Promise.all([stopping, discarded]));
    state.retired();
    assert.equal(state.calls.includes("buffer"), false);
    assert.equal(state.calls.includes("flush"), false);
    painted.reject(new Error("The retired view cannot finish rendering."));
    await Promise.resolve();
    await Promise.resolve();
    assert.deepEqual(state.errors, []);
  }));

test("an explicit no-save stop also cancels a prior saving stop when the view still exists", () =>
  withRun(async (state) => {
    const painted = deferred<void>();
    state.run.painting = painted.promise;
    const stopping = state.ui.stop(true);
    await deadline(Promise.all([stopping, state.ui.stop(false)]));
    painted.resolve();
    state.retired();
    assert.equal(state.calls.includes("buffer"), false);
    assert.equal(state.calls.includes("flush"), false);
  }));

test("a completed paint rechecks view existence even without a second stop call", () =>
  withRun(async (state) => {
    const painted = deferred<void>();
    state.run.painting = painted.promise;
    const stopping = state.ui.stop(true);
    state.removeView();
    painted.resolve();
    await deadline(stopping);
    state.retired();
    assert.equal(state.calls.includes("buffer"), false);
    assert.equal(state.calls.includes("flush"), false);
  }));

test("deletion releases an already-submitted save and prevents its subsequent flush or retry", () =>
  withRun(async (state) => {
    const saving = deferred<void>(),
      started = deferred<void>();
    state.canvasMethods.bufferLayout = async () => {
      state.calls.push("buffer");
      started.resolve();
      await saving.promise;
    };
    const stopping = state.ui.stop(true);
    await deadline(started.promise);
    state.removeView();
    await deadline(Promise.all([stopping, state.ui.stop(false)]));
    state.retired();
    assert.equal(state.calls.filter((value) => value === "buffer").length, 1);
    assert.equal(state.calls.includes("flush"), false);
    saving.reject(new Error("Late rejection from the retired view."));
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    assert.deepEqual(state.errors, []);
  }));

test("deletion releases an existing flush and cleans up even if obsolete preview removal fails", () =>
  withRun(async (state) => {
    const flushing = deferred<boolean>(),
      started = deferred<void>();
    state.canvasMethods.flushGeometry = async () => {
      state.calls.push("flush");
      started.resolve();
      return flushing.promise;
    };
    state.canvasMethods.clearLayoutPreview = async () => {
      state.calls.push("clear");
      throw new Error("Old canvas is gone.");
    };
    const stopping = state.ui.stop(true);
    await deadline(started.promise);
    state.removeView();
    await deadline(Promise.all([stopping, state.ui.stop(false)]));
    state.retired();
    flushing.reject(new Error("Late obsolete flush failure."));
    await Promise.resolve();
    await Promise.resolve();
    assert.deepEqual(state.errors, []);
  }));

test("a discarded view also cancels a structural-action drain without submitting obsolete geometry", () =>
  withRun(async (state) => {
    const painted = deferred<void>();
    state.run.painting = painted.promise;
    const draining = state.ui.pauseAndFlush();
    state.removeView();
    await deadline(state.ui.stop(false));
    assert.equal(await deadline(draining), false);
    painted.resolve();
    state.retired();
    assert.equal(state.calls.includes("buffer"), false);
    assert.equal(state.calls.includes("flush"), false);
  }));

test("discard releases held preview cleanup so navigation never waits for the retiring canvas", () =>
  withRun(async (state) => {
    const cleanup = deferred<void>(),
      started = deferred<void>();
    state.canvasMethods.clearLayoutPreview = async () => {
      state.calls.push("clear");
      started.resolve();
      await cleanup.promise;
    };
    const stopping = state.ui.stop(true);
    await deadline(started.promise);
    state.removeView();
    await deadline(Promise.all([stopping, state.ui.stop(false)]));
    state.retired();
    cleanup.reject(new Error("The deleted canvas cannot paint its cleanup."));
    await Promise.resolve();
    await Promise.resolve();
    assert.deepEqual(state.errors, []);
  }));

test("a failed close retains the paused draft and retries without clearing visible positions", () =>
  withRun(async (state) => {
    state.canvasMethods.bufferLayout = async () => {
      state.calls.push("buffer");
      throw new Error("Storage unavailable.");
    };
    await assert.rejects(deadline(state.ui.stop(true)), /Storage unavailable/);
    assert.equal(state.ui.active(), true);
    assert.equal(state.run.manualPaused, true);
    assert.equal(state.run.disposed, false);
    assert.equal(state.run.error.hidden, false);
    assert.equal(state.run.stop.textContent, "Retry save and stop");
    assert.equal(state.calls.includes("flush"), false);
    assert.equal(state.calls.includes("clear"), false);
    assert.equal(state.calls.includes("remove"), false);
    assert.equal(state.calls.includes("preview"), true);
    assert.deepEqual(state.run.positions.get("node"), { x: 20, y: 30, width: 100, height: 60 });
    assert.equal(await state.ui.pauseAndFlush(), false);
    state.canvasMethods.bufferLayout = async () => {
      state.calls.push("buffer");
    };
    await deadline(state.ui.stop(true));
    state.retired(2);
    assert.equal(state.calls.filter((call) => call === "buffer").length, 2);
    assert.equal(state.calls.filter((call) => call === "clear").length, 1);
  }));

test("a false geometry flush keeps the arrangement and requires an explicit successful retry", () =>
  withRun(async (state) => {
    state.canvasMethods.flushGeometry = async () => {
      state.calls.push("flush");
      return false;
    };
    await assert.rejects(deadline(state.ui.stop(true)), /could not be saved/);
    assert.equal(state.ui.active(), true);
    assert.equal(state.calls.includes("clear"), false);
    state.canvasMethods.flushGeometry = async () => {
      state.calls.push("flush");
      return true;
    };
    await deadline(state.ui.stop(true));
    state.retired(2);
    assert.equal(state.calls.filter((call) => call === "buffer").length, 2);
  }));

test("close waits for authoritative confirmation after local paint and only then releases the preview", () =>
  withRun(async (state) => {
    const confirmation = deferred<boolean>(),
      started = deferred<void>();
    state.persistence.confirm = async (modelId, viewId, positions, signal) => {
      state.calls.push("confirm");
      assert.equal(modelId, "model");
      assert.equal(viewId, "main");
      assert.deepEqual(positions, [{ occurrenceId: "node", x: 20, y: 30 }]);
      assert.equal(signal.aborted, false);
      started.resolve();
      return confirmation.promise;
    };
    const stopping = state.ui.stop(true);
    await deadline(started.promise);
    assert.equal(state.snapshot.document.revision, 0);
    assert.equal(state.ui.active(), true);
    assert.equal(state.calls.includes("clear"), false);
    assert.equal(state.calls.includes("remove"), false);
    state.snapshot.document.views.main.nodes.node = {
      ...state.snapshot.document.views.main.nodes.node,
      x: 20,
      y: 30,
    };
    state.snapshot.document.revision = 1;
    state.snapshot.checksum = "saved";
    confirmation.resolve(true);
    await deadline(stopping);
    state.retired();
    assert.deepEqual(state.calls, [
      "pause",
      "buffer",
      "flush",
      "confirm",
      "dispose",
      "clear",
      "remove",
      "changed",
    ]);
    assert.equal(state.snapshot.document.views.main.nodes.node.x, 20);
    assert.equal(state.snapshot.document.revision, 1);
  }));

test("a quiet final frame crossing saved precision is persisted before close confirmation", () =>
  withRun(async (state) => {
    const node = state.snapshot.document.views.main.nodes.node;
    node.x = 20;
    node.y = 30;
    state.run.bufferedGeneration = state.run.generation;
    state.canvasMethods.bufferLayout = async (positions) => {
      state.calls.push("buffer");
      for (const position of positions) {
        const saved = state.snapshot.document.views.main.nodes[position.occurrenceId];
        saved.x = Math.round(position.x * 100) / 100;
        saved.y = Math.round(position.y * 100) / 100;
      }
      state.snapshot.document.revision++;
      state.snapshot.checksum = "final-frame-saved";
    };
    state.persistence.confirm = async (_model, _view, positions) =>
      positions.every((position) => {
        const saved = state.snapshot.document.views.main.nodes[position.occurrenceId];
        return (
          saved.x === Math.round(position.x * 100) / 100 &&
          saved.y === Math.round(position.y * 100) / 100
        );
      });
    const run = state.ui["run"];
    assert.ok(run);
    state.ui["frame"](run, {
      epoch: 1,
      version: 0,
      ids: ["node"],
      positions: new Float32Array([20.006, 30]),
      ticks: 836,
      alpha: 0.08,
      settled: false,
      maxSpeed: 0.006,
      energy: 0.000036,
      repulsionVisits: 1,
      collisionChecks: 0,
      tickMs: 1,
      phase: "settling",
      reheatCount: 12,
      stableWindowTicks: 0,
      maxDisplacement: 0.006,
    });
    await deadline(state.ui.stop(true));
    state.retired();
    assert.equal(node.x, 20.01);
    assert.equal(state.snapshot.document.revision, 1);
    assert.equal(state.calls.filter((call) => call === "buffer").length, 1);
  }));

test("unconfirmed storage never clears a rendered draft and can be confirmed on a later retry", () =>
  withRun(async (state) => {
    state.persistence.confirm = async () => false;
    await assert.rejects(deadline(state.ui.stop(true)), /not been confirmed/);
    assert.equal(state.ui.active(), true);
    assert.equal(state.calls.includes("clear"), false);
    state.persistence.confirm = async () => true;
    await deadline(state.ui.stop(true));
    state.retired(2);
  }));

test("retry keeps its draft but refuses to overwrite an intervening foreign geometry change", () =>
  withRun(async (state) => {
    state.persistence.confirm = async () => false;
    await assert.rejects(deadline(state.ui.stop(true)), /not been confirmed/);
    state.snapshot.document.views.main.nodes.node.x = 400;
    state.snapshot.document.revision++;
    state.snapshot.checksum = "foreign";
    state.persistence.confirm = async () => true;
    await assert.rejects(deadline(state.ui.stop(true)), /view changed/);
    assert.equal(state.snapshot.document.views.main.nodes.node.x, 400);
    assert.equal(state.run.positions.get("node")?.x, 20);
    assert.equal(state.calls.filter((call) => call === "buffer").length, 1);
    assert.equal(state.calls.includes("clear"), false);
    assert.equal(state.ui.active(), true);
    await deadline(state.ui.stop(false));
    state.retired(3);
  }));

test("deleting a view aborts an authoritative save wait without holding its old canvas", () =>
  withRun(async (state) => {
    const confirmation = deferred<boolean>(),
      started = deferred<void>();
    let observed: AbortSignal | undefined;
    state.persistence.confirm = async (_model, _view, _positions, signal) => {
      observed = signal;
      started.resolve();
      return confirmation.promise;
    };
    const stopping = state.ui.stop(true);
    await deadline(started.promise);
    state.removeView();
    await deadline(Promise.all([stopping, state.ui.stop(false)]));
    assert.equal(observed?.aborted, true);
    state.retired();
    confirmation.reject(new Error("Obsolete persistence response."));
    await Promise.resolve();
    await Promise.resolve();
    assert.deepEqual(state.errors, []);
  }));

const cleanRoutes: LiveHierarchyRoutingQuality = {
  crossings: 0,
  overlaps: 0,
  spacingViolations: 0,
  obstacleViolations: 0,
  selfIntersections: 0,
  invalidRoutes: 0,
  complete: true,
  preservedManualEdges: 0,
  failedEdges: 0,
};

test("live graph ignores saved pins and manual routes by default, honors opt-in protections and always keeps session pins", () =>
  withRun(async (state) => {
    const run = state.ui["run"];
    assert.ok(run);
    const view = state.snapshot.document.views.main;
    state.snapshot.document.entities.other = {
      id: "other",
      type: "test",
      label: "Other",
      properties: {},
    };
    view.nodes.other = { id: "other", entityId: "other", x: 250, y: 0, width: 100, height: 60 };
    view.nodeHints = { node: { pinned: true } };
    run.profile.edgeTypes.push({ id: "link", label: "Link", sources: ["test"], targets: ["test"] });
    state.snapshot.document.relationships.link = {
      id: "link",
      type: "link",
      sourceId: "node",
      targetId: "other",
      properties: {},
    };
    view.edges.link = {
      id: "link",
      relationshipId: "link",
      sourceOccurrenceId: "node",
      targetOccurrenceId: "other",
      routeMode: "manual",
      routingPoints: [{ x: 180, y: 80 }],
    };
    run.identities = new Map();
    run.sizeOverrides = new Map();
    const pins = () =>
      Object.fromEntries(
        state.ui["graph"](run, state.snapshot, run.profile).nodes.map((node) => [
          node.id,
          node.pinned,
        ]),
      );
    assert.deepEqual(pins(), { node: false, other: false });
    run.options = forceLayoutOptions({ respectPins: true });
    assert.deepEqual(pins(), { node: true, other: false });
    run.options = forceLayoutOptions({ preserveManualRoutes: true });
    assert.deepEqual(pins(), { node: true, other: true });
    run.options = forceLayoutOptions();
    run.pinned.add("other");
    assert.deepEqual(pins(), { node: false, other: true });
    await state.ui.stop(false);
  }));

test("hierarchical Stop confirms positions then waits for route saving before clearing the preview", () =>
  withRun(async (state) => {
    state.run.options = forceLayoutOptions({
      mode: "hierarchical",
      direction: "left",
      minimumNodeDistance: 36,
      minimumNodeEdgeDistance: 22,
      minimumEdgeDistance: 30,
      preserveManualRoutes: true,
    });
    const routes = deferred<LiveHierarchyRoutingQuality>(),
      started = deferred<void>();
    state.persistence.confirm = async () => {
      state.calls.push("confirm");
      return true;
    };
    state.persistence.route = async (_model, _view, options) => {
      assert.equal(options.direction, "left");
      assert.equal(options.minimumNodeDistance, 36);
      assert.equal(options.minimumNodeEdgeDistance, 22);
      assert.equal(options.minimumEdgeDistance, 30);
      assert.equal(options.respectPins, false);
      assert.equal(options.preserveManualRoutes, true);
      state.calls.push("route");
      started.resolve();
      return routes.promise;
    };
    const closing = state.ui.stop(true);
    await deadline(started.promise);
    assert.deepEqual(state.calls, ["pause", "buffer", "flush", "confirm", "route"]);
    assert.equal(state.ui.active(), true);
    assert.equal(state.calls.includes("clear"), false);
    routes.resolve(cleanRoutes);
    await deadline(closing);
    state.retired();
  }));

test("failed hierarchical routing retains the arrangement for an explicit stop retry", () =>
  withRun(async (state) => {
    state.run.options = forceLayoutOptions({ mode: "hierarchical" });
    state.persistence.route = async () => {
      throw new Error("Route save rejected.");
    };
    await assert.rejects(deadline(state.ui.stop(true)), /Route save rejected/);
    assert.equal(state.ui.active(), true);
    assert.equal(state.calls.includes("clear"), false);
    state.persistence.route = async () => cleanRoutes;
    await deadline(state.ui.stop(true));
    state.retired(2);
  }));

test("retiring a view cancels route refinement without waiting for obsolete work", () =>
  withRun(async (state) => {
    state.run.options = forceLayoutOptions({ mode: "hierarchical" });
    const routes = deferred<LiveHierarchyRoutingQuality>(),
      started = deferred<void>();
    let observed: AbortSignal | undefined;
    state.persistence.route = async (_model, _view, _options, signal) => {
      observed = signal;
      started.resolve();
      return routes.promise;
    };
    const closing = state.ui.stop(true);
    await deadline(started.promise);
    state.removeView();
    await deadline(Promise.all([closing, state.ui.stop(false)]));
    assert.equal(observed?.aborted, true);
    state.retired();
    routes.reject(new Error("Late routing error."));
    await Promise.resolve();
    await Promise.resolve();
    assert.deepEqual(state.errors, []);
  }));

test("switching away from hierarchy discards a late route quality result", () =>
  withRun(async (state) => {
    const run = state.ui["run"];
    assert.ok(run);
    run.options = forceLayoutOptions({ mode: "hierarchical" });
    const routes = deferred<LiveHierarchyRoutingQuality>(),
      started = deferred<void>();
    state.persistence.route = async () => {
      started.resolve();
      return routes.promise;
    };
    const finishing = state.ui["finishHierarchy"](run);
    await deadline(started.promise);
    state.ui["cancelRouting"](run);
    run.options = forceLayoutOptions({ mode: "free" }, run.options);
    routes.resolve(cleanRoutes);
    await deadline(finishing);
    assert.equal(run.routeQuality, undefined);
    assert.equal(run.routedGeneration, undefined);
    await state.ui.stop(false);
  }));

test("a later geometry observation invalidates an earlier clean route report", () =>
  withRun(async (state) => {
    const run = state.ui["run"];
    assert.ok(run);
    run.options = forceLayoutOptions({ mode: "hierarchical" });
    run.manualPaused = true;
    run.state = "settled";
    run.signature = state.ui["signature"](state.snapshot, run.profile, "main", run.options);
    run.routeQuality = cleanRoutes;
    run.routedGeneration = run.generation;
    run.routeInput = liveRoutingSignature(
      state.snapshot.document,
      run.profile,
      "main",
      getDisplayOptions(run.modelId),
    );
    state.snapshot.document.views.main.nodes.node.x += 100;
    state.ui.observe(state.snapshot);
    assert.equal(run.routeQuality, undefined);
    assert.equal(run.routedGeneration, undefined);
    await state.ui.stop(false);
  }));

test("a resize during route saving cannot validate geometry from before the resize", () =>
  withRun(async (state) => {
    const run = state.ui["run"];
    assert.ok(run);
    run.options = forceLayoutOptions({ mode: "hierarchical" });
    const routes = deferred<void>(),
      started = deferred<void>();
    const signature = liveRoutingSignature(
      state.snapshot.document,
      run.profile,
      "main",
      getDisplayOptions(run.modelId),
    );
    state.ui["ctx"].routeHierarchy = async () => {
      started.resolve();
      await routes.promise;
      return { quality: cleanRoutes, signature };
    };
    const finishing = state.ui["finishHierarchy"](run);
    await deadline(started.promise);
    state.snapshot.document.views.main.nodes.node.width += 100;
    routes.resolve();
    await deadline(finishing);
    assert.equal(run.routeQuality, undefined);
    assert.match(run.routeIssue ?? "", /diagram changed/);
    await state.ui.stop(false);
  }));

test("settling status distinguishes actual stability, stalled progress, and the safety tick limit", () =>
  withRun(async (state) => {
    const run = state.ui["run"];
    assert.ok(run);
    run.options = forceLayoutOptions({ keepSettling: true });
    run.state = "running";
    run.frame = {
      epoch: 1,
      version: 0,
      ids: ["node"],
      positions: new Float32Array([20, 30]),
      ticks: 100,
      alpha: 0.08,
      settled: false,
      maxSpeed: 0.1,
      energy: 0.01,
      repulsionVisits: 1,
      collisionChecks: 0,
      tickMs: 1,
      phase: "settling",
      reheatCount: 2,
      stableWindowTicks: 0,
      maxDisplacement: 0.1,
    };
    state.ui["status"](run, true);
    assert.match(run.status.textContent ?? "", /^Settling · 2 automatic reheats/);
    assert.equal(run.panel.dataset.keepSettling, "true");
    assert.equal(run.panel.dataset.phase, "settling");
    assert.equal(run.panel.dataset.reheatCount, "2");
    run.state = "settled";
    run.frame.settled = true;
    run.frame.phase = "settled";
    run.frame.settleReason = "stable";
    state.ui["status"](run, true);
    assert.match(run.status.textContent ?? "", /^Stable/);
    run.frame.phase = "stalled";
    run.frame.settleReason = "stalled";
    state.ui["status"](run, true);
    assert.match(run.status.textContent ?? "", /^Stopped improving/);
    run.frame.phase = "stalled";
    run.frame.settleReason = "tick-limit";
    state.ui["status"](run, true);
    assert.match(run.status.textContent ?? "", /^Stopped at the simulation limit/);
    assert.doesNotMatch(run.status.textContent ?? "", /Stable/);
    await state.ui.stop(false);
  }));

test("saving Stop keeps the frame flushed by pause and seals the run against further input and frames", async () => {
  class Element extends EventTarget {
    dataset: Record<string, string> = {};
    disabled = false;
    checked = false;
    textContent = "";
    setAttribute() {}
    append() {}
    remove() {}
  }
  const elements: Element[] = [],
    messages: ForceLayoutWorkerRequest[] = [];
  const worker: ForceLayoutWorkerPort = {
    postMessage: (message) => messages.push(message),
    terminate() {},
    onmessage: null,
    onerror: null,
  };
  const document = Object.assign(new EventTarget(), {
    hidden: false,
    body: new Element(),
    getElementById: () => undefined,
    createElement() {
      const item = new Element();
      elements.push(item);
      return item;
    },
  });
  const window = Object.assign(new EventTarget(), {
    setInterval: () => 0,
    clearInterval,
    setTimeout,
    clearTimeout,
  });
  const globals = {
    document,
    window,
    // biome-ignore lint/complexity/useArrowFunction: fake Worker is constructed with `new` by the runner
    Worker: function () {
      return worker;
    },
  };
  const previous = Object.keys(globals).map(
    (key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const,
  );
  for (const [key, value] of Object.entries(globals))
    Object.defineProperty(globalThis, key, { configurable: true, value });
  const { ui, snapshot, canvasMethods, errors } = fixture(false);
  const flushing = deferred<boolean>(),
    started = deferred<void>();
  const buffered: Parameters<DiagramCanvas["bufferLayout"]>[0][] = [],
    previewed: typeof buffered = [];
  let flushes = 0;
  canvasMethods.bufferLayout = async (placements) => {
    buffered.push(placements);
  };
  canvasMethods.previewLayout = async (placements) => {
    previewed.push(placements);
  };
  canvasMethods.flushGeometry = async () => {
    flushes++;
    started.resolve();
    return flushing.promise;
  };
  const nodes = snapshot.document.views.main.nodes;
  for (const [index, id] of ["node", "other"].entries()) {
    snapshot.document.entities[id] = { id, label: id, type: "test", properties: {} };
    nodes[id] = { id, entityId: id, x: 20 + index * 100, y: 30, width: 100, height: 60 };
  }
  try {
    await ui.start();
    const run = ui["run"];
    assert.ok(run);
    const resume = elements.find((item) => item.textContent === "Pause layout");
    assert.ok(resume);
    const stop = elements.find((item) => item.textContent === "×");
    assert.ok(stop);
    const reheat = elements.find((item) => item.textContent === "Reheat once");
    assert.ok(reheat);
    const pin = elements.find((item) => item.textContent === "Pin selected");
    assert.ok(pin);
    const keepSettling = elements.find((item) => item.dataset.option === "keep-settling");
    assert.ok(keepSettling);
    assert.equal(keepSettling.checked, false, "Each new session starts with Keep settling off.");
    const beforeConfiguration = messages.length;
    keepSettling.checked = true;
    keepSettling.dispatchEvent(new Event("change"));
    assert.deepEqual(
      messages.slice(beforeConfiguration).map((message) => message.type),
      ["configure"],
    );
    const configured = messages.at(-1);
    assert.ok(configured?.type === "configure");
    assert.deepEqual(configured.options, { keepSettling: true });
    assert.equal(run.options.keepSettling, true);
    const frame = (x: number) => {
      const latest = messages.at(-1);
      assert.ok(latest);
      return {
        epoch: latest.epoch,
        version: latest.version,
        ids: ["node", "other"],
        positions: new Float32Array([x, 35, 120, 30]),
        ticks: 1,
        alpha: 1,
        settled: false,
        maxSpeed: 0,
        energy: 0,
        repulsionVisits: 0,
        collisionChecks: 0,
        tickMs: 0,
        phase: "cooling" as const,
        reheatCount: 0,
        stableWindowTicks: 0,
        maxDisplacement: 0,
      };
    };
    const final = frame(45);
    worker.onmessage?.(
      new MessageEvent<ForceLayoutWorkerResponse>("message", {
        data: {
          type: "frame",
          epoch: final.epoch,
          version: final.version,
          positions: final.positions.buffer,
          stats: final,
        },
      }),
    );
    // Stop must synchronously collect the frame queued by the runner, before its scheduled delivery.
    stop.dispatchEvent(new Event("click"));
    await deadline(started.promise);
    const expected = [
      { occurrenceId: "node", x: 45, y: 35 },
      { occurrenceId: "other", x: 120, y: 30 },
    ];
    assert.deepEqual(buffered, [expected]);
    assert.deepEqual(previewed, [expected]);

    const sent = messages.length;
    resume.dispatchEvent(new Event("click"));
    reheat.dispatchEvent(new Event("click"));
    pin.dispatchEvent(new Event("click"));
    keepSettling.checked = false;
    keepSettling.dispatchEvent(new Event("change"));
    ui["frame"](run, frame(90));
    assert.deepEqual(
      messages.slice(sent).map((message) => message.type),
      [],
    );
    assert.equal(resume.disabled && reheat.disabled && pin.disabled && keepSettling.disabled, true);
    assert.equal(
      run.options.keepSettling,
      true,
      "A disabled control cannot change the sealed session.",
    );
    assert.deepEqual(previewed, [expected]);
    assert.equal(run.generation, run.bufferedGeneration);
    assert.deepEqual(buffered, [expected]);
    assert.equal(await ui.pauseAndFlush(), false);
    document.hidden = true;
    document.dispatchEvent(new Event("visibilitychange"));
    flushing.resolve(true);
    await deadline(ui.stop());
    assert.equal(ui.active(), false);
    assert.equal(flushes, 1);
    assert.deepEqual(errors, []);
    await ui.start();
    const nextKeepSettling = elements
      .filter((item) => item.dataset.option === "keep-settling")
      .at(-1);
    assert.ok(nextKeepSettling);
    assert.notEqual(nextKeepSettling, keepSettling);
    assert.equal(
      nextKeepSettling.checked,
      false,
      "Keep settling is not persisted into the next session.",
    );
  } finally {
    flushing.resolve(true);
    try {
      await deadline(ui.stop(false));
    } finally {
      for (const [key, descriptor] of previous) {
        if (descriptor) Object.defineProperty(globalThis, key, descriptor);
        else Reflect.deleteProperty(globalThis, key);
      }
    }
  }
});
