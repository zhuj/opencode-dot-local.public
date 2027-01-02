import type { ModelSnapshot, Operation, Profile } from "../contracts.js";
import "./view-evolution-ui.css";
export interface ViewEvolutionUIOptions {
    snapshot: ModelSnapshot;
    profile: Profile;
    viewId: string;
    batch?: boolean;
    initialTab?: "sources";
    currentSnapshot(): ModelSnapshot | undefined;
    currentProfile(): Profile | undefined;
    request<T>(path: string, method?: string, body?: unknown, signal?: AbortSignal): Promise<T>;
    submit(operations: Operation[], before: ModelSnapshot): Promise<ModelSnapshot | undefined>;
    onApplied(before: ModelSnapshot, after: ModelSnapshot, label: string): Promise<void>;
    onClosed?(): void;
}
export interface ViewEvolutionDialog {
    close(): void;
    observe(snapshot: ModelSnapshot): void;
}
/** Checking is read-only. Only an explicit Apply consumes the server's guarded plan. */
export declare function openViewEvolution(options: ViewEvolutionUIOptions): ViewEvolutionDialog;
