import { AsyncLocalStorage } from "node:async_hooks";
import { setTimeout as delay } from "node:timers/promises";
import { DomainError } from "../contracts.js";

export const SOURCE_LEASE_WAIT_MS = 10_000;

/** Internal timing seam: production uses monotonic time and cancellable timers. */
export interface SourceLeaseRetryRuntime {
  now(): number;
  wait(milliseconds: number, signal?: AbortSignal): Promise<void>;
  random(): number;
}

export const sourceLeaseRetryRuntime: SourceLeaseRetryRuntime = {
  now: () => performance.now(),
  wait: (milliseconds, signal) => delay(milliseconds, undefined, { signal }),
  random: () => Math.random(),
};

interface Admission {
  ready: Promise<void>;
  start(): void;
  state: "waiting" | "active" | "finished";
}
interface AdmissionQueue {
  active?: Admission;
  waiting: Admission[];
}
interface HeldAdmission {
  active: boolean;
}

const queues = new Map<string, AdmissionQueue>();
const heldAdmissions = new AsyncLocalStorage<ReadonlyMap<string, HeldAdmission>>();

function advance(identity: string, queue: AdmissionQueue): void {
  if (queue.active) return;
  const next = queue.waiting.shift();
  if (next) {
    queue.active = next;
    next.state = "active";
    next.start();
  } else if (queues.get(identity) === queue) queues.delete(identity);
}

/**
 * Same-process requests queue by real storage identity before touching the OS
 * lease. Independent storages stay parallel, and nested acquisition of a held
 * storage fails immediately instead of waiting for its own callback to finish.
 */
export async function withSourceLeaseAdmission<T>(
  identity: string,
  runtime: SourceLeaseRetryRuntime,
  exhausted: () => Promise<DomainError>,
  task: (deadline: number) => Promise<T>,
): Promise<T> {
  const inherited = heldAdmissions.getStore();
  if (inherited?.get(identity)?.active)
    throw new DomainError(
      "SOURCE_LOCK_REENTRY",
      "A source transaction for this storage is already active in this task.",
      [],
      500,
    );
  const deadline = runtime.now() + SOURCE_LEASE_WAIT_MS;
  let start!: () => void;
  const ready = new Promise<void>((resolve) => {
    start = resolve;
  });
  const admission: Admission = { ready, start, state: "waiting" };
  const queue = queues.get(identity) ?? { waiting: [] };
  queues.set(identity, queue);
  queue.waiting.push(admission);
  advance(identity, queue);
  try {
    if (admission.state === "waiting") {
      const timer = new AbortController();
      try {
        await Promise.race([
          admission.ready,
          runtime.wait(Math.max(0, deadline - runtime.now()), timer.signal).then(async () => {
            throw await exhausted();
          }),
        ]);
      } finally {
        timer.abort();
      }
    }
    if (runtime.now() >= deadline) throw await exhausted();
    const held = { active: true },
      context = new Map(inherited);
    context.set(identity, held);
    try {
      return await heldAdmissions.run(context, () => task(deadline));
    } finally {
      held.active = false;
    }
  } finally {
    if (queue.active === admission) queue.active = undefined;
    else {
      const index = queue.waiting.indexOf(admission);
      if (index >= 0) queue.waiting.splice(index, 1);
    }
    admission.state = "finished";
    advance(identity, queue);
  }
}
