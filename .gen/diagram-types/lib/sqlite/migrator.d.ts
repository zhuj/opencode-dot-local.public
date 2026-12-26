import type { Column } from "./column.ts";
import type { Database } from "./database.ts";
export interface TableSchemaOptions {
    readonly primaryKey?: string | readonly string[];
    readonly constraints?: readonly string[];
    readonly withoutRowid?: boolean;
}
/** Additive synchronization only: dropped columns, invented defaults, and implicit rebuilds lose data. */
export declare class Migrator {
    private readonly db;
    constructor(db: Database);
    sync(tableName: string, columns: readonly Column[], options?: TableSchemaOptions): string[];
    /**
     * A conflict policy other than the implicit ABORT changes what a conflicting write does to
     * stored rows, and PRAGMA cannot report it, so the declared SQL is the only source that can
     * refuse such a layout.
     */
    private assertSupportedConflictPolicies;
    private columns;
    private assertPrimaryKey;
    private foreignKeys;
    private uniqueKeys;
}
