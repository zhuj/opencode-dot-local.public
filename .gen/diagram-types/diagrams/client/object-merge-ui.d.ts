import type { ModelSnapshot, Profile } from "../contracts.js";
import type { ObjectMergeApplyResult } from "../object-merge/service.js";
import "./object-merge-ui.css";
import type { ObjectConversionMode } from "../object-conversion/contracts.js";
export interface ObjectMergeUIOptions {
    snapshot: ModelSnapshot;
    profile: Profile;
    viewId: string;
    selectedEntityIds?: string[];
    currentSnapshot(): ModelSnapshot | undefined;
    request<T>(path: string, method?: "GET" | "POST" | "PUT" | "DELETE", body?: unknown, signal?: AbortSignal): Promise<T>;
    onApplied(result: ObjectMergeApplyResult): Promise<void>;
    onConvert?(entityIds: string[], mode: ObjectConversionMode): Promise<void>;
    onClosed?(): void;
}
export interface ObjectMergeDialog {
    close(): void;
    observe(snapshot: ModelSnapshot): void;
}
export declare function openObjectMerge(options: ObjectMergeUIOptions): ObjectMergeDialog;
