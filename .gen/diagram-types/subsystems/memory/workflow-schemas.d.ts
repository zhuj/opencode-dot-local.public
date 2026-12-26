import { Schema } from "effect";
export declare const meaningfulText: Schema.String;
export declare const workflowScanFields: {
    maxScan: Schema.optionalKey<Schema.Int>;
    offset: Schema.optionalKey<Schema.Int>;
};
export declare const RememberMemorySchema: Schema.Struct<{
    readonly description: Schema.optionalKey<Schema.String>;
    readonly category: Schema.optionalKey<Schema.Literals<readonly ["lessons", "approaches", "rules", "architecture", "decisions", "interfaces", "domain", "environment", "operations", "testing", "security", "investigations"]>>;
    readonly status: Schema.optionalKey<Schema.Literals<readonly ["draft", "active", "superseded", "obsolete"]>>;
    readonly confidence: Schema.optionalKey<Schema.Literals<readonly ["low", "medium", "high", "verified"]>>;
    readonly scope: Schema.optionalKey<Schema.$Array<Schema.String>>;
    readonly labels: Schema.optionalKey<Schema.$Array<Schema.String>>;
    readonly reviewAfter: Schema.optionalKey<Schema.Union<readonly [Schema.Literal<"">, Schema.String]>>;
    readonly evidences: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly id: Schema.String;
        readonly kind: Schema.Literals<readonly ["source", "test-result", "owner-decision", "documentation"]>;
        readonly source: Schema.Struct<{
            readonly root: Schema.Literal<"project">;
            readonly path: Schema.String;
            readonly locator: Schema.optionalKey<Schema.String>;
        }>;
        readonly description: Schema.String;
        readonly recordedAt: Schema.optionalKey<Schema.String>;
    }>>>;
    readonly assertions: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly id: Schema.String;
        readonly subject: Schema.String;
        readonly predicate: Schema.String;
        readonly object: Schema.Union<readonly [Schema.Struct<{
            readonly kind: Schema.Literal<"reference">;
            readonly reference: Schema.String;
        }>, Schema.Struct<{
            readonly kind: Schema.Literal<"literal">;
            readonly value: Schema.Union<readonly [Schema.String, Schema.Number, Schema.Boolean]>;
            readonly datatype: Schema.optionalKey<Schema.String>;
            readonly language: Schema.optionalKey<Schema.String>;
            readonly unit: Schema.optionalKey<Schema.String>;
        }>, Schema.Struct<{
            readonly kind: Schema.Literal<"unknown">;
        }>, Schema.Struct<{
            readonly kind: Schema.Literal<"none">;
        }>]>;
        readonly annotation: Schema.optionalKey<Schema.Struct<{
            readonly origin: Schema.optionalKey<Schema.Literals<readonly ["authored", "imported", "inferred"]>>;
            readonly reviewState: Schema.optionalKey<Schema.Literals<readonly ["proposed", "accepted", "disputed", "superseded", "retracted"]>>;
            readonly qualifiers: Schema.optionalKey<Schema.$Array<Schema.Struct<{
                readonly predicate: Schema.String;
                readonly value: Schema.Union<readonly [Schema.Struct<{
                    readonly kind: Schema.Literal<"reference">;
                    readonly reference: Schema.String;
                }>, Schema.Struct<{
                    readonly kind: Schema.Literal<"literal">;
                    readonly value: Schema.Union<readonly [Schema.String, Schema.Number, Schema.Boolean]>;
                    readonly datatype: Schema.optionalKey<Schema.String>;
                    readonly language: Schema.optionalKey<Schema.String>;
                    readonly unit: Schema.optionalKey<Schema.String>;
                }>, Schema.Struct<{
                    readonly kind: Schema.Literal<"unknown">;
                }>, Schema.Struct<{
                    readonly kind: Schema.Literal<"none">;
                }>]>;
            }>>>;
            readonly evidence: Schema.optionalKey<Schema.$Array<Schema.Struct<{
                readonly reference: Schema.String;
                readonly locator: Schema.optionalKey<Schema.String>;
                readonly checksum: Schema.optionalKey<Schema.String>;
            }>>>;
            readonly validFrom: Schema.optionalKey<Schema.String>;
            readonly validUntil: Schema.optionalKey<Schema.String>;
            readonly recordedAt: Schema.optionalKey<Schema.String>;
            readonly attributedTo: Schema.optionalKey<Schema.String>;
            readonly derivedFrom: Schema.optionalKey<Schema.$Array<Schema.String>>;
            readonly rule: Schema.optionalKey<Schema.Struct<{
                readonly id: Schema.String;
                readonly version: Schema.String;
            }>>;
            readonly reason: Schema.optionalKey<Schema.String>;
        }>>;
    }>>>;
    readonly name: Schema.optionalKey<Schema.String>;
    readonly title: Schema.String;
    readonly body: Schema.String;
    readonly relations: Schema.optionalKey<Schema.Struct<{
        readonly buildsOn: Schema.$Array<Schema.NonEmptyString>;
        readonly supersedes: Schema.$Array<Schema.NonEmptyString>;
        readonly contradicts: Schema.$Array<Schema.NonEmptyString>;
        readonly relatedTo: Schema.$Array<Schema.NonEmptyString>;
        readonly implements: Schema.$Array<Schema.NonEmptyString>;
        readonly constrains: Schema.$Array<Schema.NonEmptyString>;
        readonly motivatedBy: Schema.$Array<Schema.NonEmptyString>;
        readonly validatedBy: Schema.$Array<Schema.NonEmptyString>;
    }>>;
}>;
export declare const ReviseMemorySchema: Schema.Struct<{
    readonly id: Schema.NonEmptyString;
    readonly expectedChecksum: Schema.NonEmptyString;
    readonly changes: Schema.optionalKey<Schema.Struct<{
        readonly title: Schema.optionalKey<Schema.String>;
        readonly description: Schema.optionalKey<Schema.String>;
        readonly category: Schema.optionalKey<Schema.Literals<readonly ["lessons", "approaches", "rules", "architecture", "decisions", "interfaces", "domain", "environment", "operations", "testing", "security", "investigations"]>>;
        readonly status: Schema.optionalKey<Schema.Literals<readonly ["draft", "active", "superseded", "obsolete"]>>;
        readonly confidence: Schema.optionalKey<Schema.Literals<readonly ["low", "medium", "high", "verified"]>>;
        readonly scope: Schema.optionalKey<Schema.$Array<Schema.String>>;
        readonly labels: Schema.optionalKey<Schema.$Array<Schema.String>>;
        readonly reviewAfter: Schema.optionalKey<Schema.Union<readonly [Schema.Literal<"">, Schema.String]>>;
        readonly evidences: Schema.optionalKey<Schema.$Array<Schema.Struct<{
            readonly id: Schema.String;
            readonly kind: Schema.Literals<readonly ["source", "test-result", "owner-decision", "documentation"]>;
            readonly source: Schema.Struct<{
                readonly root: Schema.Literal<"project">;
                readonly path: Schema.String;
                readonly locator: Schema.optionalKey<Schema.String>;
            }>;
            readonly description: Schema.String;
            readonly recordedAt: Schema.optionalKey<Schema.String>;
        }>>>;
        readonly assertions: Schema.optionalKey<Schema.$Array<Schema.Struct<{
            readonly id: Schema.String;
            readonly subject: Schema.String;
            readonly predicate: Schema.String;
            readonly object: Schema.Union<readonly [Schema.Struct<{
                readonly kind: Schema.Literal<"reference">;
                readonly reference: Schema.String;
            }>, Schema.Struct<{
                readonly kind: Schema.Literal<"literal">;
                readonly value: Schema.Union<readonly [Schema.String, Schema.Number, Schema.Boolean]>;
                readonly datatype: Schema.optionalKey<Schema.String>;
                readonly language: Schema.optionalKey<Schema.String>;
                readonly unit: Schema.optionalKey<Schema.String>;
            }>, Schema.Struct<{
                readonly kind: Schema.Literal<"unknown">;
            }>, Schema.Struct<{
                readonly kind: Schema.Literal<"none">;
            }>]>;
            readonly annotation: Schema.optionalKey<Schema.Struct<{
                readonly origin: Schema.optionalKey<Schema.Literals<readonly ["authored", "imported", "inferred"]>>;
                readonly reviewState: Schema.optionalKey<Schema.Literals<readonly ["proposed", "accepted", "disputed", "superseded", "retracted"]>>;
                readonly qualifiers: Schema.optionalKey<Schema.$Array<Schema.Struct<{
                    readonly predicate: Schema.String;
                    readonly value: Schema.Union<readonly [Schema.Struct<{
                        readonly kind: Schema.Literal<"reference">;
                        readonly reference: Schema.String;
                    }>, Schema.Struct<{
                        readonly kind: Schema.Literal<"literal">;
                        readonly value: Schema.Union<readonly [Schema.String, Schema.Number, Schema.Boolean]>;
                        readonly datatype: Schema.optionalKey<Schema.String>;
                        readonly language: Schema.optionalKey<Schema.String>;
                        readonly unit: Schema.optionalKey<Schema.String>;
                    }>, Schema.Struct<{
                        readonly kind: Schema.Literal<"unknown">;
                    }>, Schema.Struct<{
                        readonly kind: Schema.Literal<"none">;
                    }>]>;
                }>>>;
                readonly evidence: Schema.optionalKey<Schema.$Array<Schema.Struct<{
                    readonly reference: Schema.String;
                    readonly locator: Schema.optionalKey<Schema.String>;
                    readonly checksum: Schema.optionalKey<Schema.String>;
                }>>>;
                readonly validFrom: Schema.optionalKey<Schema.String>;
                readonly validUntil: Schema.optionalKey<Schema.String>;
                readonly recordedAt: Schema.optionalKey<Schema.String>;
                readonly attributedTo: Schema.optionalKey<Schema.String>;
                readonly derivedFrom: Schema.optionalKey<Schema.$Array<Schema.String>>;
                readonly rule: Schema.optionalKey<Schema.Struct<{
                    readonly id: Schema.String;
                    readonly version: Schema.String;
                }>>;
                readonly reason: Schema.optionalKey<Schema.String>;
            }>>;
        }>>>;
        readonly relations: Schema.optionalKey<Schema.Struct<{
            readonly buildsOn: Schema.optionalKey<Schema.$Array<Schema.NonEmptyString>>;
            readonly supersedes: Schema.optionalKey<Schema.$Array<Schema.NonEmptyString>>;
            readonly contradicts: Schema.optionalKey<Schema.$Array<Schema.NonEmptyString>>;
            readonly relatedTo: Schema.optionalKey<Schema.$Array<Schema.NonEmptyString>>;
            readonly implements: Schema.optionalKey<Schema.$Array<Schema.NonEmptyString>>;
            readonly constrains: Schema.optionalKey<Schema.$Array<Schema.NonEmptyString>>;
            readonly motivatedBy: Schema.optionalKey<Schema.$Array<Schema.NonEmptyString>>;
            readonly validatedBy: Schema.optionalKey<Schema.$Array<Schema.NonEmptyString>>;
        }>>;
    }>>;
    readonly body: Schema.optionalKey<Schema.String>;
}>;
export declare const RecallMemorySchema: Schema.Struct<{
    readonly maxScan: Schema.optionalKey<Schema.Int>;
    readonly offset: Schema.optionalKey<Schema.Int>;
    readonly query: Schema.String;
    readonly category: Schema.optionalKey<Schema.Literals<readonly ["lessons", "approaches", "rules", "architecture", "decisions", "interfaces", "domain", "environment", "operations", "testing", "security", "investigations"]>>;
    readonly status: Schema.optionalKey<Schema.Literals<readonly ["draft", "active", "superseded", "obsolete"]>>;
    readonly label: Schema.optionalKey<Schema.String>;
    readonly includeRetired: Schema.optionalKey<Schema.Boolean>;
    readonly limit: Schema.optionalKey<Schema.Int>;
    readonly maxChars: Schema.optionalKey<Schema.Int>;
}>;
export declare const ReviewMemorySchema: Schema.Struct<{
    readonly maxScan: Schema.optionalKey<Schema.Int>;
    readonly offset: Schema.optionalKey<Schema.Int>;
    readonly asOf: Schema.optionalKey<Schema.String>;
    readonly limit: Schema.optionalKey<Schema.Int>;
    readonly maxEdges: Schema.optionalKey<Schema.Int>;
}>;
export type RememberMemory = typeof RememberMemorySchema.Type;
export type ReviseMemory = typeof ReviseMemorySchema.Type;
export type RecallMemory = typeof RecallMemorySchema.Type;
export type ReviewMemory = typeof ReviewMemorySchema.Type;
