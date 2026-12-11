import { z } from "zod";
export declare const predicateIdSchema: z.ZodString;
export declare const assertionReferenceSchema: z.ZodString;
export declare const assertionValueSchema: z.ZodDiscriminatedUnion<[z.ZodObject<{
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
export declare const assertionAnnotationSchema: z.ZodObject<{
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
}, z.core.$strict>;
export declare const semanticAssertionSchema: z.ZodObject<{
    id: z.ZodString;
    subject: z.ZodString;
    predicate: z.ZodString;
    object: z.ZodDiscriminatedUnion<[z.ZodObject<{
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
    annotation: z.ZodOptional<z.ZodObject<{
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
export declare const semanticAssertionsSchema: z.ZodArray<z.ZodObject<{
    id: z.ZodString;
    subject: z.ZodString;
    predicate: z.ZodString;
    object: z.ZodDiscriminatedUnion<[z.ZodObject<{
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
    annotation: z.ZodOptional<z.ZodObject<{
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
}, z.core.$strict>>;
