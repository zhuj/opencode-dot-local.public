/**
 * Bounded deferral of durable layout writes. Results stay pending until work
 * commits; independently guarded calls retain their own order and failures.
 */
export declare class GeometryBuffer {
    private delayMs;
    private maximumPending;
    private readonly lanes;
    private pending;
    private closing;
    constructor(delayMs?: number, maximumPending?: number);
    defer<T>(id: string, work: () => Promise<T>): Promise<T>;
    mandatory<T>(id: string, work: () => Promise<T>): Promise<T>;
    flush(id?: string): Promise<void>;
    close(): Promise<void>;
    private assertOpen;
    private lane;
    private release;
    private track;
    private settle;
}
