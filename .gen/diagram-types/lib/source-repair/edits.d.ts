export interface ByteEdit {
    /** Byte offset in the original source, not a character or post-edit offset. */
    readonly offset: number;
    readonly deleteBytes: number;
    readonly insert: Uint8Array;
}
/** Returns a detached byte array with ordered edits applied against original-source offsets. */
export declare function applyByteEdits(original: Uint8Array, edits: readonly ByteEdit[], maxBytes?: number): Uint8Array;
/** Decodes canonical standard Base64, rejecting malformed input before allocating decoded bytes. */
export declare function decodeRepairBase64(value: string, maxBytes?: number): Uint8Array;
