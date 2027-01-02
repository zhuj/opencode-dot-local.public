import type { ForceLayoutGraph, ForceLayoutOptions, ForceLayoutStats, ForcePositionUpdate } from "../force-layout.js";
export type ForceLayoutRunState = "running" | "paused" | "settled" | "stopped" | "error";
export interface ForceLayoutFrame extends ForceLayoutStats {
    epoch: number;
    version: number;
    ids: readonly string[];
    /** Top-left x/y pairs in ids order; owned by this frame after worker transfer. */
    positions: Float32Array;
}
export type ForceLayoutWorkerRequest = {
    type: "start";
    epoch: number;
    version: number;
    graph: ForceLayoutGraph;
    options?: Partial<ForceLayoutOptions>;
    paused?: boolean;
} | {
    type: "configure";
    epoch: number;
    version: number;
    options: Partial<ForceLayoutOptions>;
} | {
    type: "positions";
    epoch: number;
    version: number;
    updates: readonly ForcePositionUpdate[];
} | {
    type: "reheat";
    epoch: number;
    version: number;
    alpha?: number;
} | {
    type: "pause" | "resume" | "stop";
    epoch: number;
    version: number;
};
export type ForceLayoutWorkerResponse = {
    type: "frame";
    epoch: number;
    version: number;
    positions: ArrayBuffer;
    stats: ForceLayoutStats;
} | {
    type: "state";
    epoch: number;
    version: number;
    state: ForceLayoutRunState;
} | {
    type: "error";
    epoch: number;
    version: number;
    message: string;
};
export interface ForceLayoutWorkerPort {
    postMessage(message: ForceLayoutWorkerRequest): void;
    terminate(): void;
    onmessage: ((event: MessageEvent<ForceLayoutWorkerResponse>) => void) | null;
    onerror: ((event: ErrorEvent) => void) | null;
}
export interface ForceLayoutRunnerOptions {
    onFrame(frame: ForceLayoutFrame): void;
    onState?(state: ForceLayoutRunState, epoch: number): void;
    onError?(error: Error): void;
    workerUrl?: string | URL;
    /** Dependency injection for deterministic lifecycle tests; production uses a dedicated Worker. */
    workerFactory?(): ForceLayoutWorkerPort;
}
export interface ForceLayoutRunner {
    start(graph: ForceLayoutGraph, options?: Partial<ForceLayoutOptions>): number;
    configure(options: Partial<ForceLayoutOptions>): void;
    updatePositions(updates: readonly ForcePositionUpdate[]): void;
    pin(id: string, x?: number, y?: number): void;
    unpin(id: string): void;
    reheat(alpha?: number): void;
    pause(): void;
    resume(): void;
    /** Deliver the newest already-received frame before a caller's explicit persistence boundary. */
    flush(): void;
    stop(): void;
    dispose(): void;
    state(): ForceLayoutRunState;
    latest(): ForceLayoutFrame | undefined;
}
/** The runner never writes layout to storage. The host decides when to persist its newest frame. */
export declare function createForceLayoutRunner(options: ForceLayoutRunnerOptions): ForceLayoutRunner;
