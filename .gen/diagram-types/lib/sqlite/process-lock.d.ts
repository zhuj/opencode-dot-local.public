export interface SqliteProcessLockOptions {
    readonly path: string;
    readonly driver?: "better-sqlite3" | "bun";
    readonly customSQLite?: string;
    readonly timeoutMs?: number;
    readonly retryIntervalMs?: number;
    /** Require an initialized coordinator; never create its directory, database or table. */
    readonly mode?: "existing";
}
/** Initialize the shared schema in memory without giving SQLite a new pathname. */
export declare function createCoordinatorImage(options: Omit<SqliteProcessLockOptions, "path" | "mode">): Uint8Array;
/** Use a dedicated database: this connection holds an OS lock across asynchronous work. */
export declare class SqliteProcessLock {
    private readonly verify?;
    readonly path: string;
    private readonly timeoutMs;
    private readonly retryIntervalMs;
    private database;
    private tail;
    private closing;
    private closePromise;
    private constructor();
    /** The internal guard is only valid for an existing, separately admitted coordinator. */
    static open(options: SqliteProcessLockOptions, verify?: () => Promise<void>): Promise<SqliteProcessLock>;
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
