import type { ModelSnapshot, Operation, Profile } from "../contracts.js";
import { restoreOperations } from "../editing.js";
import { compareSnapshotVersions, isOlderSnapshot, snapshotVersion } from "../snapshot-order.js";
import {
  acknowledgedDerivedHistory,
  acknowledgedHistoryTarget,
  historyTransitionTarget,
} from "./history-transition.js";
import type { IdleWorkScope } from "./idle-work.js";
import { JsonByteCount } from "./json-byte-count.js";

interface Transition {
  before: ModelSnapshot;
  after: ModelSnapshot;
  label: string;
}
interface Entry extends Transition {
  bytes?: number;
  mutationId?: string;
  activeMutation?: string;
  operations?: readonly Operation[];
}
interface Pending {
  before: ModelSnapshot;
  label: string;
  timer: ReturnType<typeof setTimeout>;
}

const maximumEntries = 20;
const maximumBytes = 6_000_000;
const acknowledgementTimeout = 20_000;

function isSuccessor(before: ModelSnapshot, after: ModelSnapshot): boolean {
  return (
    before.document.id === after.document.id &&
    before.document.revision + 1 === after.document.revision &&
    before.checksum !== after.checksum
  );
}

/** Browser-session history of acknowledged local writes, never inferred broadcasts. */
export class EditHistory {
  private entries: Entry[] = [];
  private cursor = 0;
  private boundary?: ModelSnapshot;
  private observed?: ModelSnapshot;
  private pending = new Map<string, Pending>();
  private acknowledged = new Map<string, Transition>();
  private replayToken?: symbol;
  private measurements = new WeakMap<ModelSnapshot["document"], JsonByteCount>();
  private optimistic = false;
  private activeReplay?: { entry: Entry; direction: "undo" | "redo"; mutationId?: string };
  private localReplays = new Map<string, { entry: Entry; direction: "undo" | "redo" }>();
  constructor(
    private changed: () => void,
    private notify: (message: string) => void,
    private work: IdleWorkScope,
  ) {}

  get canUndo(): boolean {
    return (this.optimistic || !this.pending.size) && !this.replayToken && this.cursor > 0;
  }
  get canRedo(): boolean {
    return (
      (this.optimistic || !this.pending.size) &&
      !this.replayToken &&
      this.cursor < this.entries.length
    );
  }
  get undoLabel(): string {
    return this.entries[this.cursor - 1]?.label ?? "edit";
  }
  get redoLabel(): string {
    return this.entries[this.cursor]?.label ?? "edit";
  }

  observe(snapshot: ModelSnapshot): void {
    if (this.boundary?.document.id !== snapshot.document.id) this.reset(snapshot);
    if (this.optimistic) {
      // Working documents intentionally share a source checksum while local edits queue.
      // Source corrections are reconciled by the coordinator; replay checks only touched fields.
      this.observed = snapshot;
      this.boundary = snapshot;
      this.changed();
      return;
    }
    // Observations may include a file replacement at the same revision.
    if (!this.observed || !isOlderSnapshot(snapshot, this.observed)) this.observed = snapshot;
    this.settle();
    this.changed();
  }

  /** Record local acceptance immediately, without waiting for source/index acknowledgement. */
  local(
    id: string,
    before: ModelSnapshot,
    after: ModelSnapshot,
    operations: readonly Operation[],
    label = "diagram edit",
  ): void {
    if (this.boundary?.document.id !== before.document.id) this.reset(before);
    if (
      after.document.id !== before.document.id ||
      this.entries.some((entry) => entry.mutationId === id)
    )
      return;
    this.optimistic = true;
    this.append({ before, after, label });
    const entry = this.entries.at(-1)!;
    entry.mutationId = id;
    entry.activeMutation = id;
    entry.operations = operations;
    this.boundary = after;
    this.observed = after;
    this.scheduleBudget();
    this.changed();
  }

