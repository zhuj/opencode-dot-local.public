import type { ConfinedFilesystem } from "../vault/confined-filesystem.ts";
import type { AnySourceRepairPlan, SourceRepairResult } from "./types.ts";
export declare class SourceRepairError extends Error {
    readonly code: string;
    constructor(code: string, message: string);
}
export interface PreparedRepairCall {
    readonly plan: AnySourceRepairPlan;
    readonly approval: {
        readonly approved: true;
        readonly signal?: AbortSignal;
    };
}
export declare function prepareRepairCall(value: unknown, approval: {
    readonly approved: boolean;
    readonly signal?: AbortSignal;
}, maxBytes: number, ensureOpen: () => void): {
    readonly prepared: PreparedRepairCall;
} | {
    readonly failure: SourceRepairError;
};
/** Report stable, sanitized outcomes without revealing resolved storage paths. */
export declare function describeRepairError(error: unknown): {
    code: string;
    message: string;
    mayHavePublished?: boolean | undefined;
};
export declare function validatePlan(value: unknown, maxBytes: number): AnySourceRepairPlan;
export declare function safePath(relative: string): void;
export declare function safeBackupPath(relative: string): void;
export declare function result(state: SourceRepairResult["state"], sourcePath: string): SourceRepairResult;
export declare function conflict(): never;
export declare function bytesFromPlan(plan: AnySourceRepairPlan, maxBytes: number): Uint8Array;
export declare function ensureBackup(files: Pick<ConfinedFilesystem, "readBytes" | "writeBytes">, relative: string, bytes: Uint8Array, signal: AbortSignal): Promise<void>;
