import type { ModelSnapshot } from "../contracts.js";
import {
  compareSnapshotVersions,
  hasComparableProjectionOrder,
  type SnapshotVersion,
  snapshotVersion,
} from "../snapshot-order.js";

export interface ModelNotice extends SnapshotVersion {
  modelId: string;
  persistence?: ModelSnapshot["persistence"];
}

export function parseModelNotice(value: unknown): ModelNotice | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return;
  const data = value as Partial<ModelNotice>;
  if (
    typeof data.modelId !== "string" ||
    !data.modelId ||
    typeof data.checksum !== "string" ||
    !data.checksum ||
    !Number.isSafeInteger(data.revision) ||
    data.revision! < 0
  )
    return;
  if (
    (data.projectionEpoch !== undefined &&
      (typeof data.projectionEpoch !== "string" || !data.projectionEpoch)) ||
    (data.projectionGeneration !== undefined &&
      (!Number.isSafeInteger(data.projectionGeneration) || data.projectionGeneration < 0))
  )
    return;
  const persistence = data.persistence;
  if (
    persistence &&
    (persistence.source !== "committed" ||
      !["pending", "fresh"].includes(persistence.index) ||
      (persistence.error !== undefined && typeof persistence.error !== "string"))
  )
    return;
  return {
    modelId: data.modelId,
    revision: data.revision!,
    checksum: data.checksum,
    ...(data.projectionEpoch === undefined ? {} : { projectionEpoch: data.projectionEpoch }),
    ...(data.projectionGeneration === undefined
      ? {}
      : { projectionGeneration: data.projectionGeneration }),
    ...(persistence ? { persistence: { ...persistence } } : {}),
  };
}

/** Freshness is metadata: do not download the unchanged document again. A new
 * checksum, recreated cache epoch or incomplete legacy notice still needs a read. */
export function snapshotFromNotice(
  base: ModelSnapshot,
  notice: ModelNotice,
  lastIndexed?: SnapshotVersion,
): ModelSnapshot | undefined {
  if (
    base.document.id !== notice.modelId ||
    base.checksum !== notice.checksum ||
    base.document.revision !== notice.revision ||
    notice.projectionEpoch === undefined ||
    notice.projectionGeneration === undefined
  )
    return;
  const pendingSource =
    base.persistence?.index === "pending" && base.projectionGeneration === undefined;
  // A source receipt deliberately does not claim a SQL generation. Its later
  // same-checksum freshness event can advance from the last actual indexed
  // publication in that cache epoch, without inventing a generation meanwhile.
  const anchor = pendingSource ? lastIndexed : snapshotVersion(base);
  if (
    !anchor ||
    !hasComparableProjectionOrder(notice, anchor) ||
    compareSnapshotVersions(notice, anchor) < 0 ||
    (pendingSource &&
      (notice.persistence?.index === "pending" ||
        notice.projectionGeneration <= (anchor.projectionGeneration ?? -1)))
  )
    return;
  // Cross-transport delivery can put an older pending hint after a fresh receipt.
  if (
    base.persistence?.index === "fresh" &&
    notice.persistence?.index === "pending" &&
    notice.projectionGeneration === base.projectionGeneration
  )
    return base;
  // Ordinary indexed reconciliation has no write-receipt envelope. Its complete
  // publication version still advances ordering, including same-checksum repairs.
  const persistence =
    notice.persistence ??
    (base.persistence ? { source: "committed" as const, index: "fresh" as const } : undefined);
  return {
    ...base,
    projectionEpoch: notice.projectionEpoch,
    projectionGeneration: notice.projectionGeneration,
    ...(persistence ? { persistence: { ...persistence } } : {}),
  };
}

/** A matched durable response can advance its own displayed source base even
 * while its disposable index has no new publication yet. Other observations
 * still use their publication ordering and read-reconciliation rules. */
export function isMatchedPendingReceipt(
  base: ModelSnapshot,
  beforeChecksum: string,
  receipt: ModelSnapshot,
  observationCurrent: boolean,
): boolean {
  return (
    observationCurrent &&
    base.document.id === receipt.document.id &&
    base.checksum === beforeChecksum &&
    receipt.document.revision >= base.document.revision &&
    receipt.persistence?.source === "committed" &&
    receipt.persistence.index === "pending"
  );
}
