export interface ReconciliationSnapshot<Entry> {
    readonly entries: readonly Entry[];
    readonly complete: boolean;
    /**
     * Keys a scan positively identified as invalid. A confirmed conflict is evidence of
     * invalidity; an object that was merely not observed is not.
     */
    readonly invalidated?: readonly string[];
}
export interface ReconciliationTarget<Entry> {
    readonly key: (entry: Entry) => string;
    readonly upsert: (entry: Entry) => boolean;
    readonly removeMissing: (keys: Iterable<string>) => number;
    /** Removes positively identified invalid keys without touching unobserved rows. */
    readonly invalidate?: (keys: Iterable<string>) => number;
}
export interface ReconciliationResult {
    readonly indexed: number;
    readonly unchanged: number;
    readonly deleted: number;
}
export declare class ReconciliationIdentityError extends Error {
    readonly key: string;
    constructor(key: string);
}
/** The caller supplies the transaction; incomplete discovery never establishes absence. */
export declare function reconcileSnapshot<Entry>(snapshot: ReconciliationSnapshot<Entry>, target: ReconciliationTarget<Entry>): ReconciliationResult;
