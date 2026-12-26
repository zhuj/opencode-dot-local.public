import type { ModelSnapshot } from "./contracts.js";
import { type SnapshotVersion } from "./snapshot-order.js";
export interface ValueChange {
    path: string[];
    value?: unknown;
    remove?: true;
}
export interface SnapshotDelta {
    kind: "modelSnapshotDelta";
    version: 1;
    modelId: string;
    base: SnapshotVersion;
    next: SnapshotVersion;
    changes: ValueChange[];
}
export type SnapshotReceipt = ModelSnapshot | SnapshotDelta;
/** Compare the JSON value, including optional fields that disappear on the wire. */
export declare function equalWireValue(left: unknown, right: unknown): boolean;
export declare function sameSnapshotVersion(left: SnapshotVersion, right: SnapshotVersion): boolean;
export declare function isSnapshotDelta(value: unknown): value is SnapshotDelta;
/** Full snapshots remain the compatibility/fallback protocol. Deltas describe server consequences. */
export declare function createSnapshotDelta(base: ModelSnapshot | undefined, next: ModelSnapshot): SnapshotReceipt;
/** Copy only changed ancestors; unchanged entity/view records retain identity. Never mutate the base. */
export declare function applySnapshotDelta(base: ModelSnapshot | undefined, receipt: SnapshotReceipt): ModelSnapshot | undefined;
