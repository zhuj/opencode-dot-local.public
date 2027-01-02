/** Incremental UTF-8 JSON size accounting for immutable, JSON-safe model data.
 * No document-sized string or encoded buffer is allocated. A step has bounded
 * work even when a single property contains a very long string. */
export declare class JsonByteCount {
    private readonly limit;
    private bytes;
    private stack;
    constructor(value: unknown, limit?: number);
    get done(): boolean;
    get size(): number;
    step(work?: number): void;
}
