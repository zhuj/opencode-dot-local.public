import { ForceLayoutSimulation } from "../force-layout.js";
import type { ForceLayoutWorkerRequest, ForceLayoutWorkerResponse } from "./force-layout-runner.js";

const scope = globalThis as unknown as {
  onmessage: ((event: MessageEvent<ForceLayoutWorkerRequest>) => void) | null;
  postMessage(message: ForceLayoutWorkerResponse, transfer?: Transferable[]): void;
};
let simulation: ForceLayoutSimulation | undefined;
let epoch = 0,
  version = 0;
let started = false;
let paused = false;
let timer: ReturnType<typeof setTimeout> | undefined;
let lastFrame = -Infinity;

const cancel = () => {
  if (timer !== undefined) clearTimeout(timer);
  timer = undefined;
};
const state = (value: "running" | "paused" | "settled" | "stopped") =>
  scope.postMessage({ type: "state", epoch, version, state: value });
const interval = () =>
  simulation && simulation.size >= 3000
    ? 1000 / 12
    : simulation && simulation.size >= 800
      ? 50
      : 1000 / 30;
const frame = () => {
  if (!simulation) return;
  const positions = simulation.positions();
  scope.postMessage(
    {
      type: "frame",
      epoch,
      version,
      positions: positions.buffer as ArrayBuffer,
      stats: { ...simulation.stats },
    },
    [positions.buffer],
  );
  lastFrame = performance.now();
};
function batch(): void {
  timer = undefined;
  if (!simulation || paused) return;
  const start = performance.now();
  const count = simulation.size >= 3000 ? 1 : simulation.size >= 800 ? 2 : 4;
  // One indivisible O(n log n) tick can exceed this budget; no unbounded while loop follows it.
  for (
    let index = 0;
    index < count && performance.now() - start < 8 && !simulation.stats.settled;
    index++
  )
    simulation.tick();
  const settled = simulation.stats.settled;
  if (settled || performance.now() - lastFrame >= interval()) frame();
  if (settled) {
    state("settled");
    return;
  }
  timer = setTimeout(batch, 4);
}
const schedule = () => {
  if (!simulation || paused || timer !== undefined) return;
  timer = setTimeout(batch, 0);
};

scope.onmessage = ({ data: message }) => {
  try {
    if (message.type === "start") {
      if (
        started &&
        (message.epoch < epoch || (message.epoch === epoch && message.version <= version))
      )
        return;
      started = true;
      cancel();
      epoch = message.epoch;
      version = message.version;
      simulation = new ForceLayoutSimulation(message.graph, message.options);
      paused = !!message.paused;
      lastFrame = -Infinity;
      state(paused ? "paused" : "running");
      schedule();
      return;
    }
    if (message.epoch !== epoch || message.version <= version || !simulation) return;
    version = message.version;
    switch (message.type) {
      case "stop":
        cancel();
        simulation = undefined;
        state("stopped");
        break;
      case "pause":
        paused = true;
        cancel();
        state("paused");
        break;
      case "resume":
        paused = false;
        state("running");
        schedule();
        break;
      case "configure":
        simulation.configure(message.options);
        schedule();
        break;
      case "positions":
        simulation.updatePositions(message.updates);
        schedule();
        break;
      case "reheat":
        simulation.reheat(message.alpha);
        schedule();
        break;
    }
  } catch (error) {
    cancel();
    simulation = undefined;
    scope.postMessage({
      type: "error",
      epoch,
      version,
      message: error instanceof Error ? error.message : String(error),
    });
  }
};
