import type { ObjectFacade } from "../../lib/types.ts";
export interface ReadinessOptions {
    readonly projectRoot?: string;
    readonly now?: Date;
}
export interface ReadinessReason {
    readonly code: string;
    readonly message: string;
    readonly id?: string;
}
export declare function inspectReadyWork(facade: ObjectFacade, id: string, options?: ReadinessOptions, signal?: AbortSignal): Promise<{
    id: string;
    path: string;
    checksum: string;
    state: "blocked" | "indeterminate" | "ready";
    reasons: ReadinessReason[];
    dependencies: {
        id: string;
        state: "ready" | "blocked" | "indeterminate";
        checksum?: string;
        reasons: readonly ReadinessReason[];
    }[];
    observedAt: string;
    clockPolicy: string;
    consistency: string;
    authorizationEstablished: false;
}>;
export declare function queryReadyWork(facade: ObjectFacade, request: {
    limit?: number;
    offset?: number;
    state?: "ready" | "blocked" | "indeterminate";
}, options?: ReadinessOptions, signal?: AbortSignal): Promise<{
    items: {
        id: string;
        path: string;
        checksum: string;
        state: "blocked" | "indeterminate" | "ready";
        reasons: ReadinessReason[];
        dependencies: {
            id: string;
            state: "ready" | "blocked" | "indeterminate";
            checksum?: string;
            reasons: readonly ReadinessReason[];
        }[];
        observedAt: string;
        clockPolicy: string;
        consistency: string;
        authorizationEstablished: false;
    }[];
    diagnostics: ReadinessReason[];
    source: {
        limit: number;
        offset: number;
        complete: boolean;
        total: number | null;
        continuation: {
            offset: number;
        } | null;
        issues: readonly import("../../lib/types.ts").SyncIssue[];
    };
    exhaustive: boolean;
}>;
