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
    confirmed: {
        revision: number;
        checksum: string;
    };
}
export declare function withExportSync<T extends {
    model: {
        revision: number;
        checksum: string;
    };
}>(exported: T, pending?: PendingCanvasEdits): T & {
    sync?: WorkingExportSync;
};
