import type { StoredObject } from "./types.ts";
export interface ObjectMutationReceipt {
    readonly requestId: string;
    readonly payloadHash: string;
    readonly type: string;
    readonly id: string;
    readonly checksum: string | null;
    readonly recordedAt: string;
}
/** Address of a historical native journal entry, not a request to replay it. */
export type ObjectWriteReceiptRequest = Pick<ObjectMutationReceipt, "requestId" | "type" | "id">;
/** The recorded source revision; null denotes a physical unlink. */
export type ObjectWriteReceipt = Pick<ObjectMutationReceipt, "requestId" | "type" | "id" | "checksum" | "recordedAt">;
export type ObjectWriteReceiptReader = (request: ObjectWriteReceiptRequest, signal?: AbortSignal) => Promise<ObjectWriteReceipt | null>;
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