  /** Record an exact server command receipt, never a later unassociated read. */
  committed(before: ModelSnapshot, after: ModelSnapshot, label = "view update"): void {
    if (before.document.id !== after.document.id)
      throw new Error("A history receipt must belong to one model.");
    if (before.checksum === after.checksum) return;
    if (this.boundary?.document.id !== before.document.id) this.reset(before);
    this.optimistic = true;
    this.append({ before, after, label });
    this.boundary = after;
    this.observed = after;
    this.scheduleBudget();
    this.changed();
  }

  /** Called by local submit admission when an Undo/Redo is queued without adding history. */
  replayAccepted(id: string): void {
    const replay = this.activeReplay;
    if (!replay) return;
    replay.mutationId = id;
    replay.entry.activeMutation = id;
    this.localReplays.set(id, { entry: replay.entry, direction: replay.direction });
  }

  begin(id: string, before: ModelSnapshot, label = "diagram edit"): void {
    if (!this.boundary) this.reset(before);
    if (this.boundary?.document.id !== before.document.id || this.pending.has(id)) return;
    const timer = setTimeout(() => this.reject(id), acknowledgementTimeout);
    this.pending.set(id, { before, label, timer });
    this.changed();
  }

  accept(
    id: string,
    beforeChecksum: string,
    after: ModelSnapshot,
    authoritativeBefore?: ModelSnapshot,
  ): void {
    if (this.optimistic) {
      const replay = this.localReplays.get(id);
      if (replay) {
        this.localReplays.delete(id);
        const entry = replay.entry;
        if (replay.direction === "undo")
          entry.before = {
            ...entry.before,
            document: acknowledgedHistoryTarget(
              entry.after.document,
              entry.before.document,
              after.document,
            ),
          };
        else {
          entry.after = {
            ...entry.after,
            document: acknowledgedHistoryTarget(
              entry.before.document,
              entry.after.document,
              after.document,
            ),
          };
          this.rebaseFollowing(entry);
        }
        delete entry.bytes;
        this.scheduleBudget();
        this.changed();
        return;
      }
      const entry = this.entries.find((entry) => entry.mutationId === id);
      if (entry) {
        const normalized = acknowledgedDerivedHistory(
          entry.before.document,
          entry.after.document,
          after.document,
          entry.operations ?? [],
          authoritativeBefore?.document,
        );
        entry.before = { ...entry.before, document: normalized.before };
        entry.after = { ...entry.after, document: normalized.after };
        delete entry.bytes;
        this.rebaseFollowing(entry);
        this.scheduleBudget();
        this.changed();
        return;
      }
      const pending = this.takePending(id);
      if (pending) this.local(id, pending.before, after, [], pending.label);
      return;
    }
    const pending = this.takePending(id);
    if (!pending) return;
    if (pending.before.checksum === beforeChecksum && isSuccessor(pending.before, after)) {
      this.acknowledged.set(after.checksum, {
        before: pending.before,
        after,
        label: pending.label,
      });
      this.rememberAcknowledgement(after, beforeChecksum);
    }
    this.settle();
    this.changed();
  }

  reject(id: string): void {
    if (this.optimistic) {
      const replay = this.localReplays.get(id);
      if (replay) {
        this.localReplays.delete(id);
        const index = this.entries.indexOf(replay.entry);
        const expected = index + (replay.direction === "undo" ? 0 : 1);
        if (index >= 0 && replay.entry.activeMutation === id && this.cursor === expected)
          this.cursor += replay.direction === "undo" ? 1 : -1;
        this.changed();
        return;
      }
      const index = this.entries.findIndex((entry) => entry.mutationId === id);
      if (index >= 0) {
        const [removed] = this.entries.splice(index, 1);
        if (index < this.cursor) this.cursor--;
        this.rebaseFrom(index, removed.before);
        this.scheduleBudget();
        this.changed();
        return;
      }
      this.takePending(id);
      this.changed();
      return;
    }
    if (!this.takePending(id)) return;
    this.settle();
    this.changed();
  }

