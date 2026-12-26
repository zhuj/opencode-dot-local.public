import type { ModelSnapshot, Profile } from "../contracts.js";
import type { OptimisticEdit } from "./optimistic-edits.js";
export interface LiveLayoutPlacement {
    occurrenceId: string;
    x: number;
    y: number;
}
export interface LiveLayoutConfirmationState {
    confirmed: ModelSnapshot;
    working: ModelSnapshot;
    profile: Profile;
    pending: readonly OptimisticEdit[];
}
export interface LiveLayoutConfirmationOptions {
    modelId: string;
    viewId: string;
    positions: readonly LiveLayoutPlacement[];
    /** Optional automatic routes whose exact working geometry must also reach storage. */
    edgeIds?: readonly string[];
    signal: AbortSignal;
    idle(): Promise<void>;
    current(): boolean;
    read(): LiveLayoutConfirmationState | undefined;
}
/** A rendered optimistic preview is not evidence that its geometry was saved. */
export declare function confirmLiveLayout(options: LiveLayoutConfirmationOptions): Promise<boolean>;
