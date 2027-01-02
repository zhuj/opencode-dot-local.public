import { DomainError } from "./contracts.js";

interface GeometryJob {
  release(): void;
  result: Promise<unknown>;
}
interface Lane {
  tail: Promise<void>;
  geometry: Set<GeometryJob>;
  writes: Set<Promise<unknown>>;
  timer?: ReturnType<typeof setTimeout>;
}

/**
 * Bounded deferral of durable layout writes. Results stay pending until work
 * commits; independently guarded calls retain their own order and failures.
 */
export class GeometryBuffer {
  private readonly lanes = new Map<string, Lane>();
  private pending = 0;
  private closing = false;
  constructor(
    private delayMs = 0,
    private maximumPending = 64,
  ) {
    if (!Number.isFinite(delayMs) || delayMs < 0 || delayMs > 5000)
      throw new Error("Geometry flush delay must be from 0 to 5000 milliseconds.");
  }

  defer<T>(id: string, work: () => Promise<T>): Promise<T> {
    this.assertOpen();
    if (this.pending >= this.maximumPending)
      return Promise.reject(
        new DomainError(
          "LAYOUT_QUEUE_FULL",
          "The layout save queue is full. Wait for pending saves to finish.",
          [],
          429,
        ),
      );
    const lane = this.lane(id);
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const result = lane.tail.then(async () => {
      await gate;
      return work();
    });
    const job = { release, result };
    lane.geometry.add(job);
    this.pending++;
    this.track(id, lane, result, job);
    if (this.delayMs === 0) release();
    else if (!lane.timer) lane.timer = setTimeout(() => this.release(lane), this.delayMs);
    return result;
  }

  mandatory<T>(id: string, work: () => Promise<T>): Promise<T> {
    this.assertOpen();
    const lane = this.lane(id);
    const pending = [...lane.geometry];
    this.release(lane);
    const result = lane.tail.then(async () => {
      await this.settle(pending);
      return work();
    });
    this.track(id, lane, result);
    return result;
  }

  async flush(id?: string): Promise<void> {
    const lanes =
      id === undefined
        ? [...this.lanes.values()]
        : [this.lanes.get(id)].filter((lane): lane is Lane => !!lane);
    const jobs = lanes.flatMap((lane) => [...lane.geometry]);
    lanes.forEach((lane) => this.release(lane));
    await this.settle(jobs);
  }

  async close(): Promise<void> {
    this.closing = true;
    const lanes = [...this.lanes.values()];
    const writes = lanes.flatMap((lane) => [...lane.writes]);
    lanes.forEach((lane) => this.release(lane));
    const results = await Promise.allSettled(writes);
    const failure = results.find(
      (result): result is PromiseRejectedResult => result.status === "rejected",
    );
    if (failure) throw failure.reason;
  }

  private assertOpen(): void {
    if (this.closing)
      throw new DomainError(
        "SERVICE_CLOSING",
        "The server is closing. Reconnect before editing.",
        [],
        503,
      );
  }
  private lane(id: string): Lane {
    let lane = this.lanes.get(id);
    if (!lane) {
      lane = { tail: Promise.resolve(), geometry: new Set(), writes: new Set() };
      this.lanes.set(id, lane);
    }
    return lane;
  }
  private release(lane: Lane): void {
    if (lane.timer) clearTimeout(lane.timer);
    lane.timer = undefined;
    for (const job of lane.geometry) job.release();
  }
  private track(id: string, lane: Lane, result: Promise<unknown>, job?: GeometryJob): void {
    lane.writes.add(result);
    const settled = result.then(
      () => undefined,
      () => undefined,
    );
    lane.tail = settled;
    void settled.then(() => {
      lane.writes.delete(result);
      if (job && lane.geometry.delete(job)) this.pending--;
      if (lane.tail === settled && !lane.geometry.size) {
        this.release(lane);
        if (this.lanes.get(id) === lane) this.lanes.delete(id);
      }
    });
  }
  private async settle(jobs: GeometryJob[]): Promise<void> {
    const results = await Promise.allSettled(jobs.map((job) => job.result));
    const failure = results.find(
      (result): result is PromiseRejectedResult => result.status === "rejected",
    );
    if (failure) throw failure.reason;
  }
}
