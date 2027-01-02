import { setTimeout as yieldTurn } from "node:timers/promises";
import { WatchStoppedError, waitForShared } from "../../lib/vault/watch-lifecycle.ts";
import type { WatchSource } from "../../lib/vault/watcher.ts";
import { withLogTimestamp } from "../../logging.js";

export interface PublishedProjectionSources {
  readonly generation: number;
  /** Exact SHA-256 byte hashes committed with the durable projection generation. */
  readonly fingerprints: ReadonlyMap<string, string>;
  /** An optimistic database write has not yet recorded filesystem completion. */
  readonly pendingSourceWrite?: boolean;
}

export interface ProjectionRefreshResult {
  readonly changed: boolean;
  readonly generation: number;
}

export interface ProjectionSourceInventoryResult {
  readonly keys: readonly string[];
  /** Incomplete discovery never establishes that unobserved sources were deleted. */
  readonly complete: boolean;
  readonly issueCodes?: readonly string[];
}

export interface ProjectionReconciliationHooks {
  /** Enter the repository's existing source queue; this class owns no source lock. */
  readonly schedule: <T>(work: () => Promise<T>, signal: AbortSignal) => Promise<T>;
  /** Complete, confined path inventory; never read every file's contents here. */
  readonly inventory: (signal: AbortSignal) => Promise<ProjectionSourceInventoryResult>;
  readonly fingerprint: (key: string, signal: AbortSignal) => Promise<string | null>;
  /** Read current SQLite state each time, including newer foreground publications. */
  readonly published: () =>
    | PublishedProjectionSources
    | undefined
    | Promise<PublishedProjectionSources | undefined>;
  /** Freshly observe authoritative sources and atomically publish their projection. */
  readonly refresh: (signal: AbortSignal) => Promise<ProjectionRefreshResult>;
  /** Validate the complete previous read projection; a file-hash manifest alone is insufficient. */
  readonly startupFallback?: () =>
    | { readonly generation: number; readonly inventorySize?: number }
    | undefined
    | Promise<{ readonly generation: number; readonly inventorySize?: number } | undefined>;
}

export interface ProjectionReconciliationReport extends ProjectionRefreshResult {
  readonly sampled: number;
  readonly inventorySize: number;
  readonly invalidationGeneration: number;
}

export interface ProjectionReconciliationWarning {
  readonly component: "model-studio";
  readonly context: "projection-reconciliation";
  readonly code: string;
  readonly message: string;
  readonly phase: "watch" | "startup" | "reconcile" | "shutdown" | "observer";
}

export interface ProjectionReconciliationOptions {
  readonly watcher?: WatchSource;
  readonly debounceMs?: number;
  readonly rescanIntervalMs?: number;
  readonly batchSize?: number;
  readonly maxPasses?: number;
  readonly random?: () => number;
  readonly onChange?: (report: ProjectionReconciliationReport) => void | Promise<void>;
  /** Called after leaving the repository queue, including unchanged checks. */
  readonly onComplete?: (report: ProjectionReconciliationReport) => void | Promise<void>;
  /** Receives safe codes/context only, never source paths, contents or raw error text. */
  readonly onError?: (warning: ProjectionReconciliationWarning) => void | Promise<void>;
}

interface PendingCheck {
  force: boolean;
  periodic: boolean;
  keys: Set<string>;
  generation: number;
}

/**
 * Filesystem notifications are hints. Durable input hashes decide whether work is
 * needed; randomized sweeps recover missed changes without rereading every file.
 */
export class ProjectionReconciliation {
  private readonly debounceMs: number;
  private readonly rescanIntervalMs: number;
  private readonly batchSize: number;
  private readonly maxPasses: number;
  private readonly random: () => number;
  private readonly abort = new AbortController();
  private readonly pendingKeys = new Set<string>();
  private sweep: string[] = [];
  private sweepKeys = new Set<string>();
  private force = false;
  private periodicRequested = false;
  private generation = 0;
  private failures = 0;
  private started = false;
  private stopped = false;
  private watchActive = false;
  private watcherClosing?: Promise<void>;
  private starting?: Promise<ProjectionReconciliationReport>;
  private running?: Promise<ProjectionReconciliationReport>;
  private completed?: ProjectionReconciliationReport;
  private closing?: Promise<void>;
  private debounce?: ReturnType<typeof setTimeout>;
  private periodic?: ReturnType<typeof setTimeout>;

