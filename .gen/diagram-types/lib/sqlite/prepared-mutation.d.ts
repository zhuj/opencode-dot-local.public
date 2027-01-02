import type { Database } from "./database.ts";
/** Runs in the same transaction; hooks may perform only synchronous SQL on this connection. */
export type MutationCommitHook<Result> = (result: Result) => undefined;
/** Preparation can await providers; committing the prepared result must never await. */
export interface PreparedMutation<Result> {
    readonly id: string;
    readonly commit: (hook?: MutationCommitHook<Result>) => Result;
}
/** Tombstones survive DELETE/recreate, so equal row values cannot hide an intervening write (ABA). */
export declare class MutationRevisions {
    private readonly db;
    private readonly table;
    private readonly keyColumn;
    private readonly name;
    constructor(db: Database, table: string, keyColumn?: string);
    initialize(): void;
    /**
     * Revision identity has to match source identity: a key column declared COLLATE NOCASE
     * resolves several spellings to one row, and every spelling must share one revision.
     * The revision table therefore uses the source key column's collation.
     */
    private ensureRevisionTable;
    /** Rebuilds the revision table with the source collation, keeping the highest revision per identity. */
    private migrateRevisionTable;
    private dropTriggers;
    private sourceCollation;
    read(id: string): number;
    touch(id: string): void;
    prepare<Result>(snapshot: {
        readonly id: string;
        readonly revision: number;
    }, write: () => Result): PreparedMutation<Result>;
}
