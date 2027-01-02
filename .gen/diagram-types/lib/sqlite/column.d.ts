import { Schema } from "effect";
export interface ColumnConverter {
    readonly fromDB: (value: unknown) => unknown;
    readonly toDB: (value: unknown) => unknown;
}
/** sqlType and constraints are trusted schema SQL, never request parameters. */
export interface Column {
    readonly name: string;
    readonly sqlType: string;
    readonly constraints?: string;
    readonly converter?: ColumnConverter;
}
export declare const jsonObjectConverter: ColumnConverter;
export declare const jsonArrayConverter: ColumnConverter;
export declare const dateConverter: ColumnConverter;
export declare const booleanConverter: ColumnConverter;
export declare const identityConverter: ColumnConverter;
/** Retained spelling from the supplied abstraction. */
export declare const identityConvertor: ColumnConverter;
export declare function wrapConverter(converter: ColumnConverter, flags: {
    readonly optional: boolean;
    readonly nullable: boolean;
}): ColumnConverter;
type SyncSchema = Schema.ConstraintCodec<unknown, unknown, never, never>;
type StorageKind = "string" | "number" | "integer" | "boolean" | "json";
/** Public Effect schema APIs supply the JSON codec; no Zod internals or AST rewrites are needed. */
export declare function parseEffectType(schema: SyncSchema): {
    schema: SyncSchema;
    codec: Schema.toCodecJson<SyncSchema>;
    kind: StorageKind;
    flags: {
        optional: boolean;
        nullable: boolean;
    };
};
export declare function columnsFromEffect(schema: {
    readonly fields: Readonly<Record<string, SyncSchema>>;
}): Column[];
export declare function columnFromEffect(name: string, schema: SyncSchema): Column;
export {};
