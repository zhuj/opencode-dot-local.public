export interface SqliteProcessLockOptions {
    readonly path: string;
    readonly driver?: "better-sqlite3" | "bun";
    readonly customSQLite?: string;
    readonly timeoutMs?: number;
    readonly retryIntervalMs?: number;
}
/** Use a dedicated database: this connection holds an OS lock across asynchronous work. */
export declare class SqliteProcessLock {
    readonly path: string;
    private readonly timeoutMs;
    private readonly retryIntervalMs;
    private database;
    private tail;
    private closing;
    private closePromise;
    private constructor();
    static open(options: SqliteProcessLockOptions): Promise<SqliteProcessLock>;
    private connection;
    run<A>(work: () => A | Promise<A>, signal?: AbortSignal): Promise<A>;
    private acquire;
    /**
     * Run work inside an immediate transaction.
     *
     * On failure the transaction is rolled back. If that ROLLBACK fails, one
     * further best-effort ROLLBACK is attempted: the first failure can be
     * transient (e.g. busy) while the transaction is still open, and a retry
     * after an automatic rollback fails harmlessly. The retry is swallowed and
     * never replaces the primary error.
     */
    private execute;
    close(): Promise<void>;
}
