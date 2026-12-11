import { Schema } from "effect";
import type { ObjectFacade } from "../../lib/types.ts";
export declare const HistoryMutationRequestSchema: Schema.Struct<{
    readonly requestId: Schema.String;
    readonly type: Schema.String;
    readonly id: Schema.NonEmptyString;
    readonly field: Schema.Literals<readonly ["checkpoints", "evidences", "reviews"]>;
    readonly operation: Schema.Literals<readonly ["append", "update"]>;
    readonly entry: Schema.$Record<Schema.String, Schema.Codec<Schema.Json, Schema.Json, never, never>>;
    readonly expectedEntryChecksum: Schema.optionalKey<Schema.String>;
    readonly expectedChecksum: Schema.optionalKey<Schema.String>;
    readonly claimToken: Schema.optionalKey<Schema.String>;
}>;
export type HistoryMutationRequest = typeof HistoryMutationRequestSchema.Type;
/** Appends rebase inside the supported writer lock; entry edits compare the exact previous entry. */
export declare function mutateHistory(facade: ObjectFacade, request: HistoryMutationRequest, signal?: AbortSignal): Promise<import("../../lib/mutation-types.ts").ObjectMutationResult>;
