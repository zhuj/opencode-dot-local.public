import type { ModelSnapshot, Profile } from "../contracts.js";
import type { ObjectConversionMode } from "../object-conversion/contracts.js";
import type { ObjectConversionPlan, ObjectMergeApplyResult } from "../object-merge/service.js";
import "./object-merge-ui.css";
import "./object-conversion-ui.css";
export interface ObjectConversionUIOptions {
    snapshot: ModelSnapshot;
    profile: Profile;
    viewId: string;
    selectedEntityIds: string[];
    mode?: ObjectConversionMode;
    currentSnapshot(): ModelSnapshot | undefined;
    request<T>(path: string, method?: "GET" | "POST" | "PUT" | "DELETE", body?: unknown, signal?: AbortSignal): Promise<T>;
    onApplied(result: ObjectMergeApplyResult, plan: ObjectConversionPlan): Promise<void>;
    onMerge?(entityIds: string[]): Promise<void>;
    onClosed?(): void;
}
export interface ObjectConversionDialog {
    close(): void;
    observe(snapshot: ModelSnapshot): void;
}
/** A conversion is saved only from the exact server plan the user reviewed. */
export declare function openObjectConversion(options: ObjectConversionUIOptions): ObjectConversionDialog;
