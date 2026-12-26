/** A replacement or cancellation can never publish an obsolete query result. */
export class LatestQueryTask<T> {
  private generation = 0;
  private controller?: AbortController;
  private closed = false;

  get pending(): boolean {
    return !!this.controller;
  }

  async run(work: (signal: AbortSignal) => Promise<T>): Promise<T | undefined> {
    if (this.closed) return;
    this.cancel();
    const generation = this.generation;
    const controller = new AbortController();
    this.controller = controller;
    try {
      const value = await work(controller.signal);
      return !this.closed && this.generation === generation && !controller.signal.aborted
        ? value
        : undefined;
    } catch (error) {
      if (this.closed || this.generation !== generation || controller.signal.aborted) return;
      throw error;
    } finally {
      if (this.controller === controller) this.controller = undefined;
    }
  }

  cancel(): void {
    this.generation++;
    this.controller?.abort();
    this.controller = undefined;
  }
  dispose(): void {
    this.closed = true;
    this.cancel();
  }
}
