import { FrameworkError } from "../lib/errors.ts";

export type FileRefreshMode = "lexical" | "embedding";

export interface FileRefreshOptions {
  readonly withEmbeddings?: boolean;
  readonly signal?: AbortSignal;
}

export type FileRefreshReceipt<Receipt> = Receipt & { readonly mode: FileRefreshMode };

interface Waiter<Receipt> {
  readonly mode: FileRefreshMode;
  readonly resolve: (receipt: FileRefreshReceipt<Receipt>) => void;
  readonly reject: (error: unknown) => void;
}

interface Flight<Receipt> {
  readonly mode: FileRefreshMode;
  readonly controller: AbortController;
  readonly waiters: Set<Waiter<Receipt>>;
}

export function fileRefreshProviderUnavailable(): FrameworkError {
  return new FrameworkError(
    "CAPABILITY_UNAVAILABLE",
    "Embeddings were requested but no provider is configured or enabled.",
  );
}

/** Serialize refreshes of one cache, sharing only work that can satisfy a caller's mode. */
export class FileRefreshFlights<Receipt extends object> {
  private active: Flight<Receipt> | undefined;
  private pending = new Set<Waiter<Receipt>>();

  constructor(
    private readonly refresh: (mode: FileRefreshMode, signal: AbortSignal) => Promise<Receipt>,
  ) {}

  run(mode: FileRefreshMode, signal?: AbortSignal): Promise<FileRefreshReceipt<Receipt>> {
    if (signal?.aborted) return Promise.reject(signal.reason);

    return new Promise((resolve, reject) => {
      const onAbort = () => {
        const reason: unknown = signal?.reason;
        const active = this.active;
        if (active?.waiters.delete(waiter)) {
          // A single request does not own a shared refresh. Even after the last waiter
          // leaves, keep the cache reserved until the cooperative operation settles.
          if (active.waiters.size === 0) active.controller.abort(reason);
        } else {
          this.pending.delete(waiter);
        }
        waiter.reject(reason);
      };
      const waiter: Waiter<Receipt> = {
        mode,
        resolve: (receipt) => {
          signal?.removeEventListener("abort", onAbort);
          resolve(receipt);
        },
        reject: (error) => {
          signal?.removeEventListener("abort", onAbort);
          reject(error);
        },
      };
      signal?.addEventListener("abort", onAbort, { once: true });
      const active = this.active;
      if (
        active &&
        !active.controller.signal.aborted &&
        (active.mode === "embedding" || mode === "lexical")
      ) {
        active.waiters.add(waiter);
      } else {
        this.pending.add(waiter);
        this.advance();
      }
    });
  }

  private advance(): void {
    if (this.active || this.pending.size === 0) return;
    const waiters = this.pending;
    this.pending = new Set();
    const mode = [...waiters].some((waiter) => waiter.mode === "embedding")
      ? "embedding"
      : "lexical";
    const flight: Flight<Receipt> = { mode, waiters, controller: new AbortController() };
    this.active = flight;
    void this.perform(flight);
  }

  private async perform(flight: Flight<Receipt>): Promise<void> {
    try {
      const receipt = await this.refresh(flight.mode, flight.controller.signal);
      const completed = { ...receipt, mode: flight.mode };
      for (const waiter of flight.waiters) waiter.resolve(completed);
    } catch (error) {
      for (const waiter of flight.waiters) {
        // A failed embedding refresh may not have scanned at all. Lexical callers
        // need one shared lexical receipt rather than an unrelated provider error.
        if (flight.mode === "embedding" && waiter.mode === "lexical") this.pending.add(waiter);
        else waiter.reject(error);
      }
    } finally {
      this.active = undefined;
      this.advance();
    }
  }
}
