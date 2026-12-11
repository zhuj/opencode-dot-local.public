import { Schema } from "effect";
export declare const UnitTestIDSchema: Schema.NonEmptyString;
export declare const ScenarioTestIDSchema: Schema.NonEmptyString;
export declare const AcceptanceTestIDSchema: Schema.NonEmptyString;
export declare const UnitTestSchema: Schema.Struct<{
    readonly id: Schema.NonEmptyString;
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
    readonly relations: Schema.Struct<{
        readonly partOf: Schema.NullOr<Schema.NonEmptyString>;
        readonly dependsOn: Schema.$Array<Schema.NonEmptyString>;
        readonly relatesTo: Schema.$Array<Schema.NonEmptyString>;
        readonly commitsTo: Schema.$Array<Schema.NonEmptyString>;
    }>;
}>;
export declare const ScenarioTestSchema: Schema.Struct<{
    readonly id: Schema.NonEmptyString;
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
    readonly relations: Schema.Struct<{
        readonly partOf: Schema.NullOr<Schema.NonEmptyString>;
        readonly dependsOn: Schema.$Array<Schema.NonEmptyString>;
        readonly relatesTo: Schema.$Array<Schema.NonEmptyString>;
        readonly commitsTo: Schema.$Array<Schema.NonEmptyString>;
    }>;
}>;
export declare const AcceptanceTestSchema: Schema.Struct<{
    readonly id: Schema.NonEmptyString;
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
    readonly relations: Schema.Struct<{
        readonly partOf: Schema.NullOr<Schema.NonEmptyString>;
        readonly dependsOn: Schema.$Array<Schema.NonEmptyString>;
        readonly commitsTo: Schema.$Array<Schema.NonEmptyString>;
    }>;
}>;
export type UnitTest = typeof UnitTestSchema.Type;
export type ScenarioTest = typeof ScenarioTestSchema.Type;
export type AcceptanceTest = typeof AcceptanceTestSchema.Type;
