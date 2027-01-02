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
    plan(input: LayoutTaskInput, options: FiniteLayoutOptions, controls: {
        signal: AbortSignal;
        onProgress(progress: LayoutProgress): void;
    }): Promise<LayoutPlan>;
    /** Recheck isCurrent after flushing edits and immediately before sending a guarded write. */
    submit(operations: Operation[], input: LayoutTaskInput, isCurrent: () => boolean): Promise<ModelSnapshot | undefined>;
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
export declare function startLayoutTask(options: FiniteLayoutOptions, ctx: LayoutTaskContext): LayoutTask;
