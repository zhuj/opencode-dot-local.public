export declare class AcpError extends Error {
    readonly code: string;
    readonly data?: unknown;
    constructor(message: string, code?: string, data?: unknown);
}
export declare class AcpRemoteError extends AcpError {
    readonly rpcCode: number;
    constructor(rpcCode: number, message: string, data?: unknown);
}
export interface AcpProcessOptions {
    command: string;
    args: readonly string[];
    cwd: string;
    env?: NodeJS.ProcessEnv;
    requestTimeoutMs?: number;
    incomingRequestTimeoutMs?: number;
    closeGraceMs?: number;
    maxFrameBytes?: number;
    maxPendingRequests?: number;
    onNotification?: (method: string, params: unknown) => void;
    onRequest?: (method: string, params: unknown, requestId: string | number) => Promise<unknown>;
    onExit?: (error?: Error) => void;
}
/** A bounded, shell-free JSON-RPC connection. It knows no editor or provider state. */
export declare class AcpConnection {
    private readonly options;
    private readonly child;
    private readonly pending;
    private readonly incoming;
    private readonly maxFrameBytes;
    private readonly maxPendingRequests;
    private readonly decoder;
    private readonly requestTimeoutMs;
    private buffer;
    private nextId;
    private ended;
    private processClosed;
    private closing?;
    private closedResolve;
    private readonly closed;
    constructor(options: AcpProcessOptions);
    get isClosed(): boolean;
    request<T = unknown>(method: string, params: unknown, options?: {
        timeoutMs?: number;
    }): Promise<T>;
    notify(method: string, params: unknown): void;
    /** Closing stdin asks ACP to exit; bounded escalation affects this owned group only. */
    close(): Promise<void>;
    private closeOwnedProcess;
    private waitClosed;
    private kill;
    private send;
    private receive;
    private message;
    private incomingRequest;
    private fail;
    private finish;
}
