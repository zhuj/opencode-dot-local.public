import type { OptimisticMark, OptimisticWorkingState } from "./optimistic-edits.js";
/** The document comes through update(); this metadata never replaces a newer local draft. */
export type PendingCanvasEdits = Pick<OptimisticWorkingState, "generation" | "marks" | "pending">;
export declare function syncMessage(mark: OptimisticMark): string;
/** A pending mark is informational: it must never disable an object or its next edit. */
export declare function applySyncMark(element: Element, mark: OptimisticMark | undefined): void;
