import { Schema } from "effect";
export declare const MemoryIDSchema: Schema.NonEmptyString;
export declare const MEMORY_CATEGORIES: readonly ["lessons", "approaches", "rules", "architecture", "decisions", "interfaces", "domain", "environment", "operations", "testing", "security", "investigations"];
export declare const MemoryCategorySchema: Schema.Literals<readonly ["lessons", "approaches", "rules", "architecture", "decisions", "interfaces", "domain", "environment", "operations", "testing", "security", "investigations"]>;
export declare const MemoryStatusSchema: Schema.Literals<readonly ["draft", "active", "superseded", "obsolete"]>;
export declare const MemoryConfidenceSchema: Schema.Literals<readonly ["low", "medium", "high", "verified"]>;
export declare function isCalendarDate(value: string): boolean;
export declare const MemoryDateSchema: Schema.String;
export declare const MemoryReviewAfterSchema: Schema.Union<readonly [Schema.Literal<"">, Schema.String]>;
export declare const MemoryRelationsSchema: Schema.Struct<{
    readonly buildsOn: Schema.$Array<Schema.NonEmptyString>;
    readonly supersedes: Schema.$Array<Schema.NonEmptyString>;
    readonly contradicts: Schema.$Array<Schema.NonEmptyString>;
    readonly relatedTo: Schema.$Array<Schema.NonEmptyString>;
    readonly implements: Schema.$Array<Schema.NonEmptyString>;
    readonly constrains: Schema.$Array<Schema.NonEmptyString>;
    readonly motivatedBy: Schema.$Array<Schema.NonEmptyString>;
    readonly validatedBy: Schema.$Array<Schema.NonEmptyString>;
}>;
/** Narrative category sections remain Markdown; optional assertions retain structured evidence. */
export declare const MemoryBaseSchema: Schema.Struct<{
    readonly name: Schema.String;
    readonly title: Schema.String;
    readonly description: Schema.String;
    readonly createdAt: Schema.Date;
    readonly updatedAt: Schema.Date;
    readonly retiredAt: Schema.NullOr<Schema.Date>;
    readonly archivedAt: Schema.optionalKey<Schema.NullOr<Schema.compose<Schema.DateFromString, Schema.String>>>;
    readonly deletedAt: Schema.optionalKey<Schema.NullOr<Schema.compose<Schema.DateFromString, Schema.String>>>;
    readonly tags: Schema.$Record<Schema.String, Schema.String>;
    readonly metadata: Schema.$Record<Schema.String, Schema.Any>;
    readonly fileBindings: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly root: Schema.Literal<"project">;
        readonly path: Schema.String;
        readonly role: Schema.Literals<readonly ["implementation", "test", "documentation"]>;
        readonly symbol: Schema.optionalKey<Schema.String>;
    }>>>;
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
    readonly reviews: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly id: Schema.String;
        readonly reviewedAt: Schema.String;
        readonly scope: Schema.$Array<Schema.String>;
        readonly limitations: Schema.$Array<Schema.String>;
        readonly workingTree: Schema.Literals<readonly ["clean", "dirty", "unknown"]>;
        readonly commit: Schema.optionalKey<Schema.String>;
    }>>>;
    readonly knowledgeGraph: Schema.optionalKey<Schema.Struct<{
        readonly observations: Schema.optionalKey<Schema.$Array<Schema.String>>;
        readonly relations: Schema.optionalKey<Schema.$Array<Schema.Struct<{
            readonly target: Schema.Struct<{
                readonly type: Schema.String;
                readonly id: Schema.NonEmptyString;
                readonly instance: Schema.optionalKey<Schema.String>;
            }>;
            readonly relationType: Schema.String;
        }>>>;
        readonly entity: Schema.optionalKey<Schema.Struct<{
            readonly name: Schema.String;
            readonly entityType: Schema.String;
            readonly instance: Schema.String;
        }>>;
    }>>;
    readonly flex: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly type: Schema.String;
        readonly schemaVersion: Schema.optionalKey<Schema.Int>;
        readonly card: Schema.$Record<Schema.String, Schema.Any>;
        readonly updatedAt: Schema.optionalKey<Schema.String>;
    }>>>;
    readonly id: Schema.NonEmptyString;
    readonly status: Schema.Literals<readonly ["draft", "active", "superseded", "obsolete"]>;
    readonly scope: Schema.$Array<Schema.String>;
    readonly labels: Schema.$Array<Schema.String>;
    readonly confidence: Schema.Literals<readonly ["low", "medium", "high", "verified"]>;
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
    readonly reviewAfter: Schema.optionalKey<Schema.Union<readonly [Schema.Literal<"">, Schema.String]>>;
    readonly relations: Schema.Struct<{
        readonly buildsOn: Schema.$Array<Schema.NonEmptyString>;
        readonly supersedes: Schema.$Array<Schema.NonEmptyString>;
        readonly contradicts: Schema.$Array<Schema.NonEmptyString>;
        readonly relatedTo: Schema.$Array<Schema.NonEmptyString>;
        readonly implements: Schema.$Array<Schema.NonEmptyString>;
        readonly constrains: Schema.$Array<Schema.NonEmptyString>;
        readonly motivatedBy: Schema.$Array<Schema.NonEmptyString>;
        readonly validatedBy: Schema.$Array<Schema.NonEmptyString>;
    }>;
}>;
export type MemoryCategory = typeof MemoryCategorySchema.Type;
export type MemoryStatus = typeof MemoryStatusSchema.Type;
export type MemoryConfidence = typeof MemoryConfidenceSchema.Type;
export type MemoryRelations = typeof MemoryRelationsSchema.Type;
