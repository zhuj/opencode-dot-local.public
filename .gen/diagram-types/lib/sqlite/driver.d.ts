import type { FrameworkConfig } from "../types.ts";
export type SqlValue = string | number | bigint | Buffer | Uint8Array | null;
export interface SqlStatement {
    run(...values: SqlValue[]): {
        changes: number | bigint;
    };
    get(...values: SqlValue[]): unknown;
    all(...values: SqlValue[]): unknown[];
}
export interface SqlTransaction<A> {
    (): A;
    deferred(): A;
    immediate(): A;
    exclusive(): A;
}
export interface SqlDatabase {
    prepare(sql: string): SqlStatement;
    exec(sql: string): unknown;
    loadExtension(path: string): unknown;
    transaction<A>(body: () => A): SqlTransaction<A>;
    /** Produce a standalone SQLite file image in runtimes that expose serialization. */
    serialize?(): Uint8Array;
    /** JavaScript UDF registration is runtime-dependent; callers must check this capability. */
    function?(name: string, options: {
        deterministic?: boolean;
    }, callback: (...parameters: SqlValue[]) => SqlValue): unknown;
    close(): unknown;
}
/** Bun's SQLite library is shared by all connections in the process. */
export declare function createBunLibraryGuard(): (requested: string | undefined, select: (path: string) => boolean) => void;
export declare function openDatabase(config: FrameworkConfig["sqlite"], existingOnly?: boolean): SqlDatabase;
