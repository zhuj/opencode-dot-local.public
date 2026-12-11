import type {
  ForceLayoutGraph,
  ForceLayoutOptions,
  ForceLayoutStats,
  ForcePositionUpdate,
} from "../force-layout.js";

export type ForceLayoutRunState = "running" | "paused" | "settled" | "stopped" | "error";
export interface ForceLayoutFrame extends ForceLayoutStats {
  epoch: number;
  version: number;
  ids: readonly string[];
  /** Top-left x/y pairs in ids order; owned by this frame after worker transfer. */
  positions: Float32Array;
}

export type ForceLayoutWorkerRequest =
  | {
      type: "start";
      epoch: number;
      version: number;
      graph: ForceLayoutGraph;
      options?: Partial<ForceLayoutOptions>;
      paused?: boolean;
    }
  | { type: "configure"; epoch: number; version: number; options: Partial<ForceLayoutOptions> }
  | { type: "positions"; epoch: number; version: number; updates: readonly ForcePositionUpdate[] }
  | { type: "reheat"; epoch: number; version: number; alpha?: number }
  | { type: "pause" | "resume" | "stop"; epoch: number; version: number };

export type ForceLayoutWorkerResponse =
  | {
      type: "frame";
      epoch: number;
      version: number;
      positions: ArrayBuffer;
      stats: ForceLayoutStats;
    }
  | { type: "state"; epoch: number; version: number; state: ForceLayoutRunState }
  | { type: "error"; epoch: number; version: number; message: string };

export interface ForceLayoutWorkerPort {
  postMessage(message: ForceLayoutWorkerRequest): void;
  terminate(): void;
  onmessage: ((event: MessageEvent<ForceLayoutWorkerResponse>) => void) | null;
  onerror: ((event: ErrorEvent) => void) | null;
}

export interface ForceLayoutRunnerOptions {
  onFrame(frame: ForceLayoutFrame): void;
  onState?(state: ForceLayoutRunState, epoch: number): void;
  onError?(error: Error): void;
  workerUrl?: string | URL;
  /** Dependency injection for deterministic lifecycle tests; production uses a dedicated Worker. */
  workerFactory?(): ForceLayoutWorkerPort;
}

export interface ForceLayoutRunner {
  start(graph: ForceLayoutGraph, options?: Partial<ForceLayoutOptions>): number;
  configure(options: Partial<ForceLayoutOptions>): void;
  updatePositions(updates: readonly ForcePositionUpdate[]): void;
  pin(id: string, x?: number, y?: number): void;
  unpin(id: string): void;
  reheat(alpha?: number): void;
  pause(): void;
  resume(): void;
  /** Deliver the newest already-received frame before a caller's explicit persistence boundary. */
  flush(): void;
  stop(): void;
  dispose(): void;
  state(): ForceLayoutRunState;
  latest(): ForceLayoutFrame | undefined;
}

