import type { Column } from "./column.ts";
import type { Database } from "./database.ts";
import type { SqlValue } from "./driver.ts";
import { type WhereFilter } from "./filter.ts";
import { type TableSchemaOptions } from "./migrator.ts";
export type TableKey = SqlValue | readonly SqlValue[] | Readonly<Record<string, SqlValue>>;
export type TableOptions = TableSchemaOptions;
export interface ReadAllOpts {
    readonly orderBy?: string;
    readonly limit?: number;
    readonly offset?: number;
}
/** Synchronous CRUD remains safe inside the caller's transaction; embedding preparation belongs outside it. */
export declare abstract class Table<Row extends object> {
    readonly db: Database;
    private readonly options;
    abstract readonly tableName: string;
    readonly dataColumns: readonly Column[];
    readonly primaryKey: readonly string[];
    protected selectClause: string;
    private selectByPkStmt;
    private deleteByPkStmt;
    private insertStmt;
    private initialized;
    protected constructor(db: Database, columns: readonly Column[], options?: TableOptions);
    get columnNames(): string[];
    protected convert(row: Record<string, unknown>): Row;
    initialize(): void;
    protected buildRow(raw: Record<string, unknown>): Row;
    keyValues(key: TableKey): SqlValue[];
    keyOf(row: Row): TableKey;
    materialize(raw: Record<string, unknown> | null | undefined): Row | undefined;
    serialize(row: Partial<Row> | null | undefined): Record<string, SqlValue> | undefined;
    create(raw: Partial<Row>): Row;
    createSync(raw: Partial<Row>): Row;
    insertSync(key: TableKey, row: Partial<Row>): void;
    read(key: TableKey): Row | undefined;
    readSync(key: TableKey): Row | undefined;
    readAll(filter?: WhereFilter, options?: ReadAllOpts): Row[];
    readAllSync(filter?: WhereFilter, options?: ReadAllOpts): Row[];
    update(key: TableKey, updates: Partial<Row>): void;
    updateSync(key: TableKey, updates: Partial<Row>): void;
    /**
     * Writes source columns only. Derived tables override {@link updateSync} to keep their
     * indexes in step, so index-owned markers are published through this path: a marker
     * write must not invalidate the index rows that produced it.
     */
    updateSourceSync(key: TableKey, updates: Partial<Row>): void;
    upsert(key: TableKey, updates: Partial<Row>, overwrite?: boolean): boolean;
    upsertSync(key: TableKey, updates: Partial<Row>, overwrite?: boolean): boolean;
    delete(key: TableKey): boolean;
    deleteSync(key: TableKey): boolean;
    protected assertInitialized(): void;
}
