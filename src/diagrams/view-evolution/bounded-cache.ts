/** Serialized byte accounting bounds retained snapshots as well as the number of entries. */
export class BoundedViewCache<T> {
  private readonly entries = new Map<string, { value: T; bytes: number }>();
  private bytes = 0;
  constructor(
    private readonly maximumEntries: number,
    private readonly maximumBytes: number,
  ) {}
  get(id: string): T | undefined {
    return this.entries.get(id)?.value;
  }
  set(id: string, value: T): void {
    const bytes = Buffer.byteLength(JSON.stringify(value));
    const previous = this.entries.get(id);
    if (previous) {
      this.entries.delete(id);
      this.bytes -= previous.bytes;
    }
    if (bytes > this.maximumBytes) return;
    this.entries.set(id, { value, bytes });
    this.bytes += bytes;
    while (this.entries.size > this.maximumEntries || this.bytes > this.maximumBytes) {
      const first = this.entries.entries().next().value;
      if (!first) break;
      this.entries.delete(first[0]);
      this.bytes -= first[1].bytes;
    }
  }
  *values(): IterableIterator<T> {
    for (const entry of this.entries.values()) yield entry.value;
  }
}
