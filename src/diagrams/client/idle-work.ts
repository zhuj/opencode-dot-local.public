/** Optional view maintenance only. Durable writes and edit acknowledgements never use this queue. */
export interface IdleWorkTask {
  readonly signal: AbortSignal;
  isCurrent(): boolean;
  /** Check cancellation and yield to another idle slice after the current budget is spent. */
  checkpoint(): Promise<void>;
}
export interface IdleWorkScope {
  schedule(key: string, work: (task: IdleWorkTask) => void | Promise<void>): void;
  cancel(key: string): void;
  dispose(): void;
}
export interface IdleWorkDeadline {
  timeRemaining(): number;
}
export interface IdleWorkClock {
  now(): number;
  timer(callback: () => void, delay: number): number;
  clearTimer(id: number): void;
  idle(callback: (deadline: IdleWorkDeadline) => void): number;
  cancelIdle(id: number): void;
}
export interface IdleWorkQueue extends IdleWorkScope {
  /** New input interrupts optional work, retaining only the latest job for each key. */
  activity(): void;
  clear(): void;
  scope(name: string): IdleWorkScope;
}

function browserClock(): IdleWorkClock {
  let serial = 0;
  const pending = new Map<number, { timer: number; native?: number }>();
  const cancel = (id: number) => {
    const request = pending.get(id);
    if (!request) return;
    pending.delete(id);
    window.clearTimeout(request.timer);
    if (request.native !== undefined && typeof window.cancelIdleCallback === "function")
      window.cancelIdleCallback(request.native);
  };
  return {
    now: () => performance.now(),
    timer: (callback, delay) => window.setTimeout(callback, delay),
    clearTimer: (id) => window.clearTimeout(id),
    idle(callback) {
      const id = ++serial,
        native = typeof window.requestIdleCallback === "function";
      const finish = (deadline?: IdleWorkDeadline) => {
        if (!pending.has(id) || (deadline && deadline.timeRemaining() < 1)) return;
        cancel(id);
        const started = performance.now();
        callback({
          timeRemaining: () =>
            Math.max(
              0,
              Math.min(6 - (performance.now() - started), deadline?.timeRemaining() ?? 6),
            ),
        });
      };
      // Some modal/headless pages stop producing idle frames. The queue has
      // already enforced its quiet interval; input cancels both contenders.
      const request: { timer: number; native?: number } = {
        timer: window.setTimeout(() => finish(), native ? 250 : 16),
      };
      pending.set(id, request);
      if (native) request.native = window.requestIdleCallback(finish);
      return id;
    },
    cancelIdle: cancel,
  };
}

/** Latest job wins per key. Input or replacement aborts active work at its next yield/await.
 * Jobs must check isCurrent before publishing asynchronous results and use checkpoint in loops.
 * Every start follows the quiet interval, including the browser's bounded idle
 * fallback. Input cancels pending starts and active checkpoint continuations. */
