import { AsyncResource } from "node:async_hooks";
import { DomainError } from "./contracts.js";

interface RefreshState {
  due: number;
  dirty: boolean;
  busy: number;
  editors: Map<string, number>;
  error?: string;
}
export interface ViewRefreshSchedulerOptions {
  idleMs?: number;
  changeDelayMs?: number;
}
interface RefreshCallbacks {
  list(): Promise<string[]>;
  refresh(id: string, signal: AbortSignal): Promise<void>;
  report(error: unknown, context: string): void;
}

/** Background scans have their own async scope and one bounded stream of work. */
export class ViewRefreshScheduler {
  private readonly scope = new AsyncResource("DiagramViewRefresh");
  private readonly states = new Map<string, RefreshState>();
  private readonly abort = new AbortController();
  private readonly idleMs: number;
  private readonly changeDelayMs: number;
  private timer?: ReturnType<typeof setTimeout>;
  private running?: Promise<void>;
  private active?: { id: string; controller: AbortController };
  private started = false;
  private closed = false;
  constructor(
    private readonly callbacks: RefreshCallbacks,
    options: ViewRefreshSchedulerOptions = {},
  ) {
    this.idleMs = options.idleMs ?? 5 * 60_000;
    this.changeDelayMs = options.changeDelayMs ?? 1_000;
    for (const value of [this.idleMs, this.changeDelayMs])
      if (!Number.isFinite(value) || value < 1)
        throw new Error("Dynamic view refresh delays must be positive finite milliseconds.");
  }
  start(): void {
    if (this.started || this.closed) return;
    this.started = true;
    this.running = this.scope
      .runInAsyncScope(async () => {
        try {
          for (const id of await this.callbacks.list()) {
            if (this.closed) return;
            const state = this.state(id);
            state.dirty = true;
            state.due = Date.now();
          }
        } catch (error) {
          if (!this.closed) this.callbacks.report(error, "dynamic view startup");
        }
      })
      .finally(() => {
        this.running = undefined;
        this.arm();
      });
  }
  touch(id: string): void {
    if (this.closed) return;
    const state = this.state(id);
    this.interrupt(id, state);
    state.due = Date.now() + (state.dirty ? this.changeDelayMs : this.idleMs);
    this.arm();
  }
  changed(id: string): void {
    if (this.closed) return;
    const state = this.state(id);
    this.interrupt(id, state);
    state.dirty = true;
    state.due = Date.now() + this.changeDelayMs;
    this.arm();
  }
  /** A disconnected editor expires automatically; one client's idle never releases another. */
  noteEditorActivity(id: string, clientId: string, active: boolean): void {
    const state = this.states.get(id);
    if (!state || this.closed) return;
    if (!/^[A-Za-z0-9_-]{1,128}$/u.test(clientId) || typeof active !== "boolean")
      throw new DomainError(
        "INVALID_EDITOR_ACTIVITY",
        "Editor activity needs a valid client identifier and boolean active flag.",
        [],
        422,
      );
    const now = Date.now();
    this.editorExpiry(state, now);
    if (active) {
      if (!state.editors.has(clientId) && state.editors.size >= 128)
        throw new DomainError(
          "EDITOR_ACTIVITY_LIMIT",
          "Too many active editors for this model.",
          [],
          429,
        );
      state.editors.set(clientId, now + 2_000);
      this.interrupt(id, state);
    } else state.editors.delete(clientId);
    state.due = now + (state.dirty ? this.changeDelayMs : this.idleMs);
    this.arm();
  }
  begin(id: string): void {
    if (!this.closed) {
      this.state(id).busy++;
      this.touch(id);
    }
  }
  end(id: string): void {
    const state = this.states.get(id);
    if (!state || this.closed) return;
    state.busy = Math.max(0, state.busy - 1);
    this.touch(id);
  }
  private state(id: string): RefreshState {
    let state = this.states.get(id);
    if (!state) {
      state = { due: Date.now() + this.idleMs, dirty: false, busy: 0, editors: new Map() };
      this.states.set(id, state);
    }
    return state;
  }
  private editorExpiry(state: RefreshState, now: number): number {
    let expiry = 0;
    for (const [clientId, deadline] of state.editors) {
      if (deadline <= now) state.editors.delete(clientId);
      else expiry = Math.max(expiry, deadline);
    }
    return expiry;
  }
  private interrupt(id: string, state: RefreshState): void {
    if (this.active?.id !== id) return;
    state.dirty = true;
    this.active.controller.abort(
      new DOMException("Model activity superseded optional view refresh.", "AbortError"),
    );
  }
  private arm(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = undefined;
    if (!this.started || this.closed || this.running || !this.states.size) return;
    const now = Date.now();
    const due = Math.min(
      ...[...this.states.values()]
        .filter((state) => !state.busy)
        .map((state) => Math.max(state.due, this.editorExpiry(state, now))),
    );
    if (!Number.isFinite(due)) return;
    this.timer = setTimeout(
      () => {
        this.timer = undefined;
        this.scope.runInAsyncScope(() => {
          this.running = this.tick().finally(() => {
            this.running = undefined;
            this.arm();
          });
        });
      },
      Math.max(0, due - Date.now()),
    );
    this.timer.unref?.();
  }
  private async tick(): Promise<void> {
    const now = Date.now();
    const ready = [...this.states.entries()]
      .filter(
        ([, state]) => !state.busy && state.due <= now && this.editorExpiry(state, now) <= now,
      )
      .sort(([left], [right]) => left.localeCompare(right));
    const entry = ready[0];
    if (!entry || this.closed) return;
    const [id, state] = entry;
    state.due = Infinity;
    state.dirty = false;
    const controller = new AbortController();
    const active = { id, controller };
    this.active = active;
    try {
      await this.callbacks.refresh(id, AbortSignal.any([this.abort.signal, controller.signal]));
      delete state.error;
    } catch (error) {
      if (this.closed || this.abort.signal.aborted) return;
      if (controller.signal.aborted) {
        state.dirty = true;
        state.due = Date.now() + this.changeDelayMs;
        return;
      }
      // Repeated fresh-snapshot races mean the user is still editing. This is
      // deferred derived work, not a failed user command or an operational warning.
      if (error instanceof DomainError && error.code === "VIEW_REFRESH_BUSY") {
        state.dirty = true;
        state.due = Date.now() + this.changeDelayMs;
        return;
      }
      const key = error instanceof Error ? `${error.name}:${error.message}` : String(error);
      if (state.error !== key) this.callbacks.report(error, `dynamic view refresh (${id})`);
      state.error = key;
    } finally {
      if (this.active === active) this.active = undefined;
      if (!Number.isFinite(state.due)) state.due = Date.now() + this.idleMs;
    }
  }
  dispose(): void {
    if (this.closed) return;
    this.closed = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = undefined;
    this.abort.abort();
    this.states.clear();
    this.scope.emitDestroy();
  }
  async close(): Promise<void> {
    this.dispose();
    await this.running;
  }
}
