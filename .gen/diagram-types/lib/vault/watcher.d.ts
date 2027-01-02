export interface FileChange {
    readonly event: "add" | "change" | "unlink" | "addDir" | "unlinkDir";
    readonly path: string;
}
export interface WatchCallbacks {
    readonly onChange: (change: FileChange) => void;
    readonly onError: (error: unknown) => void;
}
export interface WatchSource {
    start(callbacks: WatchCallbacks): Promise<void>;
    close(): Promise<void>;
}
export interface FileWatcherOptions {
    readonly root: string;
    readonly allowedSymlinkRoots?: readonly string[];
    readonly extensions?: readonly string[];
    readonly stabilityThresholdMs?: number;
    readonly pollIntervalMs?: number;
    readonly ignored?: (relativePath: string) => boolean;
}
export declare class WatcherClosedError extends Error {
    constructor();
}
export declare class FileWatcher implements WatchSource {
    private readonly options;
    readonly root: string;
    private readonly extensions;
    private watcher;
    private callbacks;
    private startPromise;
    private closePromise;
    private rejectStartup;
    private ready;
    private closed;
    private targets;
    private watched;
    private refreshTail;
    private refreshPending;
    private refreshRequested;
    private readonly pendingEvents;
    constructor(options: FileWatcherOptions);
    get isWatching(): boolean;
    private relative;
    private ignoredRelative;
    private ignored;
    private reportError;
    start(callbacks: WatchCallbacks): Promise<void>;
    private refreshTargets;
    private queueRefresh;
    private handleEvent;
    private initialize;
    close(): Promise<void>;
}
