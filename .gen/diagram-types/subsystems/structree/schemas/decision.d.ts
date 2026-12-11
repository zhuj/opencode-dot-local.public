import { Schema } from "effect";
export declare const DecisionStatusSchema: Schema.Literals<readonly ["proposed", "accepted", "rejected", "superseded", "withdrawn"]>;
export declare const ObjectDecisionSchema: Schema.Struct<{
    readonly status: Schema.Literals<readonly ["proposed", "accepted", "rejected", "superseded", "withdrawn"]>;
    readonly decidedAt: Schema.optionalKey<Schema.String>;
    readonly source: Schema.optionalKey<Schema.Struct<{
        readonly root: Schema.Literal<"project">;
        readonly path: Schema.String;
        readonly locator: Schema.optionalKey<Schema.String>;
    }>>;
}>;
export declare const ADRObjectFieldsSchema: Schema.Struct<{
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
    readonly decision: Schema.optionalKey<Schema.Struct<{
        readonly status: Schema.Literals<readonly ["proposed", "accepted", "rejected", "superseded", "withdrawn"]>;
        readonly decidedAt: Schema.optionalKey<Schema.String>;
        readonly source: Schema.optionalKey<Schema.Struct<{
            readonly root: Schema.Literal<"project">;
            readonly path: Schema.String;
            readonly locator: Schema.optionalKey<Schema.String>;
        }>>;
    }>>;
}>;
