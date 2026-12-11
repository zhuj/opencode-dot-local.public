/** Keep only the newest pointer preview while preserving a synchronous release. */
export declare class GestureFrame<T> {
    private readonly consume;
    private readonly request;
    private readonly cancelRequest;
    private frame;
    private pending;
    constructor(consume: (value: T) => void, request: (callback: FrameRequestCallback) => number, cancelRequest: (handle: number) => void);
    schedule(value: T): void;
    /** Pointerup supplies its own final coordinates, even before the next frame. */
    flush(value: T): void;
    cancel(): void;
}
