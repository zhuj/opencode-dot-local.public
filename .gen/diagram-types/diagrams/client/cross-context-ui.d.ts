import type { ModelSnapshot, Operation, Profile } from "../contracts.js";
export interface CrossContextUI {
    snapshot(): ModelSnapshot | undefined;
    profile(): Profile | undefined;
    selected(): string[];
    submit(operations: Operation[], base: ModelSnapshot): Promise<ModelSnapshot | undefined>;
    api<T>(url: string, method?: "GET" | "PUT", body?: unknown): Promise<T>;
    changed(snapshot: ModelSnapshot): Promise<void>;
    report(error: unknown): void;
}
/** Same-source intent authoring and explicit bridges share one identity-aware picker. */
export declare function openCrossContext(context: CrossContextUI): void;