export function createIdleWorkQueue(
  options: {
    quietMs?: number;
    sliceMs?: number;
    clock?: IdleWorkClock;
    onError?: (error: unknown, key: string) => void;
  } = {},
): IdleWorkQueue {
  const clock = options.clock ?? browserClock();
  const quietMs = options.quietMs ?? 200,
    sliceMs = options.sliceMs ?? 6;
  type Job = { key: string; work: (task: IdleWorkTask) => void | Promise<void> };
  type Run = { job: Job; controller: AbortController };
  const jobs = new Map<string, Job>();
  let active: Run | undefined, timer: number | undefined, idle: number | undefined;
  let quietUntil = clock.now() + quietMs,
    disposed = false,
    scopeSerial = 0;

  const cancelStart = () => {
    if (timer !== undefined) clock.clearTimer(timer);
    if (idle !== undefined) clock.cancelIdle(idle);
    timer = undefined;
    idle = undefined;
  };
  const interrupt = () => {
    const running = active;
    active = undefined;
    running?.controller.abort();
  };
  const current = (run: Run) =>
    !disposed &&
    !run.controller.signal.aborted &&
    active === run &&
    jobs.get(run.job.key) === run.job;
  const cancelled = () => new DOMException("Background view work was superseded.", "AbortError");

  function arm() {
    if (disposed || active || !jobs.size || timer !== undefined || idle !== undefined) return;
    const wait = quietUntil - clock.now();
    if (wait > 0) {
      timer = clock.timer(() => {
        timer = undefined;
        arm();
      }, wait);
      return;
    }
    idle = clock.idle((deadline) => {
      idle = undefined;
      if (disposed || active || !jobs.size) return;
      if (clock.now() < quietUntil || deadline.timeRemaining() < 1) {
        arm();
        return;
      }
      const job = jobs.values().next().value as Job;
      const run: Run = { job, controller: new AbortController() };
      active = run;
      void execute(run, deadline);
    });
  }

  async function execute(run: Run, initialDeadline: IdleWorkDeadline) {
    let deadline = initialDeadline,
      started = clock.now();
    const check = () => {
      if (!current(run)) throw cancelled();
    };
    const task: IdleWorkTask = {
      signal: run.controller.signal,
      isCurrent: () => current(run),
      async checkpoint() {
        check();
        if (clock.now() - started < sliceMs && deadline.timeRemaining() > 1) return;
        deadline = await new Promise<IdleWorkDeadline>((resolve, reject) => {
          let handle: number | undefined;
          const abort = () => {
            if (handle !== undefined) clock.cancelIdle(handle);
            reject(cancelled());
          };
          run.controller.signal.addEventListener("abort", abort, { once: true });
          const resume = (next: IdleWorkDeadline) => {
            if (!current(run)) {
              run.controller.signal.removeEventListener("abort", abort);
              reject(cancelled());
              return;
            }
            if (next.timeRemaining() < 1) {
              handle = clock.idle(resume);
              return;
            }
            run.controller.signal.removeEventListener("abort", abort);
            resolve(next);
          };
          handle = clock.idle(resume);
        });
        check();
        started = clock.now();
      },
    };
    try {
      await run.job.work(task);
      if (current(run)) jobs.delete(run.job.key);
    } catch (error) {
      if (current(run)) {
        jobs.delete(run.job.key);
        options.onError?.(error, run.job.key);
      }
    } finally {
      if (active === run) active = undefined;
      arm();
    }
  }

  function schedule(key: string, work: Job["work"]) {
    if (disposed) return;
    if (active?.job.key === key) interrupt();
    jobs.set(key, { key, work });
    quietUntil = clock.now() + quietMs;
    cancelStart();
    arm();
  }
  function cancel(key: string) {
    jobs.delete(key);
    if (active?.job.key === key) interrupt();
    if (!jobs.size) cancelStart();
    arm();
  }
  function clear() {
    jobs.clear();
    cancelStart();
    interrupt();
  }
  return {
    schedule,
    cancel,
    clear,
    activity() {
      if (disposed) return;
      quietUntil = clock.now() + quietMs;
      cancelStart();
      interrupt();
      arm();
    },
    scope(name) {
      const prefix = `${name}:${++scopeSerial}:`;
      const keys = new Set<string>();
      let closed = false;
      return {
        schedule(key, work) {
          if (closed) return;
          keys.add(key);
          schedule(prefix + key, async (task) => {
            try {
              await work(task);
            } finally {
              // Interrupted jobs remain queued. Finished or failed current jobs
              // no longer need to be retained by the scope for future disposal.
              if (task.isCurrent()) keys.delete(key);
            }
          });
        },
        cancel(key) {
          keys.delete(key);
          cancel(prefix + key);
        },
        dispose() {
          closed = true;
          for (const key of keys) cancel(prefix + key);
          keys.clear();
        },
      };
    },
    dispose() {
      disposed = true;
      clear();
    },
  };
}
