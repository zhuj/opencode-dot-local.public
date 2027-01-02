import type { ScanResult } from "./filesystem.ts";
import type { ObjectListOptions, ReadDocument } from "./types.ts";
export declare const OBJECT_LIFECYCLE_FIELDS: readonly ["archivedAt", "deletedAt"];
export declare function isEncodedObjectTimestamp(value: string): boolean;
/** Interpret only own top-level lifecycle values, never metadata or inherited properties. */
export declare function isObjectHidden(object: unknown): boolean;
/** Keep raw scans authoritative for publication and recovery; apply visibility on read projections. */
export declare function projectObjectVisibility(scan: ScanResult, visibility?: NonNullable<ObjectListOptions["visibility"]>): {
    scan: {
        conflictedDocuments?: readonly ReadDocument[];
        complete: boolean;
        scanned: number;
        documents: ReadDocument[];
        conflictedKeys: readonly string[];
        issues: import("./types.ts").SyncIssue[];
    };
    excludedKeys: Set<string>;
};
