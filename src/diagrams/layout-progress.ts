export type LayoutStage =
  | "preparing"
  | "arranging"
  | "routing"
  | "improving"
  | "verifying"
  | "finalizing";

/** Counts describe work completed within this stage, never elapsed time or the whole job. */
export interface LayoutProgress {
  stage: LayoutStage;
  completed?: number;
  total?: number;
}
export type LayoutProgressReporter = (progress: LayoutProgress) => void;

export function readLayoutProgress(value: unknown): LayoutProgress | undefined {
  if (!value || typeof value !== "object") return;
  const { stage, completed, total } = value as Partial<LayoutProgress>;
  if (
    !stage ||
    !["preparing", "arranging", "routing", "improving", "verifying", "finalizing"].includes(stage)
  )
    return;
  if (completed === undefined && total === undefined) return { stage };
  if (
    !Number.isSafeInteger(completed) ||
    !Number.isSafeInteger(total) ||
    total! <= 0 ||
    completed! < 0 ||
    completed! > total!
  )
    return;
  return { stage, completed, total };
}

/** A long synchronous worker phase must not flood the UI with one message per edge. */
export function throttleLayoutProgress(
  report: LayoutProgressReporter,
  options: {
    intervalMs?: number;
    now?(): number;
  } = {},
): LayoutProgressReporter {
  const now = options.now ?? (() => performance.now());
  const interval = options.intervalMs ?? 80;
  let previous: LayoutProgress | undefined,
    reportedAt = -Infinity;
  return (progress) => {
    const current = readLayoutProgress(progress);
    if (!current) return;
    if (
      previous?.stage === current.stage &&
      previous.completed === current.completed &&
      previous.total === current.total
    )
      return;
    const time = now();
    const changed =
      previous?.stage !== current.stage ||
      previous.total !== current.total ||
      (current.completed !== undefined &&
        previous.completed !== undefined &&
        current.completed < previous.completed);
    const complete = current.total !== undefined && current.completed === current.total;
    if (!changed && !complete && time - reportedAt < interval) return;
    previous = current;
    reportedAt = time;
    report(current);
  };
}
