import { type LocalObjectReference, type ObjectAddress } from "./object-reference-values.ts";
export { type LocalObjectReference, maximumProjectedReferences, maximumReferenceCharacters, type ObjectAddress, parseObjectReference, referenceSourceTypePattern, } from "./object-reference-values.ts";
/** Server boundary preserves the established structured error contract. */
export declare function formatObjectReference(reference: LocalObjectReference): string;
export declare function objectReference(address: ObjectAddress): string;
export interface ProjectedObjectReference {
    /** The authored relation field, without inferring a backlink or target lifecycle. */
    readonly field: string;
    readonly reference: string;
    readonly target: LocalObjectReference;
}
export type ObjectReferenceProjection = {
    readonly references: readonly ProjectedObjectReference[];
    readonly referencesTruncated: boolean;
};
/** Bounded read projection; original relation strings remain authoritative and unmodified. */
export declare function projectObjectReferences(fields: Readonly<Record<string, readonly string[]>>): ObjectReferenceProjection;
export interface ObjectReferenceReaders {
    readonly object?: (address: ObjectAddress) => unknown | Promise<unknown>;
    readonly memory?: (id: string) => unknown | Promise<unknown>;
    readonly progress?: (id: string) => unknown | Promise<unknown>;
}
/**
 * Dispatch one explicitly requested read. Readers retain scope, ambiguity,
 * checksum and confinement checks. This function never initializes a backend,
 * follows references recursively, creates objects, or writes reciprocal links.
 */
export declare function resolveObjectReference(value: string, readers: ObjectReferenceReaders): Promise<{
    reference: string;
    target: LocalObjectReference;
    value: unknown;
}>;
