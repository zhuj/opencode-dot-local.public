import type { SqlDatabase } from "../lib/sqlite/driver.ts";
export declare function fileTagKeys(tags: readonly string[]): readonly string[];
export declare function hasFileTags(tags: readonly string[], required: readonly string[]): boolean;
export declare function encodeFileTags(labels: readonly string[], checksum: string): string;
export declare function decodeFileTags(encoded: string | null): readonly string[];
export declare function fileTagFilter(tags: readonly string[] | undefined): {
    clause: string;
    value: string;
} | undefined;
type FileTagTable = "memory_files" | "progress_files";
/** Run inside the schema transaction. V1 cached raw observations retain all tag boundaries. */
export declare function backfillFileTags(db: SqlDatabase, table: FileTagTable, parse: (bytes: Buffer) => {
    readonly tags: readonly string[];
}): void;
/** An already-open v1 process must not publish new bytes with old or missing tag keys. */
export declare function protectFileTags(db: SqlDatabase, table: FileTagTable): void;
export {};
