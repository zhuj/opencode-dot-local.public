import { mutationFingerprint } from "../lib/mutations.ts";
import { type ChangeSet, type Diagnostic, type ModelSnapshot, type PreparedChange, type PreparedChangeDetails, type PreparedChangeOptions, type PreparedChangePreview, type PreparedChangeReadOptions, type PreparedChangeReceipt, type Profile } from "./contracts.js";
export declare const PREPARED_CHANGE_MAX_BYTES: number;
export declare const PREPARED_CHANGE_MAX_ENTRIES = 128;
export declare const PREPARED_CHANGE_CACHE_BYTES: number;
export declare const PREPARED_CHANGE_DEFAULT_TTL_MS: number;
export interface StoredPreparedChange {
    version: 1;
    changeSet: PreparedChange;
    change: ChangeSet;
    queryContext?: {
        now: number;
    };
}
export declare const preparedDigest: typeof mutationFingerprint;
/** Bump the operation contract when interpretation changes without a schema/profile change. */
export declare const preparedValidationDigest: (profile: Profile) => string;
export declare function preparedBudget(value?: number): number;
export declare function assertPreparedId(value: string): void;
export declare function assertRequestId(value: string): void;
export declare function preparedRequestHash(workspaceId: string, modelId: string, changeSetId: string): string;
export declare function makePreparedChange(workspaceId: string, modelId: string, before: ModelSnapshot, after: ModelSnapshot, change: ChangeSet, profile: Profile, options?: PreparedChangeOptions): StoredPreparedChange;
export declare function parsePreparedChange(raw: string): StoredPreparedChange;
export declare function parsePreparedReceipt(value: unknown): PreparedChangeReceipt;
export declare function preparedPreview(diagnostics: Diagnostic[], valid: boolean, record?: StoredPreparedChange, maxBytes?: number): PreparedChangePreview;
export declare function preparedDetails(record: StoredPreparedChange, options?: PreparedChangeReadOptions): PreparedChangeDetails;
