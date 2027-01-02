export interface EditorActivityClock {
  now(): number;
  timer(callback: () => void, delay: number): number;
  clearTimer(id: number): void;
}

/** Advisory leases for derived server work. Saving never waits for this channel.
 * At most one request is in flight; newer unsent hints replace older ones, so
 * a slow connection cannot reorder an old idle hint after renewed activity. */
export function createEditorActivityReporter(options: {
  send(modelId: string, active: boolean): Promise<void>;
  clock?: EditorActivityClock;
  quietMs?: number;
  heartbeatMs?: number;
}) {
  const clock = options.clock ?? {
    now: () => performance.now(),
    timer: (callback: () => void, delay: number) => window.setTimeout(callback, delay),
    clearTimer: (id: number) => window.clearTimeout(id),
  };
  const quietMs = options.quietMs ?? 250,
    heartbeatMs = options.heartbeatMs ?? 1000;
  const pending = new Map<string, boolean>();
  let modelId: string | undefined,
    lastHeartbeat = -Infinity;
  let idleTimer: number | undefined,
    sending = false,
    active = false,
    disposed = false;

  function drain(): void {
    if (sending || !pending.size) return;
    const [id, value] = pending.entries().next().value!;
    pending.delete(id);
    sending = true;
    void Promise.resolve()
      .then(() => options.send(id, value))
      .catch(() => {
        // Hints expire on the server. Network failure must not block an edit,
        // show an unrelated error, or cause an unbounded retry queue.
      })
      .finally(() => {
        sending = false;
        drain();
      });
  }
  function enqueue(id: string, value: boolean): void {
    pending.set(id, value);
    if (pending.size > 32) pending.delete(pending.keys().next().value!);
    drain();
  }
  function clearIdle(): void {
    if (idleTimer !== undefined) clock.clearTimer(idleTimer);
    idleTimer = undefined;
  }
  function idle(): void {
    clearIdle();
    if (modelId && active) enqueue(modelId, false);
    active = false;
    lastHeartbeat = -Infinity;
  }

  return {
    setModel(next: string | undefined) {
      if (disposed || next === modelId) return;
      idle();
      modelId = next;
    },
    activity() {
      if (disposed || !modelId) return;
      if (!active || clock.now() - lastHeartbeat >= heartbeatMs) {
        enqueue(modelId, true);
        lastHeartbeat = clock.now();
      }
      active = true;
      clearIdle();
      idleTimer = clock.timer(idle, quietMs);
    },
    dispose() {
      if (disposed) return;
      idle();
      disposed = true;
    },
  };
}
