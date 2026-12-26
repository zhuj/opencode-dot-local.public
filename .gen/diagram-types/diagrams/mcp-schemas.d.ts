import { Schema } from "effect";
import type { ModelSnapshot } from "./contracts.js";
export declare const identifier: Schema.String;
export declare const viewId: Schema.Union<readonly [Schema.Literal<"@all">, Schema.String]>;
export declare const typeId: Schema.String;
export declare const text: Schema.String;
export declare const model: {
    modelId: Schema.String;
};
export declare const empty: Schema.$Record<Schema.String, Schema.Never>;
export declare const checksum: Schema.String;
export declare const revision: {
    modelId: Schema.String;
    revision: Schema.Int;
    checksum: Schema.String;
};
export declare const expectedRevision: {
    expectedRevision: Schema.Int;
    expectedChecksum: Schema.String;
};
export declare const paging: (maximum?: number) => {
    offset: Schema.optionalKey<Schema.Int>;
    limit: Schema.optionalKey<Schema.Int>;
};
export declare const pagination: {
    offset: Schema.Int;
    limit: Schema.Int;
    total: Schema.Int;
    nextOffset: Schema.NullOr<Schema.Int>;
};
export declare const record: Schema.$Record<Schema.String, Schema.Unknown>;
export declare const records: Schema.$Array<Schema.$Record<Schema.String, Schema.Unknown>>;
export declare const diagnostics: Schema.$Array<Schema.Struct<{
    readonly code: Schema.String;
    readonly message: Schema.String;
    readonly severity: Schema.Literals<readonly ["error", "warning", "info"]>;
    readonly elementIds: Schema.$Array<Schema.String>;
}>>;
export declare const snapshot: Schema.Struct<{
    readonly document: Schema.$Record<Schema.String, Schema.Unknown>;
    readonly checksum: Schema.String;
    readonly projectionEpoch: Schema.optionalKey<Schema.String>;
    readonly projectionGeneration: Schema.optionalKey<Schema.Int>;
    readonly persistence: Schema.optionalKey<Schema.Struct<{
        readonly source: Schema.Literal<"committed">;
        readonly index: Schema.Literals<readonly ["fresh", "pending"]>;
        readonly error: Schema.optionalKey<Schema.String>;
    }>>;
}>;
export declare function revisionOf({ document, checksum }: ModelSnapshot): {
    modelId: string;
    revision: number;
    checksum: string;
};
export declare function pageInfo(total: number, offset: number, limit: number): {
    offset: number;
    limit: number;
    total: number;
    nextOffset: number | null;
};
