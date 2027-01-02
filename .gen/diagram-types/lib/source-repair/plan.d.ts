import type { SourceDraftPlan, SourceRepairOptions, SourceRepairPlan, SourceSalvagePlan } from "./types.ts";
export declare const DEFAULT_REPAIR_MAX_BYTES = 5000000;
export declare const backupPathFor: (actionId: string) => string;
export type SourceRepairSettings = Required<Omit<SourceRepairOptions, "allowedSymlinkRoots" | "lockPath">> & Pick<SourceRepairOptions, "allowedSymlinkRoots" | "lockPath">;
export declare function snapshotOptions(options: SourceRepairOptions): SourceRepairSettings;
export interface RepairActionIdentity {
    readonly operation: string;
    readonly sourcePath: string;
    readonly beforeChecksum: string | null;
    readonly afterChecksum: string;
    readonly afterSize: number;
    readonly payload: string;
    readonly destinationPath?: string;
}
export declare function repairActionId(identity: RepairActionIdentity): string;
export declare function makePlan(operation: "draft", sourcePath: string, before: null, after: Uint8Array): SourceDraftPlan;
export declare function makePlan(operation: "salvage", sourcePath: string, before: Uint8Array, after: Uint8Array, extra: {
    readonly destinationPath: string;
}): SourceSalvagePlan;
export declare function makePlan(operation: "replace" | "patch", sourcePath: string, before: Uint8Array, after: Uint8Array): SourceRepairPlan;
export declare function planChanged(files: {
    readBytes(path: string, signal?: AbortSignal): Promise<Uint8Array>;
}, maxBytes: number, operation: "replace" | "patch", input: {
    readonly sourcePath: string;
    readonly payload?: Uint8Array;
    readonly edits?: readonly {
        readonly offset: number;
        readonly deleteBytes: number;
        readonly insert: Uint8Array;
    }[];
    readonly expectedChecksum?: string;
}, signal?: AbortSignal): Promise<SourceRepairPlan>;
