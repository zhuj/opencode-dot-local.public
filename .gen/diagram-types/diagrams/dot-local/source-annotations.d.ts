import { z } from "zod";
import type { AssertionAnnotation } from "../../subsystems/semantics/contracts.ts";
import type { Diagnostic, FlexCard, ModelDocument, ObjectAttributes, ObjectMetadata, ObjectTags } from "../contracts.js";
/** Shared attributes never replace authoritative native fields or relation endpoints. */
export type SourceAnnotation = {
    id: string;
    kind: "edge";
    metadata?: ObjectMetadata;
    tags?: ObjectTags;
    flex?: FlexCard[];
    assertion?: AssertionAnnotation;
};
export declare const sourceAnnotationSchema: z.ZodObject<{
    id: z.ZodString;
    kind: z.ZodLiteral<"edge">;
    metadata: z.ZodOptional<z.ZodPipe<z.ZodUnknown, z.ZodTransform<ObjectMetadata, unknown>>>;
    tags: z.ZodOptional<z.ZodPipe<z.ZodUnknown, z.ZodTransform<ObjectTags, unknown>>>;
    flex: z.ZodOptional<z.ZodArray<z.ZodObject<{
        type: z.ZodString;
        schemaVersion: z.ZodOptional<z.ZodNumber>;
        card: z.ZodPipe<z.ZodUnknown, z.ZodTransform<ObjectMetadata, unknown>>;
        updatedAt: z.ZodOptional<z.ZodISODateTime>;
    }, z.core.$strict>>>;
    assertion: z.ZodOptional<z.ZodObject<{
        origin: z.ZodOptional<z.ZodEnum<{
            authored: "authored";
            imported: "imported";
            inferred: "inferred";
        }>>;
        reviewState: z.ZodOptional<z.ZodEnum<{
            accepted: "accepted";
            disputed: "disputed";
            proposed: "proposed";
            retracted: "retracted";
            superseded: "superseded";
        }>>;
        qualifiers: z.ZodOptional<z.ZodArray<z.ZodObject<{
            predicate: z.ZodString;
            value: z.ZodDiscriminatedUnion<[z.ZodObject<{
                kind: z.ZodLiteral<"reference">;
                reference: z.ZodString;
            }, z.core.$strict>, z.ZodObject<{
                kind: z.ZodLiteral<"literal">;
                value: z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean]>;
                datatype: z.ZodOptional<z.ZodString>;
                language: z.ZodOptional<z.ZodString>;
                unit: z.ZodOptional<z.ZodString>;
            }, z.core.$strict>, z.ZodObject<{
                kind: z.ZodLiteral<"unknown">;
            }, z.core.$strict>, z.ZodObject<{
                kind: z.ZodLiteral<"none">;
            }, z.core.$strict>], "kind">;
        }, z.core.$strict>>>;
        evidence: z.ZodOptional<z.ZodArray<z.ZodObject<{
            reference: z.ZodString;
            locator: z.ZodOptional<z.ZodString>;
            checksum: z.ZodOptional<z.ZodString>;
        }, z.core.$strict>>>;
        validFrom: z.ZodOptional<z.ZodString>;
        validUntil: z.ZodOptional<z.ZodString>;
        recordedAt: z.ZodOptional<z.ZodString>;
        attributedTo: z.ZodOptional<z.ZodString>;
        derivedFrom: z.ZodOptional<z.ZodArray<z.ZodString>>;
        rule: z.ZodOptional<z.ZodObject<{
            id: z.ZodString;
            version: z.ZodString;
        }, z.core.$strict>>;
        reason: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
}, z.core.$strict>;
export interface SourceAnnotationFile {
    readonly path: string;
    readonly data: unknown;
}
export interface ResolvedSourceAnnotation<File extends SourceAnnotationFile> {
    readonly annotation: SourceAnnotation;
    readonly primary: File;
    /** Equivalent historical copies can be removed only with their observed checksums. */
    readonly legacy: readonly File[];
}
/** Read compatibility never selects a winning version or merges stale declarations into canonical attributes. */
export declare function reconcileSourceAnnotations<File extends SourceAnnotationFile>(files: readonly File[]): ResolvedSourceAnnotation<File>[];
export declare function sourceAnnotationFor(kind: "node" | "edge", object: ObjectAttributes & {
    id: string;
    assertion?: AssertionAnnotation;
}): SourceAnnotation | undefined;
export declare function withoutSourceAnnotations(kind: "node" | "edge", object: (ObjectAttributes & {
    id: string;
    assertion?: AssertionAnnotation;
}) | undefined): unknown;
/** An unavailable native relation keeps its sidecar; registry edits cannot validate its type binding. */
export declare function orphanAnnotationFlexDiagnostics(before: ModelDocument, after: ModelDocument, annotations: readonly SourceAnnotation[]): Diagnostic[];
