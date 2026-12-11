export type InspectorSaveState = "idle" | "pending" | "saving" | "saved" | "invalid" | "error";
export interface InspectorSaveStatus {
    state: InspectorSaveState;
    message?: string;
}
/** One typing burst is one edit. Later input waits for the preceding receipt. */
export declare class InspectorAutosave {
    private readonly context;
    private readonly delay;
    private readonly entries;
    constructor(context: {
        save(key: string): Promise<void>;
        changed(key: string): void;
    }, delay?: number);
    status(key: string): InspectorSaveStatus;
    hasUnsettled(): boolean;
    changed(key: string, valid: boolean, immediate?: boolean, composing?: boolean): void;
    flush(key: string): Promise<boolean>;
    flushAll(): Promise<boolean>;
    forget(key: string): void;
    private clearTimer;
}
