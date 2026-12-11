import type { OptimisticMark, OptimisticWorkingState } from "./optimistic-edits.js";

/** The document comes through update(); this metadata never replaces a newer local draft. */
export type PendingCanvasEdits = Pick<OptimisticWorkingState, "generation" | "marks" | "pending">;

export function syncMessage(mark: OptimisticMark): string {
  switch (mark.status) {
    case "queued":
    case "sending":
      return "Waiting for sync";
    case "uncertain":
      return "Sync status unknown";
    case "blocked":
      return "Waiting for dependent change";
    case "conflict":
      return "Sync conflict — review required";
    case "failed":
      return "Sync failed — review required";
  }
}

/** A pending mark is informational: it must never disable an object or its next edit. */
export function applySyncMark(element: Element, mark: OptimisticMark | undefined): void {
  const status = mark?.status;
  if (status) {
    if (element.getAttribute("data-sync-state") !== status)
      element.setAttribute("data-sync-state", status);
  } else element.removeAttribute("data-sync-state");
  element.classList.toggle("is-sync-pending", !!mark);
  element.classList.toggle("is-sync-issue", !!mark && status !== "queued" && status !== "sending");
}
