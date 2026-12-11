export declare class DbError extends Error {
    constructor(message: string, options?: ErrorOptions);
}
export declare class MutationConflictError extends DbError {
    readonly table: string;
    readonly id: string;
    constructor(table: string, id: string);
}
export declare class DuplicateIdError extends DbError {
    constructor(message: string);
}
export declare class ColumnListEmptyError extends DbError {
    constructor();
}
export declare class InvalidOrderError extends DbError {
    constructor(column: string, allowed: readonly string[]);
}
export declare class SchemaMigrationError extends DbError {
    readonly table: string;
    constructor(table: string, reason: string, options?: ErrorOptions);
}
export declare class IndexNotAvailableError extends DbError {
    constructor(indexType: "vector" | "fts");
}
export declare class IndexNotConfiguredError extends DbError {
    constructor(indexType: "vector" | "fts");
}
export declare class HybridSearchError extends DbError {
    constructor();
}
