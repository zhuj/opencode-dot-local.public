import { mkdirSync } from "node:fs";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { FrameworkError } from "../errors.ts";
import { assertUtf8Text } from "../vault/utf8.ts";
import { openDatabase, type SqlDatabase } from "./driver.ts";

export interface SqliteProcessLockOptions {
  readonly path: string;
  readonly driver?: "better-sqlite3" | "bun";
  readonly customSQLite?: string;
  readonly timeoutMs?: number;
  readonly retryIntervalMs?: number;
  /** Require an initialized coordinator; never create its directory, database or table. */
  readonly mode?: "existing";
}

const COORDINATION_TABLE = "object_mcp_coordination";
const COORDINATION_COLUMNS = "(singleton INTEGER PRIMARY KEY CHECK(singleton = 1))";
const CREATE_COORDINATOR = `CREATE TABLE IF NOT EXISTS ${COORDINATION_TABLE} ${COORDINATION_COLUMNS};`;

function validateSchema(database: SqlDatabase): void {
  const entry = database
    .prepare("SELECT type, sql FROM main.sqlite_schema WHERE name = ?;")
    .get(COORDINATION_TABLE);
  if (
    typeof entry !== "object" ||
    entry === null ||
    !("type" in entry) ||
    entry.type !== "table" ||
    !("sql" in entry) ||
    entry.sql !== `CREATE TABLE ${COORDINATION_TABLE} ${COORDINATION_COLUMNS}` ||
    database.prepare(`SELECT 1 FROM main.${COORDINATION_TABLE} LIMIT 1;`).all().length !== 0
  ) {
    throw new FrameworkError(
      "COORDINATION_SCHEMA",
      "The SQLite coordinator is not initialized as expected.",
    );
  }
  // SQLite can fall back to a read-only open despite READWRITE flags, and then
  // BEGIN IMMEDIATE alone can succeed without taking the writer lock. This
  // statement exercises the write gate without changing rows or schema.
  database.exec(`DELETE FROM main.${COORDINATION_TABLE} WHERE 0;`);
}

/** Initialize the shared schema in memory without giving SQLite a new pathname. */
export function createCoordinatorImage(
  options: Omit<SqliteProcessLockOptions, "path" | "mode">,
): Uint8Array {
  const database = openDatabase({
    ...options,
    driver: options.driver ?? "better-sqlite3",
    path: ":memory:",
    busyTimeoutMs: 0,
  });
  let image: Uint8Array;
  try {
    if (!database.serialize)
      throw new FrameworkError(
        "CAPABILITY_UNAVAILABLE",
        "The SQLite driver cannot serialize a fresh coordinator.",
      );
    database.exec(CREATE_COORDINATOR);
    image = Uint8Array.from(database.serialize());
  } catch (error) {
    try {
      database.close();
    } catch (closeError) {
      attachCloseError(error, closeError);
    }
    throw error;
  }
  database.close();
  return image;
}

function attachCloseError(primary: unknown, error: unknown): void {
  try {
    Object.defineProperty(primary, "closeError", { value: error, configurable: true });
  } catch {
    // Preserve the primary error even if it is not extensible.
  }
}

function attachRollbackError(error: unknown, rollbackError: unknown): void {
  // Both failures are worth knowing about, but the primary error is the contract.
  // Attach the rollback failure as a non-enumerable `rollbackError` so the
  // primary error's identity/type (and `isBusy`) are preserved. When the primary
  // has no `cause` yet, chain the rollback failure as a non-enumerable `cause`
  // so it matches constructor-set causes. Attachment is best-effort: any
  // failure (e.g. a frozen error object) is swallowed so the primary error
  // always propagates unchanged.
  if (error === null || (typeof error !== "object" && typeof error !== "function")) return;
  const target = error as { rollbackError?: unknown; cause?: unknown };
  try {
    try {
      Object.defineProperty(target, "rollbackError", {
        value: rollbackError,
        writable: true,
        configurable: true,
        enumerable: false,
      });
    } catch {
      target.rollbackError = rollbackError;
    }
    if (target.cause === undefined) {
      Object.defineProperty(target, "cause", {
        value: rollbackError,
        writable: true,
        configurable: true,
        enumerable: false,
      });
    }
  } catch {
    // Best-effort: the primary error propagates regardless.
  }
}

function isBusy(error: unknown): boolean {
  const code = (error as { code?: unknown } | null)?.code;
  return code === "SQLITE_BUSY" || code === "SQLITE_LOCKED";
}

/** Use a dedicated database: this connection holds an OS lock across asynchronous work. */
export class SqliteProcessLock {
  readonly path: string;
  private readonly timeoutMs: number;
  private readonly retryIntervalMs: number;
  private database: SqlDatabase | undefined;
  private tail = Promise.resolve();
  private closing = false;
  private closePromise: Promise<void> | undefined;

