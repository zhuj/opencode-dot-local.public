import type { LayoutTaskProgress } from "./layout-task.js";
/** A bar describes the current measured stage; unknown work remains indeterminate. */
export declare function layoutProgressState(progress: Omit<LayoutTaskProgress, "cancellable"> & {
    cancellable?: boolean;
}): {
    label: string;
    progress: {
        completed: number;
        total: number;
    } | null;
    cancellable?: boolean | undefined;
};
