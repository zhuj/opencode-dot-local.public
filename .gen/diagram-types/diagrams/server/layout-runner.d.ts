import { type Diagnostic, type ModelDocument, type Profile } from "../contracts.js";
import type { FiniteLayoutOptions } from "../finite-layout.js";
import type { LayoutPlan } from "../layout.js";
import type { SchematicLayoutOptions, SchematicLayoutPlan } from "../schematic-layout.js";
import type { TypedLayoutOptions } from "../typed-layout/contracts.js";
type ServerLayoutOptions = FiniteLayoutOptions;
export declare const SERVER_LAYOUT_TIMEOUT_MS = 30000;
export declare const MAX_CONCURRENT_SERVER_LAYOUTS = 2;
export interface ServerLayoutRequest {
    id: number;
    document: ModelDocument;
    profile: Profile;
    viewId: string;
    options: ServerLayoutOptions;
    deadlineAt?: number;
}
export interface ServerLayoutError {
    code: string;
    message: string;
    status: number;
    details: Diagnostic[];
}
export type ServerLayoutResponse = {
    id: number;
    plan: LayoutPlan;
} | {
    id: number;
    error: ServerLayoutError;
} | {
    id: number;
    checkpoint: SchematicLayoutPlan;
} | {
    id: number;
    checkpoint: LayoutPlan;
};
export interface ServerLayoutRunner {
    plan(document: ModelDocument, profile: Profile, viewId: string, options: SchematicLayoutOptions | TypedLayoutOptions): Promise<SchematicLayoutPlan>;
    plan(document: ModelDocument, profile: Profile, viewId: string, options: ServerLayoutOptions): Promise<LayoutPlan>;
    dispose(): void;
}
/** Source execution, direct emitted modules, and Bun's shared dist/chunks modules. */
export declare function resolveLayoutWorkerUrl(base?: string | URL): URL;
/** A bounded set of independent, read-only jobs. There is deliberately no queue. */
export declare function createServerLayoutRunner(configuration?: {
    workerUrl?: string | URL;
    workerFactory?(): Worker;
    timeoutMs?: number;
}): ServerLayoutRunner;
/** HTTP and MCP share this process-wide admission limit. */
export declare function planServerLayout(document: ModelDocument, profile: Profile, viewId: string, options: SchematicLayoutOptions | TypedLayoutOptions): Promise<SchematicLayoutPlan>;
export declare function planServerLayout(document: ModelDocument, profile: Profile, viewId: string, options: ServerLayoutOptions): Promise<LayoutPlan>;
export {};
