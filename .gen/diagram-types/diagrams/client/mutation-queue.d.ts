import type { ModelSnapshot, Operation } from "../contracts.js";
/** Serial durable writes, independent of the immediately rendered pending layer. */
export declare class MutationQueue {
    private readonly limit;
    private readonly lanes;
    constructor(limit?: number);
    get size(): number;
    idle(id: string): Promise<void>;
    enqueue<T>(id: string, run: () => Promise<T>): Promise<T>;
}
/** Rebase only when the user's touched values/deletion closure remain unchanged.
 * This does not retry an unknown outcome or weaken the server's source guards. */
export declare function canRebaseQueuedOperations(base: ModelSnapshot, latest: ModelSnapshot, operations: readonly Operation[]): boolean;