/** The runner never writes layout to storage. The host decides when to persist its newest frame. */
export function createForceLayoutRunner(options: ForceLayoutRunnerOptions): ForceLayoutRunner {
  let worker: ForceLayoutWorkerPort | undefined;
  let epoch = 0,
    version = 0;
  let active = false,
    disposed = false,
    userPaused = false;
  let hidden = typeof document !== "undefined" && document.hidden;
  let ids: readonly string[] = [];
  let state: ForceLayoutRunState = "stopped";
  let pending: ForceLayoutFrame | undefined, latest: ForceLayoutFrame | undefined;
  let scheduled: number | ReturnType<typeof setTimeout> | undefined;
  const animationFrames = typeof requestAnimationFrame === "function";
  const setState = (next: ForceLayoutRunState) => {
    if (state === next) return;
    state = next;
    options.onState?.(next, epoch);
  };
  const cancelScheduled = () => {
    if (scheduled === undefined) return;
    if (animationFrames) cancelAnimationFrame(scheduled as number);
    else clearTimeout(scheduled as ReturnType<typeof setTimeout>);
    scheduled = undefined;
  };
  const flush = () => {
    cancelScheduled();
    const frame = pending;
    pending = undefined;
    if (!frame || disposed || !active || frame.epoch !== epoch || frame.version !== version) return;
    latest = frame;
    options.onFrame(frame);
    if (frame.settled && active && frame.epoch === epoch && frame.version === version)
      setState("settled");
  };
  const invalidate = () => {
    pending = undefined;
    cancelScheduled();
    version++;
  };
  const send = (message: ForceLayoutWorkerRequest) => worker?.postMessage(message);
  const ensureWorker = () => {
    if (worker) return;
    worker =
      options.workerFactory?.() ??
      new Worker(options.workerUrl ?? new URL("./force-layout-worker.js", import.meta.url), {
        type: "module",
      });
    worker.onmessage = (event) => {
      const message = event.data;
      if (disposed || !active || message.epoch !== epoch || message.version !== version) return;
      if (message.type === "error") {
        active = false;
        pending = undefined;
        cancelScheduled();
        setState("error");
        options.onError?.(new Error(message.message));
        return;
      }
      if (message.type === "state") {
        // A settled frame is delivered before its state notification so callers can safely flush it.
        if (message.state !== "settled") setState(message.state);
        return;
      }
      if (
        userPaused ||
        hidden ||
        message.positions.byteLength !== ids.length * 2 * Float32Array.BYTES_PER_ELEMENT
      )
        return;
      pending = {
        ...message.stats,
        epoch,
        version,
        ids,
        positions: new Float32Array(message.positions),
      };
      if (scheduled === undefined)
        scheduled = animationFrames ? requestAnimationFrame(flush) : setTimeout(flush, 0);
    };
    worker.onerror = (event) => {
      if (disposed || !active) return;
      active = false;
      pending = undefined;
      cancelScheduled();
      setState("error");
      options.onError?.(
        new Error(event.message || "The force-layout worker stopped unexpectedly."),
      );
      worker?.terminate();
      worker = undefined;
    };
  };
  const syncPause = () => {
    if (!active || disposed) return;
    flush();
    invalidate();
    const paused = userPaused || hidden;
    send({ type: paused ? "pause" : "resume", epoch, version });
    setState(paused ? "paused" : "running");
  };
  const visibility = () => {
    const wasHidden = hidden;
    hidden = document.hidden;
    if (hidden !== wasHidden) syncPause();
  };
  if (typeof document !== "undefined") document.addEventListener("visibilitychange", visibility);

  const runner: ForceLayoutRunner = {
    start(graph, configuration) {
      if (disposed) throw new Error("The force-layout runner has been disposed.");
      pending = undefined;
      latest = undefined;
      cancelScheduled();
      epoch++;
      version = 0;
      active = true;
      userPaused = false;
      ids = graph.nodes.map((node) => node.id);
      try {
        ensureWorker();
        send({ type: "start", epoch, version, graph, options: configuration, paused: hidden });
        setState(hidden ? "paused" : "running");
      } catch (error) {
        active = false;
        setState("error");
        options.onError?.(error instanceof Error ? error : new Error(String(error)));
      }
      return epoch;
    },
    configure(configuration) {
      if (!active || disposed) return;
      flush();
      const disarmingOnly =
        configuration.keepSettling === false &&
        Object.keys(configuration).every((key) => key === "keepSettling");
      invalidate();
      send({ type: "configure", epoch, version, options: configuration });
      if (!userPaused && !hidden && !(disarmingOnly && state === "settled")) setState("running");
    },
    updatePositions(updates) {
      if (!active || disposed || !updates.length) return;
      invalidate();
      send({ type: "positions", epoch, version, updates });
      if (!userPaused && !hidden) setState("running");
    },
    pin(id, x, y) {
      runner.updatePositions([{ id, x, y, pinned: true }]);
    },
    unpin(id) {
      runner.updatePositions([{ id, pinned: false }]);
    },
    reheat(alpha) {
      if (!active || disposed) return;
      invalidate();
      send({ type: "reheat", epoch, version, alpha });
      if (!userPaused && !hidden) setState("running");
    },
    pause() {
      userPaused = true;
      syncPause();
    },
    resume() {
      userPaused = false;
      syncPause();
    },
    flush,
    stop() {
      if (disposed) return;
      flush();
      if (active) send({ type: "stop", epoch, version: ++version });
      active = false;
      epoch++;
      pending = undefined;
      cancelScheduled();
      setState("stopped");
    },
    dispose() {
      if (disposed) return;
      runner.stop();
      disposed = true;
      worker?.terminate();
      worker = undefined;
      if (typeof document !== "undefined")
        document.removeEventListener("visibilitychange", visibility);
    },
    state: () => state,
    latest: () => latest,
  };
  return runner;
}