  constructor(
    private readonly hooks: ProjectionReconciliationHooks,
    private readonly options: ProjectionReconciliationOptions = {},
  ) {
    this.debounceMs = options.debounceMs ?? 100;
    this.rescanIntervalMs = options.rescanIntervalMs ?? 60_000;
    this.batchSize = options.batchSize ?? 32;
    this.maxPasses = options.maxPasses ?? 4;
    this.random = options.random ?? Math.random;
    for (const value of [this.debounceMs, this.rescanIntervalMs])
      if (!Number.isSafeInteger(value) || value < 0)
        throw new TypeError("Reconciliation intervals must be nonnegative integers.");
    for (const value of [this.batchSize, this.maxPasses])
      if (!Number.isSafeInteger(value) || value < 1)
        throw new TypeError("Reconciliation batch and pass limits must be positive integers.");
  }

  get syncing(): boolean {
    return this.running !== undefined;
  }
  get dirty(): boolean {
    return this.force || this.periodicRequested || this.pendingKeys.size > 0;
  }
  get invalidationGeneration(): number {
    return this.generation;
  }
  get watching(): boolean {
    return this.watchActive && !this.stopped;
  }

  private ensureOpen(): void {
    if (this.stopped) throw new WatchStoppedError();
    this.abort.signal.throwIfAborted();
  }

  private report(error: unknown, phase: ProjectionReconciliationWarning["phase"]): void {
    const value = error && typeof error === "object" && "code" in error ? error.code : undefined;
    const code =
      typeof value === "string" && /^[a-zA-Z][a-zA-Z0-9_]{0,95}$/.test(value)
        ? value
        : "PROJECTION_RECONCILIATION_FAILED";
    const warning: ProjectionReconciliationWarning = {
      component: "model-studio",
      context: "projection-reconciliation",
      phase,
      code,
      message: "Background source verification failed; the last published projection was retained.",
    };
    try {
      if (this.options.onError) {
        const observed = this.options.onError(warning);
        if (observed) void Promise.resolve(observed).catch(() => undefined);
      } else console.warn(JSON.stringify(withLogTimestamp(warning)));
    } catch {
      /* Diagnostic observers cannot poison reconciliation or cleanup. */
    }
  }

  start(): Promise<ProjectionReconciliationReport> {
    if (this.stopped) return Promise.reject(new WatchStoppedError());
    this.starting ??= this.initialize();
    return this.starting;
  }

  private async initialize(): Promise<ProjectionReconciliationReport> {
    try {
      // Subscribe first, so changes during the initial source observation remain dirty.
      let reportedWatchError: unknown;
      this.watchActive = this.options.watcher !== undefined;
      try {
        await this.options.watcher?.start({
          onChange: (change) => {
            if (this.watchActive) this.invalidate(change.path);
          },
          onError: (error) => {
            if (this.stopped || !this.watchActive) return;
            reportedWatchError = error;
            this.report(error, "watch");
            this.requestResync();
          },
        });
      } catch (watchError) {
        this.watchActive = false;
        if (!this.stopped && watchError !== reportedWatchError) this.report(watchError, "watch");
        await this.closeWatcher().catch((closeError) => this.report(closeError, "shutdown"));
        // Notifications are optional hints. Verify sources before readiness,
        // then let periodic inventory/hash batches recover missed events.
      }
      this.ensureOpen();
      this.started = true;
      this.force = true;
      const result = await this.run();
      this.ensureOpen();
      this.armPeriodic();
      return result;
    } catch (error) {
      if (!this.stopped) this.report(error, "startup");
      // A failed mandatory scan must remain visible and dirty. A host-validated
      // prior projection can serve reads while the same lifecycle retries; no
      // prior projection means startup still fails rather than presenting emptiness.
      if (!this.stopped && this.started && this.hooks.startupFallback) {
        let previous: Awaited<
          ReturnType<NonNullable<ProjectionReconciliationHooks["startupFallback"]>>
        >;
        try {
          previous = await this.hooks.startupFallback();
        } catch (fallbackError) {
          this.report(fallbackError, "startup");
        }
        if (!this.stopped && previous) {
          this.force = true;
          this.armDebounce();
          this.armPeriodic();
          return {
            changed: false,
            generation: previous.generation,
            sampled: 0,
            inventorySize: previous.inventorySize ?? 0,
            invalidationGeneration: this.generation,
          };
        }
      }
      this.stopped = true;
      this.abort.abort(new WatchStoppedError());
      this.stopTimers();
      await this.closeWatcher().catch((closeError) => this.report(closeError, "shutdown"));
      throw error;
    }
  }

