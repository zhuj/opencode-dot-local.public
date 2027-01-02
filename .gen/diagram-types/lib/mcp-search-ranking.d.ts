import { Schema } from "effect";
export declare const RerankInput: Schema.optionalKey<Schema.Boolean>;
export declare const RerankScoreOutput: Schema.optionalKey<Schema.Finite>;
export declare const RerankingOutput: Schema.optionalKey<Schema.Struct<{
    readonly applied: Schema.Boolean;
    readonly candidates: Schema.Int;
}>>;