  private constructor(
    options: SqliteProcessLockOptions,
    private readonly verify?: () => Promise<void>,
  ) {
    if (
      typeof options.path !== "string" ||
      options.path.length === 0 ||
      options.path === ":memory:"
    ) {
      throw new FrameworkError(
        "CONFIG",
        "Process coordination requires a dedicated SQLite file path.",
      );
    }
    const driver = options.driver ?? "better-sqlite3";
    if (driver !== "better-sqlite3" && driver !== "bun") {
      throw new FrameworkError("CONFIG", "Unsupported SQLite process-lock driver.");
    }
    this.timeoutMs = options.timeoutMs ?? 10_000;
    this.retryIntervalMs = options.retryIntervalMs ?? 50;
    if (!Number.isSafeInteger(this.timeoutMs) || this.timeoutMs < 0) {
      throw new FrameworkError("CONFIG", "The process-lock timeout must be a nonnegative integer.");
    }
    if (!Number.isSafeInteger(this.retryIntervalMs) || this.retryIntervalMs < 1) {
      throw new FrameworkError(
        "CONFIG",
        "The process-lock retry interval must be a positive integer.",
      );
    }
    this.path = path.resolve(options.path);
    if (options.mode !== undefined && options.mode !== "existing")
      throw new FrameworkError("CONFIG", "Unsupported SQLite process-lock open mode.");
    if (options.mode === "existing") {
      assertUtf8Text(this.path);
      // The native drivers must address exactly this filename (better-sqlite3 trims it).
      if (this.path.includes("\0") || this.path.trim() !== this.path)
        throw new FrameworkError(
          "CONFIG",
          "The SQLite process-lock filename cannot be opened verbatim.",
        );
    } else {
      mkdirSync(path.dirname(this.path), { recursive: true });
    }
    this.database = openDatabase(
      {
        path: this.path,
        driver,
        busyTimeoutMs: 0,
        ...(options.customSQLite === undefined ? {} : { customSQLite: options.customSQLite }),
      },
      options.mode === "existing",
    );
  }

  /** The internal guard is only valid for an existing, separately admitted coordinator. */
  static async open(
    options: SqliteProcessLockOptions,
    verify?: () => Promise<void>,
  ): Promise<SqliteProcessLock> {
    const configured = { ...options };
    if (verify && configured.mode !== "existing")
      throw new FrameworkError("CONFIG", "A guarded coordinator must already exist.");
    if (verify) await verify();
    const lock = new SqliteProcessLock(configured, verify);
    try {
      if (verify) await verify();
      lock.connection().exec("PRAGMA busy_timeout = 0;");
      await lock.run(() => {
        const database = lock.connection();
        if (configured.mode === "existing") validateSchema(database);
        else database.exec(CREATE_COORDINATOR);
      });
      return lock;
    } catch (error) {
      await lock.close().catch((closeError: unknown) => attachCloseError(error, closeError));
      throw error;
    }
  }

  private connection(): SqlDatabase {
    if (!this.database)
      throw new FrameworkError("CLOSED", "SQLite process coordination is closed.");
    return this.database;
  }

  run<A>(work: () => A | Promise<A>, signal?: AbortSignal): Promise<A> {
    if (this.closing) {
      return Promise.reject(
        new FrameworkError("CLOSED", "SQLite process coordination is closing or closed."),
      );
    }
    if (signal?.aborted) return Promise.reject(signal.reason);
    let started = false;
    let cancelWaiting: (() => void) | undefined;
    const operation = this.tail.then(() => {
      started = true;
      if (cancelWaiting) signal?.removeEventListener("abort", cancelWaiting);
      signal?.throwIfAborted();
      return this.execute(work, signal);
    });
    this.tail = operation.then(
      () => undefined,
      () => undefined,
    );
    return new Promise<A>((resolve, reject) => {
      cancelWaiting = () => {
        if (!started) reject(signal?.reason);
      };
      signal?.addEventListener("abort", cancelWaiting, { once: true });
      void operation.then(resolve, reject);
    });
  }

  private async acquire(database: SqlDatabase, signal?: AbortSignal): Promise<void> {
    const deadline = performance.now() + this.timeoutMs;
    while (true) {
      signal?.throwIfAborted();
      if (this.verify) {
        await this.verify();
        signal?.throwIfAborted();
      }
      try {
        // Native busy handlers would block cancellation and unrelated event-loop work.
        database.exec("BEGIN IMMEDIATE;");
        return;
      } catch (error) {
        if (!isBusy(error)) throw error;
        const remaining = deadline - performance.now();
        if (remaining <= 0) {
          throw new FrameworkError(
            "LOCK_TIMEOUT",
            "Another operation holds the SQLite process lock.",
            this.verify ? {} : { path: this.path },
          );
        }
        try {
          await delay(
            Math.min(this.retryIntervalMs, Math.max(1, remaining)),
            undefined,
            signal ? { signal } : {},
          );
        } catch (error) {
          signal?.throwIfAborted();
          throw error;
        }
      }
    }
  }

  /**
   * Run work inside an immediate transaction.
   *
   * On failure the transaction is rolled back. If that ROLLBACK fails, one
   * further best-effort ROLLBACK is attempted: the first failure can be
   * transient (e.g. busy) while the transaction is still open, and a retry
   * after an automatic rollback fails harmlessly. The retry is swallowed and
   * never replaces the primary error.
   */
  private async execute<A>(work: () => A | Promise<A>, signal?: AbortSignal): Promise<A> {
    const database = this.connection();
    await this.acquire(database, signal);
    let held = true;
    try {
      signal?.throwIfAborted();
      if (this.verify) {
        await this.verify();
        signal?.throwIfAborted();
      }
      // Cancellation cannot release the permit while the callback can still mutate its external resource.
      const result = await work();
      database.exec("COMMIT;");
      held = false;
      return result;
    } catch (error) {
      if (held) {
        try {
          database.exec("ROLLBACK;");
        } catch (rollbackError) {
          attachRollbackError(error, rollbackError);
          // Exactly one best-effort retry so a failed rollback cannot leave
          // the connection stranded inside the open transaction.
          try {
            database.exec("ROLLBACK;");
          } catch {
            // The primary error still propagates unchanged.
          }
        }
      }
      throw error;
    }
  }

  close(): Promise<void> {
    if (this.closePromise) return this.closePromise;
    this.closing = true;
    this.closePromise = this.tail.then(() => {
      const database = this.database;
      this.database = undefined;
      database?.close();
    });
    return this.closePromise;
  }
}
