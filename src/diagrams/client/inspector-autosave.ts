export type InspectorSaveState = "idle" | "pending" | "saving" | "saved" | "invalid" | "error";
export interface InspectorSaveStatus {
  state: InspectorSaveState;
  message?: string;
}
interface Entry {
  revision: number;
  dirty: boolean;
  valid: boolean;
  composing: boolean;
  status: InspectorSaveStatus;
  timer?: ReturnType<typeof setTimeout>;
  task?: Promise<boolean>;
}

/** One typing burst is one edit. Later input waits for the preceding receipt. */
export class InspectorAutosave {
  private readonly entries = new Map<string, Entry>();
  constructor(
    private readonly context: { save(key: string): Promise<void>; changed(key: string): void },
    private readonly delay = 350,
  ) {}

  status(key: string): InspectorSaveStatus {
    return this.entries.get(key)?.status ?? { state: "idle" };
  }
  hasUnsettled(): boolean {
    return [...this.entries.values()].some((entry) => entry.dirty || !!entry.task);
  }

  changed(key: string, valid: boolean, immediate = false, composing = false): void {
    const entry = this.entries.get(key) ?? {
      revision: 0,
      dirty: false,
      valid: true,
      composing: false,
      status: { state: "idle" } as InspectorSaveStatus,
    };
    this.entries.set(key, entry);
    entry.revision++;
    entry.dirty = true;
    entry.valid = valid;
    entry.composing = composing;
    this.clearTimer(entry);
    entry.status = { state: entry.task ? "saving" : !valid && !composing ? "invalid" : "pending" };
    this.context.changed(key);
    if (!entry.task && valid && !composing)
      entry.timer = setTimeout(
        () => {
          void this.flush(key);
        },
        immediate ? 0 : this.delay,
      );
  }

  async flush(key: string): Promise<boolean> {
    const entry = this.entries.get(key);
    if (!entry) return true;
    this.clearTimer(entry);
    if (entry.task) {
      const saved = await entry.task;
      if (this.entries.get(key) === entry && entry.dirty)
        return entry.valid && !entry.composing && entry.status.state !== "error"
          ? this.flush(key)
          : false;
      return saved;
    }
    if (!entry.dirty) return true;
    if (!entry.valid || entry.composing) return false;
    const revision = entry.revision;
    entry.status = { state: "saving" };
    // Publish the task before calling application code, which may render synchronously.
    const task = Promise.resolve()
      .then(() => this.context.save(key))
      .then(
        () => true,
        (error) => {
          if (this.entries.get(key) === entry)
            entry.status = {
              state: "error",
              message: error instanceof Error ? error.message : String(error),
            };
          return false;
        },
      )
      .then((saved) => {
        if (this.entries.get(key) !== entry) return saved;
        entry.task = undefined;
        if (revision === entry.revision) {
          if (saved) {
            entry.dirty = false;
            entry.status = { state: "saved" };
          }
        } else {
          entry.status = { state: entry.valid || entry.composing ? "pending" : "invalid" };
          if (entry.valid && !entry.composing)
            entry.timer = setTimeout(() => {
              void this.flush(key);
            }, 0);
        }
        this.context.changed(key);
        return saved;
      });
    entry.task = task;
    this.context.changed(key);
    return task;
  }

  async flushAll(): Promise<boolean> {
    const results = await Promise.all([...this.entries.keys()].map((key) => this.flush(key)));
    return results.every(Boolean);
  }

  forget(key: string): void {
    const entry = this.entries.get(key);
    if (entry) this.clearTimer(entry);
    this.entries.delete(key);
    this.context.changed(key);
  }

  private clearTimer(entry: Entry): void {
    if (entry.timer !== undefined) clearTimeout(entry.timer);
    entry.timer = undefined;
  }
}
