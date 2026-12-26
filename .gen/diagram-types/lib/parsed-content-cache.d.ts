/** A bounded cache of derived, cloneable values. Callers must read fresh content first. */
export declare class ParsedContentCache<Value> {
    readonly maxEntries: number;
    readonly maxWeight: number;
    private readonly entries;
    private weight;
    constructor(maxEntries: number, maxWeight: number);
    /** Exact string comparison also protects against a caller's colliding lookup key. */
    get(key: string, contents: string): Value | undefined;
    set(key: string, contents: string, value: Value): void;
    clear(): void;
    get retained(): Readonly<{
        entries: number;
        weight: number;
    }>;
    private remove;
}
