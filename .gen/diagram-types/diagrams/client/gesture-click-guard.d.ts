/** Keep native click activation separate from the lifetime of a pointer gesture. */
export declare class GestureClickGuard {
    private invalidClick;
    private invalidSequence;
    pointerDown(): void;
    invalidate(): void;
    suppressClick(detail: number): boolean;
    suppressDoubleClick(detail: number): boolean;
}
