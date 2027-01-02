import type { ModelSnapshot } from "../contracts.js";
import type { OptimisticWorkingState } from "./optimistic-edits.js";
interface SyncStatusContext {
    state(): OptimisticWorkingState | undefined;
    confirmed(): ModelSnapshot | undefined;
    cancel(id: string): void;
    dismiss(id: string): void;
    applyToLatest(id: string): void;
    refresh(): Promise<void>;
    report(error: unknown): void;
}
/** A nonmodal status panel: inspecting a failed save must not block editing. */
export declare function createSyncStatus(trigger: HTMLElement, context: SyncStatusContext): {
    render: () => void;
};
export {};
