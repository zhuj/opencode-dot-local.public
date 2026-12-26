import type { ModelDocument, Profile } from "../contracts.js";
import type { FiniteLayoutOptions } from "../finite-layout.js";
import type { LayoutPlan } from "../layout.js";
import { type LayoutProgress, type LayoutProgressReporter } from "../layout-progress.js";
import type { SchematicLayoutOptions } from "../schematic-layout.js";
export interface LayoutRequest {
    id: number;
    document: ModelDocument;
    profile: Profile;
    viewId: string;
    options: FiniteLayoutOptions;
    deadlineAt?: number;
    /** Session-only route refinement after a live hierarchical position save. */
    liveHierarchyRoutes?: true;
}
export type LayoutResponse = {
    id: number;
    plan: LayoutPlan;
} | {
    id: number;
    error: string;
} | {
    id: number;
    progress: LayoutProgress;
} | {
    id: number;
    checkpoint: LayoutPlan;
};
export interface LayoutWorkerPort {
    postMessage(message: LayoutRequest): void;
    terminate(): void;
    onmessage: ((event: MessageEvent<LayoutResponse>) => void) | null;
    onerror: ((event: ErrorEvent) => void) | null;
    onmessageerror?: ((event: MessageEvent<unknown>) => void) | null;
}
export interface LayoutRunOptions {
    onProgress?: LayoutProgressReporter;
    signal?: AbortSignal;
    liveHierarchyRoutes?: true;
}
export interface LayoutRunner {
    plan(document: ModelDocument, profile: Profile, viewId: string, options: FiniteLayoutOptions, run?: LayoutRunOptions): Promise<LayoutPlan>;
    cancel(): void;
    dispose(): void;
}
export interface LayoutRunnerOptions {
    workerFactory?(): LayoutWorkerPort;
    workerUrl?: string | URL;
    timeoutMs?: number;
}
export type SchematicLayoutRequest = LayoutRequest;
export type SchematicLayoutResponse = LayoutResponse;
export type SchematicWorkerPort = LayoutWorkerPort;
export interface SchematicLayoutRunner extends Omit<LayoutRunner, "plan"> {
    plan(document: ModelDocument, profile: Profile, viewId: string, options: SchematicLayoutOptions, run?: LayoutRunOptions): Promise<LayoutPlan>;
}
/** Every finite layout runs in a disposable worker. Results are plans, never saves. */
export declare function createLayoutRunner(options?: LayoutRunnerOptions): LayoutRunner;
export declare function createSchematicLayoutRunner(options?: LayoutRunnerOptions): SchematicLayoutRunner;
