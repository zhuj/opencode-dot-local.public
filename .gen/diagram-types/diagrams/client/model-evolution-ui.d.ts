import { type ModelSnapshot, type Profile } from "../contracts.js";
import type { EvolutionDiff } from "../model-evolution/contracts.js";
import "./model-evolution-ui.css";
export interface ModelEvolutionUIOptions {
    snapshot: ModelSnapshot;
    profile: Profile;
    viewId: string;
    currentSnapshot(): ModelSnapshot | undefined;
    request<T>(path: string, method?: "GET" | "POST" | "PUT" | "DELETE", body?: unknown, signal?: AbortSignal): Promise<T>;
    onApplied(before: ModelSnapshot, after: ModelSnapshot, label: string): Promise<void>;
    onObserved?(after: ModelSnapshot): Promise<void>;
}
/** Layered comparison stays explicit: changing a label is different from changing an occurrence or its position. */
export declare function evolutionDiffElement(diff: EvolutionDiff): HTMLElement;
export declare function openModelEvolution(options: ModelEvolutionUIOptions): {
    close(): void;
};
