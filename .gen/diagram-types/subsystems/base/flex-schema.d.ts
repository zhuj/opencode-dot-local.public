import { Schema } from "effect";
/** Native cards follow their owning record; model registries validate their payloads. */
export declare const NativeFlexCardSchema: Schema.Struct<{
    readonly type: Schema.String;
    readonly schemaVersion: Schema.optionalKey<Schema.Int>;
    readonly card: Schema.$Record<Schema.String, Schema.Any>;
    readonly updatedAt: Schema.optionalKey<Schema.String>;
}>;
export declare const NativeFlexCardsSchema: Schema.$Array<Schema.Struct<{
    readonly type: Schema.String;
    readonly schemaVersion: Schema.optionalKey<Schema.Int>;
    readonly card: Schema.$Record<Schema.String, Schema.Any>;
    readonly updatedAt: Schema.optionalKey<Schema.String>;
}>>;
