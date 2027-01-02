export declare function portablePath(value: string): boolean;
export declare const within: (root: string, target: string) => boolean;
/** Reject symlinks at every component, including dangling links and missing-leaf ancestors. */
export declare function confinedPath(root: string, relative: string, allowMissing?: boolean, allowedSymlinkRoots?: readonly string[]): Promise<string>;
export declare const missing: (cause: unknown) => boolean;
export declare class InspectionBudgetExceeded extends Error {
    constructor();
}
export interface InspectionBudget {
    readonly maxFileBytes: number;
    readonly maxTotalBytes: number;
    readonly signal?: AbortSignal;
    totalBytes: number;
}
export interface InspectionReadHandle {
    stat(): Promise<{
        isFile(): boolean;
        size: number;
    }>;
    read(buffer: Uint8Array, offset: number, length: number, position: number): Promise<{
        readonly bytesRead: number;
    }>;
}
export declare function readInspectionHandle(handle: InspectionReadHandle, budget: InspectionBudget): Promise<string>;
export declare function readInspectionFile(file: string, budget: InspectionBudget): Promise<string>;
export declare function readOptional(file: string): Promise<string | null>;
export declare function readSource(root: string, relative: string, signal?: AbortSignal): Promise<string>;
