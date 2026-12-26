export type LayoutStage = "preparing" | "arranging" | "routing" | "improving" | "verifying" | "finalizing";
/** Counts describe work completed within this stage, never elapsed time or the whole job. */
export interface LayoutProgress {
    stage: LayoutStage;
    completed?: number;
    total?: number;
}
export type LayoutProgressReporter = (progress: LayoutProgress) => void;
export declare function readLayoutProgress(value: unknown): LayoutProgress | undefined;
/** A long synchronous worker phase must not flood the UI with one message per edge. */
export declare function throttleLayoutProgress(report: LayoutProgressReporter, options?: {
    intervalMs?: number;
    now?(): number;
}): LayoutProgressReporter;
