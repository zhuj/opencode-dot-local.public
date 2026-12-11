import type { PropertySpec } from "../base/notation.ts";
/** Canonical semantic records; views store references and presentation separately. */
export type ObjectSourceKind = "entity" | "relationship";
export interface SourceTypeIdentity {
    readonly id: string;
    readonly systemId?: string;
    readonly localTypeId?: string;
    readonly special?: "annotation" | "view";
    readonly properties?: Readonly<Record<string, PropertySpec>>;
}
export interface SourceTypeProfile {
    readonly id?: string;
    readonly nodeTypes: readonly SourceTypeIdentity[];
    readonly edgeTypes: readonly SourceTypeIdentity[];
}
export declare const domainSourceDirectories: readonly (readonly [string, ObjectSourceKind])[];
/** Read compatibility only: new records are never authored below diagram/. */
export declare const legacyObjectSourceDirectories: readonly [readonly ["diagram/entities", "entity"], readonly ["diagram/relationships", "relationship"]];
export declare const objectSourceDirectories: readonly (readonly [string, ObjectSourceKind])[];
/** Attributes of source-derived relationships are shared semantic records, not additional edges. */
export declare const relationAnnotationDirectory = ".relations/annotations";
export declare const legacyRelationAnnotationDirectory = "diagram/annotations";
export declare const relationAnnotationSourceDirectories: readonly [readonly [".relations/annotations", "annotation"], readonly ["diagram/annotations", "annotation"]];
export declare const classifyObjectSourcePath: (filename: string) => ObjectSourceKind | undefined;
export declare const isDomainObjectSourcePath: (filename: string) => boolean;
/** Kept separate from node/edge classification: these files contain no endpoints or object type. */
export declare const isRelationAnnotationSourcePath: (filename: string) => boolean;
export declare const isLegacyRelationAnnotationSourcePath: (filename: string) => boolean;
export declare const isSharedSemanticSourcePath: (filename: string) => boolean;
/** One linear lookup; schema construction must not recursively search every type. */
export declare function sourceTypeDefinition(kind: ObjectSourceKind, type: string, profile?: SourceTypeProfile): SourceTypeIdentity | undefined;
/** Qualified types preserve meaning when the same source is opened in another model. */
export declare function canonicalObjectType(kind: ObjectSourceKind, object: {
    readonly type: string;
}, profile?: SourceTypeProfile): string;
/** Source ownership follows a resolved vocabulary, never a view or an occurrence. */
export declare function domainSourceOwner(kind: ObjectSourceKind, object: {
    readonly type: string;
}, profile?: SourceTypeProfile): string;
export declare function domainSourceDirectory(kind: ObjectSourceKind, object: {
    readonly type: string;
}, profile?: SourceTypeProfile): string;
export declare function objectSourceFilename(kind: ObjectSourceKind, object: {
    readonly id: string;
    readonly type: string;
}, format: "yaml" | "yml" | "json", profile?: SourceTypeProfile): string;
