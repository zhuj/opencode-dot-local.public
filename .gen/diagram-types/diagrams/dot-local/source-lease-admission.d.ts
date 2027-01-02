import { DomainError } from "../contracts.js";
export declare const SOURCE_LEASE_WAIT_MS = 10000;
/** Internal timing seam: production uses monotonic time and cancellable timers. */
export interface SourceLeaseRetryRuntime {
    now(): number;
    wait(milliseconds: number, signal?: AbortSignal): Promise<void>;
    random(): number;
}
export declare const sourceLeaseRetryRuntime: SourceLeaseRetryRuntime;
/**
 * Same-process requests queue by real storage identity before touching the OS
 * lease. Independent storages stay parallel, and nested acquisition of a held
 * storage fails immediately instead of waiting for its own callback to finish.
 */
export declare function withSourceLeaseAdmission<T>(identity: string, runtime: SourceLeaseRetryRuntime, exhausted: () => Promise<DomainError>, task: (deadline: number) => Promise<T>): Promise<T>;
