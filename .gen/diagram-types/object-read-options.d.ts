import type { StandardSchemaWithJSON } from "@modelcontextprotocol/server";
import { Schema } from "effect";
import type { SourceList, SourceObject } from "#diagram/dot-local/storage-contracts.js";
import type { ObjectListContinuation, ReadObject } from "./lib/types.ts";
export declare const completeVisibleNativeRead: {
    readonly nativeRead: "complete-visible";
};
export declare const objectReadOptions: {
    format: Schema.optionalKey<Schema.Literals<readonly ["normalized"]>>;
    fields: Schema.optionalKey<Schema.$Array<Schema.String>>;
    includeBody: Schema.optionalKey<Schema.Boolean>;
};
export interface ObjectReadOptions {
    readonly format?: "normalized";
    readonly fields?: readonly string[];
    readonly includeBody?: boolean;
}
export declare function usesReadOptions(input: unknown): boolean;
/** Keep the existing input repair/validation boundary; do not echo rejected read arguments. */
export declare function readInput<A>(schema: StandardSchemaWithJSON<Schema.Json, A>, redact?: (input: unknown) => boolean): StandardSchemaWithJSON<Schema.Json, A>;
export declare function readFailure(error: unknown, { index, offsetPagination }?: {
    index?: number;
    offsetPagination?: boolean;
}): never;
interface ReadWarning {
    readonly code: "PARTIAL_SOURCE" | "UNVERIFIED_IDENTITY" | "INCOMPLETE_SOURCE_LIST";
}
type ReadEnvelope<T> = {
    readonly data: T;
    readonly meta: Readonly<Record<string, unknown>>;
    readonly warnings: readonly ReadWarning[];
    readonly next: readonly ObjectListContinuation[];
};
interface ReadScope {
    readonly storageId?: string;
    readonly reference?: string;
}
interface ReadSource extends ReadScope {
    readonly type: string;
    readonly id: string;
    readonly path: string;
    readonly checksum: string;
    readonly partial: boolean;
    readonly body?: string;
    readonly entityId?: string;
    readonly identity?: Extract<ReadObject, {
        partial: true;
    }>["identity"];
    readonly assurance?: Pick<NonNullable<ReadObject["assurance"]>, "complete" | "identity">;
}
/** Format the already-authorized source. A field graph is compiled once per request. */
export declare function createObjectReadView({ fields, format, includeBody }: ObjectReadOptions): {
    normalized: boolean;
    legacy: <S extends {
        readonly object: unknown;
    }>(source: S) => S;
    entry: (object: Record<string, unknown>, source: ReadSource) => ReadEnvelope<Record<string, unknown>>;
    collection: <T>(objects: readonly T[], meta: Record<string, unknown>, next?: readonly ObjectListContinuation[]) => {
        projection?: undefined;
        objects: readonly T[];
        data?: undefined;
        meta?: undefined;
        warnings?: undefined;
        next?: undefined;
    } | {
        projection: {
            fields: readonly string[];
        };
        objects: readonly T[];
        data?: undefined;
        meta?: undefined;
        warnings?: undefined;
        next?: undefined;
    } | {
        data: readonly T[];
        meta: {
            projection?: undefined;
        } | {
            projection: {
                fields: readonly string[];
            };
        };
        warnings: readonly ReadWarning[];
        next: readonly ObjectListContinuation[];
    };
    canonical: (source: SourceObject, scope: ReadScope, legacyBody: boolean) => ReadEnvelope<Record<string, unknown>> | {
        type: string;
        id: string;
        entityId: string;
        object: Record<string, unknown>;
        path: string;
        checksum: string;
        partial: boolean;
        issues?: readonly {
            code: string;
            message: string;
        }[];
    };
    canonicalList: ({ objects, ...meta }: SourceList & {
        storageId: string;
    }, legacyBody: boolean) => {
        projection?: undefined;
        objects: readonly (ReadEnvelope<Record<string, unknown>> | {
            type: string;
            id: string;
            entityId: string;
            object: Record<string, unknown>;
            path: string;
            checksum: string;
            partial: boolean;
            issues?: readonly {
                code: string;
                message: string;
            }[];
        })[];
        data?: undefined;
        meta?: undefined;
        warnings?: undefined;
        next?: undefined;
    } | {
        projection: {
            fields: readonly string[];
        };
        objects: readonly (ReadEnvelope<Record<string, unknown>> | {
            type: string;
            id: string;
            entityId: string;
            object: Record<string, unknown>;
            path: string;
            checksum: string;
            partial: boolean;
            issues?: readonly {
                code: string;
                message: string;
            }[];
        })[];
        data?: undefined;
        meta?: undefined;
        warnings?: undefined;
        next?: undefined;
    } | {
        data: readonly (ReadEnvelope<Record<string, unknown>> | {
            type: string;
            id: string;
            entityId: string;
            object: Record<string, unknown>;
            path: string;
            checksum: string;
            partial: boolean;
            issues?: readonly {
                code: string;
                message: string;
            }[];
        })[];
        meta: {
            projection?: undefined;
        } | {
            projection: {
                fields: readonly string[];
            };
        };
        warnings: readonly ReadWarning[];
        next: readonly ObjectListContinuation[];
    };
    wantsBody: (legacyBody: boolean) => boolean;
};
export {};
