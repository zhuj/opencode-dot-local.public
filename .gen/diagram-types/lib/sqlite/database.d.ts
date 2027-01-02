import type { FrameworkConfig } from "../types.ts";
import { type SqlDatabase } from "./driver.ts";
import type { Table } from "./table.ts";
export declare const DatabaseConfigSchema: import("effect/Schema").Struct<{
    readonly path: import("effect/Schema").NonEmptyString;
    readonly driver: import("effect/Schema").Literals<readonly ["better-sqlite3", "bun"]>;
    readonly busyTimeoutMs: import("effect/Schema").Int;
    readonly extensionPath: import("effect/Schema").optionalKey<import("effect/Schema").NonEmptyString>;
    readonly customSQLite: import("effect/Schema").optionalKey<import("effect/Schema").NonEmptyString>;
    readonly lockPath: import("effect/Schema").optionalKey<import("effect/Schema").NonEmptyString>;
}>;
export type DatabaseConfig = FrameworkConfig["sqlite"];
export interface DatabaseOptions {
    readonly loadVectorExtension?: boolean;
    /** Omitted means best effort; true requires a driver with JavaScript function registration. */
    readonly registerRegexp?: boolean;
}
/** One connection owns registered tables. All lifecycle and SQL work is synchronous. */
export declare class Database {
    protected readonly config: DatabaseConfig;
    private readonly options;
    protected readonly db: SqlDatabase;
    protected readonly tables: Table<object>[];
    private initialized;
    private closed;
    regexpAvailable: boolean;
    constructor(config: DatabaseConfig, options?: DatabaseOptions);
    protected register<T extends Table<object>>(factory: (database: Database) => T): T;
    protected loadExtensions(): void;
    initialize(): void;
    protected initializeSchema(): void;
    get raw(): SqlDatabase;
    assertOpen(): void;
    close(): void;
    shutdown(): void;
}
