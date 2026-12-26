/** Canonical reference values shared by browser and source adapters; no I/O. */
export interface ObjectAddress {
    readonly type: string;
    readonly id: string;
}
/** An address in the caller's selected project scope, not a storage path or network URL. */
export type LocalObjectReference = ({
    readonly kind: "object";
} & ObjectAddress) | {
    readonly kind: "memory" | "progress";
    readonly id: string;
};
export declare const referenceSourceTypePattern: RegExp;
export declare const maximumReferenceCharacters = 4096;
export declare const maximumProjectedReferences = 128;
/** Encode exactly once. Case and Unicode in a durable source identity are never normalized. */
export declare function formatObjectReference(reference: LocalObjectReference): string;
/** A compatibility convenience for canonical native and subsystem node/edge addresses. */
export declare function objectReference(address: ObjectAddress): string;
/**
 * Recognize only the canonical spelling. No URL normalization, relative paths,
 * query strings, fragments, credentials, network access or double decoding.
 * Unrecognized legacy text remains the caller's data and is never rewritten.
 */
export declare function parseObjectReference(value: unknown): LocalObjectReference | undefined;
