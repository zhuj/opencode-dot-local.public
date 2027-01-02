import { Schema } from "effect";
import type { ObjectFacade } from "../../lib/types.ts";
declare const itemSchema: Schema.Struct<{
    readonly requestId: Schema.String;
    readonly attribution: Schema.String;
    readonly conflicts: Schema.optionalKey<Schema.$Array<Schema.String>>;
    readonly target: Schema.Struct<{
        readonly type: Schema.String;
        readonly id: Schema.NonEmptyString;
        readonly mode: Schema.Literals<readonly ["create", "revise"]>;
        readonly expectedChecksum: Schema.optionalKey<Schema.String>;
        readonly object: Schema.$Record<Schema.String, Schema.Codec<Schema.Json, Schema.Json, never, never>>;
        readonly body: Schema.String;
    }>;
    readonly dependencies: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly type: Schema.String;
        readonly id: Schema.NonEmptyString;
        readonly checksum: Schema.String;
    }>>>;
}>;
export declare const IntentBatchSchema: Schema.Struct<{
    readonly workspaceId: Schema.String;
    readonly projectId: Schema.NonEmptyString;
    readonly projectChecksum: Schema.String;
    readonly items: Schema.$Array<Schema.Struct<{
        readonly requestId: Schema.String;
        readonly attribution: Schema.String;
        readonly conflicts: Schema.optionalKey<Schema.$Array<Schema.String>>;
        readonly target: Schema.Struct<{
            readonly type: Schema.String;
            readonly id: Schema.NonEmptyString;
            readonly mode: Schema.Literals<readonly ["create", "revise"]>;
            readonly expectedChecksum: Schema.optionalKey<Schema.String>;
            readonly object: Schema.$Record<Schema.String, Schema.Codec<Schema.Json, Schema.Json, never, never>>;
            readonly body: Schema.String;
        }>;
        readonly dependencies: Schema.optionalKey<Schema.$Array<Schema.Struct<{
            readonly type: Schema.String;
            readonly id: Schema.NonEmptyString;
            readonly checksum: Schema.String;
        }>>>;
    }>>;
}>;
export type IntentBatch = typeof IntentBatchSchema.Type;
export type IntentItem = typeof itemSchema.Type;
export type IntentScope = Omit<IntentBatch, "items">;
export interface Comparison {
    readonly facade: ObjectFacade;
    readonly scope: IntentScope;
    readonly item: IntentItem;
    readonly signal: AbortSignal;
}
/** Only direct ownership is sufficient for a routine write. No inference from prose or tags. */
export declare function compareIntent({ facade, scope, item, signal }: Comparison): Promise<{
    matched: {
        type: string;
        id: string;
        checksum: string;
    } | null;
    fields: string[];
    relations: string[];
    impact: {
        type: string;
        id: string;
        checksum: string;
    }[];
    bodyChanged: boolean;
    unchanged: boolean;
}>;
export {};
