import { Schema } from "effect";
export declare const SemanticAssertionsSchema: Schema.$Array<Schema.Struct<{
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
}>>;
