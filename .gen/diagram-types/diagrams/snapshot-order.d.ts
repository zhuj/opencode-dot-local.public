import type { ModelSnapshot } from "./contracts.js";
export interface SnapshotVersion {
    revision: number;
    checksum: string;
    projectionEpoch?: string;
    projectionGeneration?: number;
}
/** Receipts without a publication version cannot order database observations. */
export declare function hasComparableProjectionOrder(next: Pick<SnapshotVersion, "projectionEpoch" | "projectionGeneration">, previous: Pick<SnapshotVersion, "projectionEpoch" | "projectionGeneration">): boolean;
/** Publication may restore an older file revision after an optimistic DB write. */
export declare function compareSnapshotVersions(next: SnapshotVersion, previous: SnapshotVersion): number;
export declare function snapshotVersion(snapshot: ModelSnapshot): SnapshotVersion;
export declare function isOlderSnapshot(next: ModelSnapshot, previous: ModelSnapshot): boolean;
/** Include publication order so a repair to the last confirmed checksum is still delivered. */
export declare function snapshotPublicationKey(snapshot: ModelSnapshot): string;
