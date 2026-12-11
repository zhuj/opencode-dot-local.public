import { type ScanResult } from "../filesystem.ts";
import type { ObjectListOptions, ObjectListPagination, ObjectListResult } from "../types.ts";
export declare function hasSourceOmission(scan: ScanResult): boolean;
export declare const SOURCE_LIST_PAGINATION: ObjectListPagination;
export declare function listSource(scan: ScanResult, options?: ObjectListOptions): ObjectListResult;
/** Continue a retained observation only after checking current lifecycle visibility. */
export declare class SourceListPager {
    readonly capabilities: ObjectListPagination;
    private readonly snapshots;
    list(type: string, options: ObjectListOptions, scan: (signal?: AbortSignal) => Promise<ScanResult>, signal?: AbortSignal): Promise<ObjectListResult>;
    clear(): void;
    private page;
}
