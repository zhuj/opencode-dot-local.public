import { Schema } from "effect";
export declare const KnowledgeObservationSchema: Schema.String;
export declare const KnowledgeTargetSchema: Schema.Struct<{
    readonly type: Schema.String;
    readonly id: Schema.NonEmptyString;
    readonly instance: Schema.optionalKey<Schema.String>;
}>;
export declare const KnowledgeRelationSchema: Schema.Struct<{
    readonly target: Schema.Struct<{
        readonly type: Schema.String;
        readonly id: Schema.NonEmptyString;
        readonly instance: Schema.optionalKey<Schema.String>;
    }>;
    readonly relationType: Schema.String;
}>;
export declare const KnowledgeEntityIdentitySchema: Schema.Struct<{
    readonly name: Schema.String;
    readonly entityType: Schema.String;
    readonly instance: Schema.String;
}>;
/** Authored graph context; canonical domain fields and opaque metadata retain their owners. */
export declare const KnowledgeGraphSchema: Schema.Struct<{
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
}>;
export type KnowledgeGraph = typeof KnowledgeGraphSchema.Type;
export type KnowledgeTarget = typeof KnowledgeTargetSchema.Type;
export type KnowledgeRelation = typeof KnowledgeRelationSchema.Type;
