/** Recoverable source data is JSON, not a successfully decoded domain header. */
export type JsonValue = null | boolean | number | string | readonly JsonValue[] | JsonRecord;
export interface JsonRecord {
    readonly [key: string]: JsonValue;
}
export interface DocumentIssue {
    readonly code: string;
    readonly message: string;
}
export declare function isRecord(value: unknown): value is Record<string, unknown>;
export declare function recoverJson(value: Record<string, unknown>, omitted: ReadonlySet<string>): {
    json: JsonRecord;
    dropped: boolean;
};
