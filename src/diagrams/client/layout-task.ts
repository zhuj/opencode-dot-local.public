import type { ModelSnapshot, Operation, Profile } from "../contracts.js";
import type { FiniteLayoutOptions } from "../finite-layout.js";
import type { LayoutPlan } from "../layout.js";
import type { LayoutProgress } from "../layout-progress.js";

export interface LayoutTaskInput {
  snapshot: ModelSnapshot;
  profile: Profile;
  viewId: string;
}

export interface LayoutTaskProgress {
  stage: LayoutProgress["stage"] | "saving";
  completed?: number;
  total?: number;
  cancellable: boolean;
}

export interface LayoutTaskContext {
  /** Apply only the reviewed document, even if preparation refreshes the current snapshot. */
  expectedPreview?: ModelSnapshot;
  prepare(signal: AbortSignal): Promise<LayoutTaskInput | undefined>;
  isCurrent(input: LayoutTaskInput): boolean;
  plan(
    input: LayoutTaskInput,
    options: FiniteLayoutOptions,
    controls: {
      signal: AbortSignal;
      onProgress(progress: LayoutProgress): void;
    },
  ): Promise<LayoutPlan>;
  /** Recheck isCurrent after flushing edits and immediately before sending a guarded write. */
  submit(
    operations: Operation[],
    input: LayoutTaskInput,
    isCurrent: () => boolean,
  ): Promise<ModelSnapshot | undefined>;
  progress(progress: LayoutTaskProgress): void;
  complete(plan: LayoutPlan, snapshot: ModelSnapshot): void;
  stale(): void;
  report(error: unknown): void;
  finish(): void;
}

export interface LayoutTask {
  readonly done: Promise<ModelSnapshot | undefined>;
  readonly phase: "preparing" | "planning" | "saving" | "finished";
  /** A write already sent to the server cannot be cancelled or reported as rolled back. */
  cancel(): boolean;
}

/** Each Apply owns its options and worker lifetime; a reviewed preview can pin its input revision. */
export function startLayoutTask(options: FiniteLayoutOptions, ctx: LayoutTaskContext): LayoutTask {
  const configuration = structuredClone(options);
  const expected = ctx.expectedPreview
    ? {
        document: ctx.expectedPreview.document,
        revision: ctx.expectedPreview.document.revision,
        checksum: ctx.expectedPreview.checksum,
      }
    : undefined;
  const abort = new AbortController();
  let phase: LayoutTask["phase"] = "preparing";
  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    phase = "finished";
    ctx.finish();
  };
  const done = Promise.resolve().then(async () => {
    try {
      if (abort.signal.aborted) return;
      ctx.progress({ stage: "preparing", cancellable: true });
      const input = await ctx.prepare(abort.signal);
      if (abort.signal.aborted || !input) return;
      const current = () =>
        !abort.signal.aborted &&
        (!expected ||
          (input.snapshot.document === expected.document &&
            input.snapshot.document.revision === expected.revision &&
            input.snapshot.checksum === expected.checksum)) &&
        ctx.isCurrent(input);
      if (!current()) {
        ctx.stale();
        return;
      }
      phase = "planning";
      const plan = await ctx.plan(input, configuration, {
        signal: abort.signal,
        onProgress: (progress) => {
          if (!finished && phase === "planning" && current())
            ctx.progress({ ...progress, cancellable: true });
        },
      });
      if (abort.signal.aborted) return;
      if (!current()) {
        ctx.stale();
        return;
      }
      if (!plan.operations.length) {
        ctx.complete(plan, input.snapshot);
        return input.snapshot;
      }
      phase = "saving";
      ctx.progress({ stage: "saving", cancellable: false });
      const saved = await ctx.submit(plan.operations, input, current);
      if (saved) ctx.complete(plan, saved);
      else if (!current()) ctx.stale();
      return saved;
    } catch (error) {
      if (!abort.signal.aborted && !(error instanceof Error && error.name === "AbortError"))
        ctx.report(error);
      return undefined;
    } finally {
      finish();
    }
  });
  return {
    done,
    get phase() {
      return phase;
    },
    cancel() {
      if (phase === "saving" || finished) return false;
      abort.abort();
      finish();
      return true;
    },
  };
}
