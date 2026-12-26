import type { LayoutTaskProgress } from "./layout-task.js";

const labels: Record<LayoutTaskProgress["stage"], string> = {
  preparing: "Preparing layout…",
  arranging: "Arranging nodes…",
  routing: "Routing connections…",
  improving: "Improving layout · 5-second budget…",
  verifying: "Verifying routes and overlaps…",
  finalizing: "Preparing layout changes…",
  saving: "Saving layout…",
};

/** A bar describes the current measured stage; unknown work remains indeterminate. */
export function layoutProgressState(
  progress: Omit<LayoutTaskProgress, "cancellable"> & { cancellable?: boolean },
) {
  return {
    label: labels[progress.stage],
    progress:
      progress.completed !== undefined && progress.total !== undefined
        ? { completed: progress.completed, total: progress.total }
        : null,
    ...(progress.cancellable === undefined ? {} : { cancellable: progress.cancellable }),
  };
}
