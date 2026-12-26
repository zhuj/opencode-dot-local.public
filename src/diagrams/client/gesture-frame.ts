/** Keep only the newest pointer preview while preserving a synchronous release. */
export class GestureFrame<T> {
  private frame: number | undefined;
  private pending: { value: T } | undefined;

  constructor(
    private readonly consume: (value: T) => void,
    private readonly request: (callback: FrameRequestCallback) => number,
    private readonly cancelRequest: (handle: number) => void,
  ) {}

  schedule(value: T): void {
    this.pending = { value };
    if (this.frame !== undefined) return;
    this.frame = this.request(() => {
      const pending = this.pending;
      this.frame = undefined;
      this.pending = undefined;
      if (pending) this.consume(pending.value);
    });
  }

  /** Pointerup supplies its own final coordinates, even before the next frame. */
  flush(value: T): void {
    this.cancel();
    this.consume(value);
  }

  cancel(): void {
    if (this.frame !== undefined) this.cancelRequest(this.frame);
    this.frame = undefined;
    this.pending = undefined;
  }
}
