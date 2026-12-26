/** Serialized byte accounting bounds retained snapshots as well as the number of entries. */
export declare class BoundedViewCache<T> {
    private readonly maximumEntries;
    private readonly maximumBytes;
    private readonly entries;
    private bytes;
    constructor(maximumEntries: number, maximumBytes: number);
    get(id: string): T | undefined;
    set(id: string, value: T): void;
    values(): IterableIterator<T>;
}
