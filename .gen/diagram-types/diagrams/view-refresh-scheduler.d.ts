export interface ViewRefreshSchedulerOptions {
    idleMs?: number;
    changeDelayMs?: number;
}
interface RefreshCallbacks {
    list(): Promise<string[]>;
    refresh(id: string, signal: AbortSignal): Promise<void>;
    report(error: unknown, context: string): void;
}
/** Background scans have their own async scope and one bounded stream of work. */
export declare class ViewRefreshScheduler {
    private readonly callbacks;
    private readonly scope;
    private readonly states;
    private readonly abort;
    private readonly idleMs;
    private readonly changeDelayMs;
    private timer?;
    private running?;
    private active?;
    private started;
    private closed;
    constructor(callbacks: RefreshCallbacks, options?: ViewRefreshSchedulerOptions);
    start(): void;
    touch(id: string): void;
    changed(id: string): void;
    /** A disconnected editor expires automatically; one client's idle never releases another. */
    noteEditorActivity(id: string, clientId: string, active: boolean): void;
    begin(id: string): void;
    end(id: string): void;
    private state;
    private editorExpiry;
    private interrupt;
    private arm;
    private tick;
    dispose(): void;
    close(): Promise<void>;
}
export {};
