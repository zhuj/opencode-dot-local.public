import { Schema } from "effect";
import type { ObjectFacade } from "../../lib/types.ts";
import { type ReadinessOptions } from "./readiness.ts";
export declare const ClaimRequestSchema: Schema.Struct<{
    readonly requestId: Schema.String;
    readonly id: Schema.NonEmptyString;
    readonly owner: Schema.String;
    readonly leaseSeconds: Schema.optionalKey<Schema.Int>;
}>;
export declare const RenewClaimRequestSchema: Schema.Struct<{
    readonly requestId: Schema.String;
    readonly id: Schema.NonEmptyString;
    readonly claimToken: Schema.String;
    readonly leaseSeconds: Schema.optionalKey<Schema.Int>;
}>;
export declare const ReleaseClaimRequestSchema: Schema.Struct<{
    readonly requestId: Schema.String;
    readonly id: Schema.NonEmptyString;
    readonly claimToken: Schema.String;
}>;
export declare function claimWork(facade: ObjectFacade, request: typeof ClaimRequestSchema.Type, options?: ReadinessOptions, signal?: AbortSignal): Promise<import("../../lib/mutation-types.ts").ObjectMutationResult>;
export declare function renewClaim(facade: ObjectFacade, request: typeof RenewClaimRequestSchema.Type, options?: ReadinessOptions, signal?: AbortSignal): Promise<import("../../lib/mutation-types.ts").ObjectMutationResult>;
export declare function releaseClaim(facade: ObjectFacade, request: typeof ReleaseClaimRequestSchema.Type, signal?: AbortSignal): Promise<import("../../lib/mutation-types.ts").ObjectMutationResult>;
