import type { OptimisticStatus } from "./optimistic-edits.js";
import type { PendingCanvasEdits } from "./special-canvas-sync.js";

/** Optional extension to the existing versioned exports; absent for synchronized content. */
export interface WorkingExportSync {
  status: "pending" | "needs-attention";
  content: "working-snapshot";
  /** Counts cover the model's queue, including edits outside the selected export scope. */
  scope: "model";
  pendingChangeCount: number;
  failedChangeCount: number;
  states: Partial<Record<OptimisticStatus, number>>;
  /** model.revision/model.checksum describe this confirmed base, not the local working content. */
  modelVersion: "last-confirmed";
  checksumScope: "last-confirmed-model";
  confirmed: { revision: number; checksum: string };
}

export function withExportSync<T extends { model: { revision: number; checksum: string } }>(
  exported: T,
  pending?: PendingCanvasEdits,
): T & { sync?: WorkingExportSync } {
  if (!pending) return exported;
  const mutations = new Map<string, OptimisticStatus>();
  for (const edit of pending.pending) mutations.set(edit.id, edit.status);
  if (!mutations.size) return exported;
  const states: WorkingExportSync["states"] = {};
  for (const status of mutations.values()) states[status] = (states[status] ?? 0) + 1;
  const failed = states.failed ?? 0;
  return {
    ...exported,
    sync: {
      status: [...mutations.values()].some((status) => status !== "queued" && status !== "sending")
        ? "needs-attention"
        : "pending",
      content: "working-snapshot",
      scope: "model",
      pendingChangeCount: mutations.size - failed,
      failedChangeCount: failed,
      states,
      modelVersion: "last-confirmed",
      checksumScope: "last-confirmed-model",
      confirmed: { revision: exported.model.revision, checksum: exported.model.checksum },
    },
  };
}