  async replay(
    direction: "undo" | "redo",
    current: ModelSnapshot,
    profile: Profile,
    submit: (operations: Operation[], base: ModelSnapshot) => Promise<ModelSnapshot | undefined>,
    cancel?: (id: string) => ModelSnapshot | undefined,
  ): Promise<void> {
    if (!(direction === "undo" ? this.canUndo : this.canRedo)) return;
    if (this.optimistic) return this.replayLocal(direction, current, profile, submit, cancel);
    if (
      this.boundary?.document.id !== current.document.id ||
      this.boundary.checksum !== current.checksum
    ) {
      if (
        this.boundary?.document.id === current.document.id &&
        isOlderSnapshot(this.boundary, current)
      ) {
        this.observe(current);
      }
      throw new Error("The model changed. Refresh the diagram before trying again.");
    }
    const undo = direction === "undo";
    const entry = this.entries[undo ? this.cursor - 1 : this.cursor];
    const target = undo ? entry.before : entry.after;
    const advance = undo ? -1 : 1;
    const operations = restoreOperations(current.document, target.document, profile);
    if (!operations.length) {
      this.cursor += advance;
      this.changed();
      return;
    }
    const token = Symbol();
    this.replayToken = token;
    this.changed();
    try {
      const next = await submit(operations, current);
      if (next && this.replayToken === token && isSuccessor(current, next)) {
        this.cursor += advance;
        this.boundary = next;
        this.rememberAcknowledgement(next, current.checksum);
      }
    } finally {
      if (this.replayToken === token) {
        this.replayToken = undefined;
        this.settle();
        this.changed();
      }
    }
  }

  reset(snapshot?: ModelSnapshot): void {
    for (const pending of this.pending.values()) clearTimeout(pending.timer);
    this.pending.clear();
    this.acknowledged.clear();
    this.entries = [];
    this.cursor = 0;
    this.boundary = snapshot;
    this.observed = snapshot;
    this.replayToken = undefined;
    this.work.cancel("budget");
    this.measurements = new WeakMap();
    this.optimistic = false;
    this.activeReplay = undefined;
    this.localReplays.clear();
  }

  private rebaseFollowing(entry: Entry): void {
    const index = this.entries.indexOf(entry);
    if (index >= 0) this.rebaseFrom(index + 1, entry.after);
  }
  private rebaseFrom(index: number, before: ModelSnapshot): void {
    for (const entry of this.entries.slice(index)) {
      const document = historyTransitionTarget(
        before.document,
        entry.before.document,
        entry.after.document,
        false,
      );
      entry.before = before;
      entry.after = { ...entry.after, document };
      delete entry.bytes;
      before = entry.after;
    }
  }
  private async replayLocal(
    direction: "undo" | "redo",
    current: ModelSnapshot,
    profile: Profile,
    submit: (operations: Operation[], base: ModelSnapshot) => Promise<ModelSnapshot | undefined>,
    cancel?: (id: string) => ModelSnapshot | undefined,
  ): Promise<void> {
    if (this.boundary?.document.id !== current.document.id)
      throw new Error("Undo history belongs to a different model.");
    const undo = direction === "undo",
      entry = this.entries[undo ? this.cursor - 1 : this.cursor],
      advance = undo ? -1 : 1;
    const cancelled = entry.activeMutation ? cancel?.(entry.activeMutation) : undefined;
    if (cancelled) {
      this.localReplays.delete(entry.activeMutation!);
      entry.activeMutation = undefined;
      this.cursor += advance;
      this.boundary = cancelled;
      this.observed = cancelled;
      this.scheduleBudget();
      this.changed();
      return;
    }
    const from = undo ? entry.after : entry.before,
      to = undo ? entry.before : entry.after;
    const target = historyTransitionTarget(current.document, from.document, to.document);
    const operations = restoreOperations(current.document, target, profile);
    if (!operations.length) {
      this.cursor += advance;
      this.changed();
      return;
    }
    const token = Symbol();
    this.replayToken = token;
    this.activeReplay = { entry, direction };
    this.changed();
    try {
      const next = await submit(operations, current);
      if (next && this.replayToken === token && next.document.id === current.document.id) {
        this.cursor += advance;
        this.boundary = next;
        this.observed = next;
      }
    } finally {
      if (this.replayToken === token) {
        this.replayToken = undefined;
        this.activeReplay = undefined;
        this.scheduleBudget();
        this.changed();
      }
    }
  }

