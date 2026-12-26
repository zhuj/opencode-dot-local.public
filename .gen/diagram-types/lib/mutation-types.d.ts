import type { StoredObject } from "./types.ts";
export interface ObjectMutationReceipt {
    readonly requestId: string;
    readonly payloadHash: string;
    readonly type: string;
    readonly id: string;
    readonly checksum: string | null;
    readonly recordedAt: string;
}
export type ObjectMutationChange = {
    readonly object: unknown;
    readonly body: string;
} | {
    readonly delete: true;
};
export interface ObjectMutationRequest {
    readonly requestId: string;
    readonly type: string;
    readonly id: string;
    /** Stable caller intent; generated timestamps and the callback are deliberately excluded. */
    readonly payload: unknown;
    /** Omit only for an atomic transform of the current source (for example an append). */
    readonly expectedChecksum?: string | null;
    readonly change: (current: StoredObject | null) => ObjectMutationChange | Promise<ObjectMutationChange>;
}
export interface ObjectMutationResult {
    readonly receipt: ObjectMutationReceipt;
    readonly result: StoredObject | {
        readonly type: string;
        readonly id: string;
        readonly deleted: true;
    };
}
export type MutationPhase = "prepared" | "published" | "receipted";
