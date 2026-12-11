import type { ModelSnapshot } from "../contracts.js";
import { type SnapshotVersion } from "../snapshot-order.js";
export interface ModelNotice extends SnapshotVersion {
    modelId: string;
    persistence?: ModelSnapshot["persistence"];
}
export declare function parseModelNotice(value: unknown): ModelNotice | undefined;
/** Freshness is metadata: do not download the unchanged document again. A new
 * checksum, recreated cache epoch or incomplete legacy notice still needs a read. */
export declare function snapshotFromNotice(base: ModelSnapshot, notice: ModelNotice, lastIndexed?: SnapshotVersion): ModelSnapshot | undefined;
/** A matched durable response can advance its own displayed source base even
 * while its disposable index has no new publication yet. Other observations
 * still use their publication ordering and read-reconciliation rules. */
export declare function isMatchedPendingReceipt(base: ModelSnapshot, beforeChecksum: string, receipt: ModelSnapshot, observationCurrent: boolean): boolean;