  /** Coalesce known add/change/unlink/rename sides; inventory establishes membership. */
  invalidate(key: string): void {
    if (this.stopped) return;
    this.pendingKeys.add(key);
    this.generation++;
    this.armDebounce();
  }

  /** An explicit unknown invalidation or repair request requires a fresh observation. */
  requestResync(): void {
    if (this.stopped) return;
    this.force = true;
    this.generation++;
    this.armDebounce();
  }

  resync(signal?: AbortSignal): Promise<ProjectionReconciliationReport> {
    if (this.stopped) return Promise.reject(new WatchStoppedError());
    if (signal?.aborted) return Promise.reject(signal.reason);
    this.force = true;
    return waitForShared(this.waitForGeneration(++this.generation), signal);
  }

  /** One periodic batch; also useful for an operator-requested integrity check. */
  check(signal?: AbortSignal): Promise<ProjectionReconciliationReport> {
    if (this.stopped) return Promise.reject(new WatchStoppedError());
    if (signal?.aborted) return Promise.reject(signal.reason);
    this.periodicRequested = true;
    return waitForShared(this.waitForGeneration(++this.generation), signal);
  }

  private async waitForGeneration(generation: number): Promise<ProjectionReconciliationReport> {
    if (!this.started) await this.start();
    while (true) {
      this.ensureOpen();
      // Startup fallback is readable, but only a completed verification pass
      // can satisfy an explicit consistency barrier. A request arriving during
      // the last bounded pass must join the following run instead of the older report.
      if (this.completed && this.completed.invalidationGeneration >= generation)
        return this.completed;
      await this.run();
    }
  }

  private armDebounce(): void {
    if (!this.started || this.stopped || this.running || this.debounce) return;
    const backoff = this.failures
      ? Math.min(30_000, 500 * 2 ** Math.min(this.failures - 1, 6))
      : this.debounceMs;
    // Bound a burst's latency: later events join this window without resetting it.
    this.debounce = setTimeout(() => {
      this.debounce = undefined;
      void this.run().catch(() => undefined);
    }, backoff);
    this.debounce.unref();
  }

  private randomUnit(): number {
    const value = this.random();
    return Number.isFinite(value) ? Math.max(0, Math.min(1 - Number.EPSILON, value)) : 0.5;
  }

  private armPeriodic(): void {
    if (this.stopped || !this.rescanIntervalMs || this.periodic) return;
    const delay = Math.max(1, Math.round(this.rescanIntervalMs * (0.8 + this.randomUnit() * 0.4)));
    this.periodic = setTimeout(() => {
      this.periodic = undefined;
      this.periodicRequested = true;
      void this.run()
        .catch(() => undefined)
        .finally(() => this.armPeriodic());
    }, delay);
    this.periodic.unref();
  }

  private sample(keys: ReadonlySet<string>, limit: number): string[] {
    if (limit <= 0) return [];
    this.sweep = this.sweep.filter((key) => keys.has(key));
    if (!this.sweep.length) this.sweepKeys.clear();
    const added = [...keys].filter((key) => !this.sweepKeys.has(key));
    for (let i = added.length - 1; i > 0; i--) {
      const at = Math.floor(this.randomUnit() * (i + 1));
      [added[i], added[at]] = [added[at]!, added[i]!];
    }
    // Do not restart a sweep after each change: busy files must not starve its tail.
    for (const key of added) this.sweepKeys.add(key);
    this.sweep.push(...added);
    return this.sweep.splice(0, limit);
  }

