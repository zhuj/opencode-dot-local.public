import type { SqlValue } from "./driver.ts";
/** Conservative across SQLite builds, with room for a caller's LIMIT and other parameters. */
export declare const MAX_FILTER_BINDINGS = 900;
export interface WhereFilter {
    readonly clause: string;
    readonly values: readonly SqlValue[];
}
export declare function quoteIdentifier(name: string): string;
export declare function quoteQualifiedIdentifier(name: string): string;
export declare function assertSqlValue(value: unknown): SqlValue;
export declare function validateBindings(values: readonly unknown[]): SqlValue[];
/** Identifiers are validated; values are always bound. Filter.raw is a trusted SQL escape hatch. */
export declare const Filter: {
    empty: () => WhereFilter;
    not: (item: WhereFilter) => WhereFilter;
    and: (...items: (WhereFilter | null | undefined)[]) => WhereFilter;
    or: (...items: (WhereFilter | null | undefined)[]) => WhereFilter;
    eq: (column: string, value: SqlValue) => WhereFilter;
    in: (column: string, values: readonly SqlValue[]) => WhereFilter;
    gt: (column: string, value: number | string) => WhereFilter;
    gte: (column: string, value: number | string) => WhereFilter;
    lt: (column: string, value: number | string) => WhereFilter;
    lte: (column: string, value: number | string) => WhereFilter;
    like: (column: string, pattern: string) => WhereFilter;
    regex: (column: string, pattern: string) => WhereFilter;
    jsonEq: (column: string, path: string, value: SqlValue) => WhereFilter;
    jsonIn: (column: string, path: string, values: readonly SqlValue[]) => WhereFilter;
    isNull: (column: string) => WhereFilter;
    isNotNull: (column: string) => WhereFilter;
    raw: (clause: string, values?: readonly SqlValue[]) => WhereFilter;
};