  private takePending(id: string): Pending | undefined {
    const pending = this.pending.get(id);
    if (pending) {
      clearTimeout(pending.timer);
      this.pending.delete(id);
    }
    return pending;
  }

  private rememberAcknowledgement(snapshot: ModelSnapshot, beforeChecksum?: string): void {
    // The caller associates unsequenced source receipts with their live request.
    // A matched own transition is undoable before derived SQL has a generation.
    if (
      !this.observed ||
      (snapshot.projectionGeneration === undefined &&
        snapshot.persistence?.index === "pending" &&
        this.observed.checksum === beforeChecksum) ||
      compareSnapshotVersions(snapshotVersion(snapshot), snapshotVersion(this.observed)) > 0
    )
      this.observed = snapshot;
  }

  private settle(): void {
    if (this.optimistic) return;
    if (this.pending.size || this.replayToken || !this.observed) return;
    // Work backward from the latest known state. An external gap breaks the
    // chain, but any acknowledged own writes after that gap remain undoable.
    const chain: Transition[] = [];
    let first = this.observed;
    let transition = this.acknowledged.get(first.checksum);
    while (transition) {
      chain.push(transition);
      first = transition.before;
      transition = this.acknowledged.get(first.checksum);
    }
    this.acknowledged.clear();
    if (first.checksum !== this.boundary?.checksum) {
      const hadEntries = this.entries.length > 0;
      this.entries = [];
      this.cursor = 0;
      if (hadEntries)
        this.notify("Undo history cleared because another editor or MCP changed the model.");
    }
    for (const edit of chain.reverse()) this.append(edit);
    this.boundary = this.observed;
    this.scheduleBudget();
  }

  private append(edit: Transition): void {
    this.entries.splice(this.cursor);
    this.entries.push({ ...edit });
    // Acknowledging a durable write must not serialize two complete documents.
    // Count is bounded immediately; the serialized-byte budget is reconciled
    // during idle time, so it may temporarily be exceeded while input is active.
    while (this.entries.length > maximumEntries) this.entries.shift();
    this.cursor = this.entries.length;
  }

  private scheduleBudget(): void {
    this.work.schedule("budget", async (task) => {
      if (this.pending.size || this.replayToken) return;
      const entries = [...this.entries],
        cursor = this.cursor;
      const size = async (entry: Entry): Promise<number> => {
        if (entry.bytes === undefined) {
          let bytes = 0;
          for (const snapshot of [entry.before, entry.after]) {
            let count = this.measurements.get(snapshot.document);
            if (!count) {
              count = new JsonByteCount(snapshot.document, maximumBytes);
              this.measurements.set(snapshot.document, count);
            }
            // The counter retains its cursor across input interruptions. New
            // snapshots get independent counters; stale work never publishes.
            while (!count.done) {
              count.step();
              await task.checkpoint();
            }
            bytes += count.size;
          }
          if (task.isCurrent()) entry.bytes = bytes;
          return bytes;
        }
        return entry.bytes;
      };
      let total = 0,
        lower = cursor,
        upper = cursor;
      // Keep a contiguous chain around the current boundary. The user may have
      // undone edits before this idle task runs: retaining an arbitrary newest
      // suffix could otherwise make Redo jump across a discarded transition.
      for (let index = cursor - 1; index >= 0; index--) {
        const bytes = await size(entries[index]);
        if (total + bytes > maximumBytes) break;
        total += bytes;
        lower = index;
        await task.checkpoint();
      }
      for (let index = cursor; index < entries.length; index++) {
        const bytes = await size(entries[index]);
        if (total + bytes > maximumBytes) break;
        total += bytes;
        upper = index + 1;
        await task.checkpoint();
      }
      if (
        !task.isCurrent() ||
        this.pending.size ||
        this.replayToken ||
        this.cursor !== cursor ||
        entries.length !== this.entries.length ||
        entries.some((entry, index) => entry !== this.entries[index])
      )
        return;
      if (!lower && upper === entries.length) return;
      this.entries = entries.slice(lower, upper);
      this.cursor = cursor - lower;
      this.changed();
      if (!this.entries.length)
        this.notify(
          "This edit is too large for the browser’s undo history. It was saved successfully.",
        );
    });
  }
}
