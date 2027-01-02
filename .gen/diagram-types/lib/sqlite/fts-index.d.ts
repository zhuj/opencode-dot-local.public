import { type WhereFilter } from "./filter.ts";
import type { Table } from "./table.ts";
export interface FTSIndexOptions<Row extends object> {
    readonly columns: readonly string[];
    readonly affects?: (updates: Partial<Row>) => boolean;
    readonly extractor?: (row: Row) => Readonly<Record<string, string>>;
    readonly sourceKey?: string;
    readonly indexKey?: string;
    readonly indexName?: string;
    readonly weights?: readonly number[];
    readonly tokenizer?: "unicode61 remove_diacritics 2" | "porter unicode61" | "unicode61";
    /** Triggers are suitable when each indexed column comes directly from its source column. */
    readonly maintenance?: "manual" | "triggers";
    readonly triggerPrefix?: string;
    readonly orderBy?: readonly string[];
}
export interface FTSResult {
    readonly id: string;
    /** Raw BM25 score, where smaller values rank first; this is not an ordinal rank. */
    readonly rank: number;
}
/**
 * The source row and the ranking metadata occupy separate namespaces. A source column may
 * legally be named like a ranking field, so the ranking is never merged into the source row.
 */
export interface FTSRow<Row extends object> {
    readonly row: Row;
    /** Raw BM25 score, where smaller values rank first; this is not an ordinal rank. */
    readonly lexical_score: number;
}
/** Native lexical evidence, without source coordinates or column attribution. */
export interface FTSExcerptRow<Row extends object> extends FTSRow<Row> {
    readonly excerpt: string;
}
/** FTS stores the original text. Only MATCH expressions receive literal-query escaping. */
export declare class FTSIndex<Row extends object> {
    readonly table: Table<Row>;
    readonly options: FTSIndexOptions<Row>;
    readonly sourceKey: string;
    readonly indexKey: string;
    constructor(table: Table<Row>, options: FTSIndexOptions<Row>);
    get tableName(): string;
    initialize(): void;
    needsUpdate(updates: Partial<Row>): boolean;
    prepareRow(row: Row): readonly string[];
    insertRow(row: Row): void;
    insert(id: string, data: Readonly<Record<string, string>>): void;
    replaceSync(id: string, values: readonly string[]): void;
    delete(id: string): void;
    deleteSync(id: string): void;
    searchRows(query: string, filter?: WhereFilter, limit?: number): FTSRow<Row>[];
    searchRowsWithExcerpt(query: string, filter?: WhereFilter, limit?: number): FTSExcerptRow<Row>[];
    private searchProjectedRows;
    search(query: string, filter?: WhereFilter, limit?: number): FTSResult[];
    private initializeTriggers;
    private rowKey;
    private assertSourceColumn;
}
/** Treat operators, punctuation, and column selectors as literal Unicode tokens joined by AND. */
export declare function literalFtsQuery(query: string): string | undefined;
export declare function escapeFTSQuery(query: string): string;
export declare function validateLimit(limit: number): void;