  private async pass(request: PendingCheck): Promise<ProjectionReconciliationReport> {
    this.ensureOpen();
    const inventory = await this.hooks.inventory(this.abort.signal);
    const keys = new Set(inventory.keys);
    this.ensureOpen();
    if (!inventory.complete) {
      for (const code of new Set(
        inventory.issueCodes?.length ? inventory.issueCodes : ["SOURCE_INVENTORY_INCOMPLETE"],
      ))
        this.report({ code }, "reconcile");
    }
    let published: PublishedProjectionSources | undefined;
    if (!request.force) {
      try {
        published = await this.hooks.published();
      } catch (error) {
        // The database is a projection: a damaged/missing manifest must not
        // prevent rebuilding it from the authoritative files under this lease.
        this.report(error, "reconcile");
      }
    }
    let refresh =
      request.force ||
      !inventory.complete ||
      !published ||
      published.pendingSourceWrite === true ||
      keys.size !== published.fingerprints.size ||
      [...keys].some((key) => !published.fingerprints.has(key));
    const candidates = new Set<string>();
    if (!refresh) {
      for (const key of request.keys) if (keys.has(key)) candidates.add(key);
      if (request.periodic)
        for (const key of this.sample(keys, this.batchSize - candidates.size)) candidates.add(key);
    }
    let sampled = 0;
    for (const key of candidates) {
      this.ensureOpen();
      const actual = await this.hooks.fingerprint(key, this.abort.signal);
      sampled++;
      if (actual !== published?.fingerprints.get(key)) {
        refresh = true;
      }
    }
    this.ensureOpen();
    const result = refresh
      ? await this.hooks.refresh(this.abort.signal)
      : { changed: false, generation: published!.generation };
    return {
      ...result,
      sampled,
      inventorySize: keys.size,
      invalidationGeneration: request.generation,
    };
  }

  private run(): Promise<ProjectionReconciliationReport> {
    if (this.running) return this.running;
    if (this.stopped) return Promise.reject(new WatchStoppedError());
    if (this.debounce) clearTimeout(this.debounce);
    this.debounce = undefined;
    this.running = Promise.resolve()
      .then(async () => {
        let report: ProjectionReconciliationReport | undefined;
        for (let pass = 0; pass < this.maxPasses && this.dirty; pass++) {
          this.ensureOpen();
          const request: PendingCheck = {
            force: this.force,
            periodic: this.periodicRequested,
            // Reserve periodic capacity so a constantly changing subset cannot
            // prevent integrity checks of quiet files whose watcher events were lost.
            keys: new Set(
              [...this.pendingKeys].slice(
                0,
                this.force
                  ? undefined
                  : this.periodicRequested
                    ? Math.max(0, this.batchSize - 1)
                    : this.batchSize,
              ),
            ),
            generation: this.generation,
          };
          this.force = false;
          this.periodicRequested = false;
          for (const key of request.keys) this.pendingKeys.delete(key);
          try {
            report = await this.hooks.schedule(() => this.pass(request), this.abort.signal);
            this.failures = 0;
            if (report.changed && !this.stopped && this.options.onChange) {
              try {
                await this.options.onChange(report);
              } catch (error) {
                this.report(error, "observer");
              }
            }
            if (!this.stopped && this.options.onComplete) {
              try {
                await this.options.onComplete(report);
              } catch (error) {
                this.report(error, "observer");
              }
            }
            this.completed = report;
          } catch (error) {
            this.force ||= request.force;
            this.periodicRequested ||= request.periodic;
            for (const key of request.keys) this.pendingKeys.add(key);
            if (!this.stopped) {
              this.failures++;
              this.report(error, "reconcile");
            }
            throw error;
          }
          // Return to the host queue between passes, allowing waiting user writes first.
          if (this.dirty && pass + 1 < this.maxPasses)
            await yieldTurn(0, undefined, { signal: this.abort.signal });
        }
        if (report) return report;
        const published = await this.hooks.published();
        return {
          changed: false,
          generation: published?.generation ?? 0,
          sampled: 0,
          inventorySize: published?.fingerprints.size ?? 0,
          invalidationGeneration: this.generation,
        };
      })
      .finally(() => {
        this.running = undefined;
        if (this.dirty) this.armDebounce();
      });
    return this.running;
  }

  private stopTimers(): void {
    if (this.debounce) clearTimeout(this.debounce);
    if (this.periodic) clearTimeout(this.periodic);
    this.debounce = undefined;
    this.periodic = undefined;
  }

  private closeWatcher(): Promise<void> {
    this.watchActive = false;
    this.watcherClosing ??= Promise.resolve().then(() => this.options.watcher?.close());
    return this.watcherClosing;
  }

  shutdown(): Promise<void> {
    if (this.closing) return this.closing;
    this.stopped = true;
    this.abort.abort(new WatchStoppedError());
    this.stopTimers();
    this.closing = (async () => {
      const results = await Promise.allSettled([
        this.closeWatcher(),
        ...(this.starting ? [this.starting] : []),
        ...(this.running ? [this.running] : []),
      ]);
      if (results[0]?.status === "rejected") {
        this.report(results[0].reason, "shutdown");
        throw results[0].reason;
      }
    })();
    return this.closing;
  }
}
