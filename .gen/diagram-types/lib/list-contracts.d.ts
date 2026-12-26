import { Schema } from "effect";
export declare const ListCursorSchema: Schema.String;
export declare const ListContinuationSchema: Schema.Struct<{
    readonly offset: Schema.Int;
    readonly cursor: Schema.optionalKey<Schema.String>;
}>;
export declare const ListObservationSchema: Schema.Struct<{
    readonly observedAt: Schema.String;
    readonly includeBody: Schema.optionalKey<Schema.Boolean>;
    readonly consistency: Schema.Literal<"non-transactional-source-observation">;
    readonly reused: Schema.Boolean;
    readonly retention: Schema.Literals<readonly ["retained", "not-needed", "item-limit", "byte-limit"]>;
    readonly snapshotId: Schema.optionalKey<Schema.String>;
    readonly expiresAt: Schema.optionalKey<Schema.String>;
}>;
export declare const ListPageSchema: Schema.Struct<{
    readonly offset: Schema.Int;
    readonly limit: Schema.Int;
    readonly hasMore: Schema.Boolean;
}>;
