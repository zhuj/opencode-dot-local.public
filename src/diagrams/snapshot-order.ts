import type { ModelSnapshot } from "./contracts.js";

export interface SnapshotVersion {
  revision: number;
  checksum: string;
  projectionEpoch?: string;
  projectionGeneration?: number;
}

/** Receipts without a publication version cannot order database observations. */
export function hasComparableProjectionOrder(
  next: Pick<SnapshotVersion, "projectionEpoch" | "projectionGeneration">,
  previous: Pick<SnapshotVersion, "projectionEpoch" | "projectionGeneration">,
): boolean {
  return (
    next.projectionEpoch === previous.projectionEpoch &&
    (next.projectionGeneration === undefined) === (previous.projectionGeneration === undefined)
  );
}

/** Publication may restore an older file revision after an optimistic DB write. */
export function compareSnapshotVersions(next: SnapshotVersion, previous: SnapshotVersion): number {
  // Different DB incarnations, or a source-committed receipt whose database
  // publication failed, have no shared numeric order. Request/session sequence
  // decides which fresh observation may be installed. Falling back to domain
  // revision here would prevent a later authoritative filesystem rollback.
  if (!hasComparableProjectionOrder(next, previous)) return 0;
  if (
    next.projectionEpoch === previous.projectionEpoch &&
    next.projectionGeneration !== undefined &&
    previous.projectionGeneration !== undefined &&
    next.projectionGeneration !== previous.projectionGeneration
  )
    return Math.sign(next.projectionGeneration - previous.projectionGeneration);
  return Math.sign(next.revision - previous.revision);
}

export function snapshotVersion(snapshot: ModelSnapshot): SnapshotVersion {
  return {
    revision: snapshot.document.revision,
    checksum: snapshot.checksum,
    ...(snapshot.projectionEpoch === undefined
      ? {}
      : { projectionEpoch: snapshot.projectionEpoch }),
    ...(snapshot.projectionGeneration === undefined
      ? {}
      : { projectionGeneration: snapshot.projectionGeneration }),
  };
}

export function isOlderSnapshot(next: ModelSnapshot, previous: ModelSnapshot): boolean {
  return compareSnapshotVersions(snapshotVersion(next), snapshotVersion(previous)) < 0;
}

/** Include publication order so a repair to the last confirmed checksum is still delivered. */
export function snapshotPublicationKey(snapshot: ModelSnapshot): string {
  return JSON.stringify([
    snapshot.checksum,
    snapshot.projectionEpoch ?? null,
    snapshot.projectionGeneration ?? null,
  ]);
}
