export type * from "./contracts.js";
export { viewMembershipDecisionSchema, viewPlacementPolicySchema, viewReconciliationApplySchema, viewUpdatePolicySchema, } from "./schemas.js";
export { evolutionDigest, generationFingerprint, membershipFingerprint, resolveViewGeneration, semanticFingerprint, sourceRecipeStatus, } from "./state.js";
export declare const viewReconciliationRequestSchema: import("zod").ZodObject<{
    viewIds: import("zod").ZodArray<import("zod").ZodString>;
    expectedRevision: import("zod").ZodOptional<import("zod").ZodNumber>;
    expectedChecksum: import("zod").ZodOptional<import("zod").ZodString>;
    mode: import("zod").ZodOptional<import("zod").ZodEnum<{
        "add-only": "add-only";
        sync: "sync";
    }>>;
    placement: import("zod").ZodOptional<import("zod").ZodEnum<{
        "arrange-affected": "arrange-affected";
        "place-new": "place-new";
        preserve: "preserve";
        rebuild: "rebuild";
    }>>;
    decisions: import("zod").ZodOptional<import("zod").ZodPreprocess<import("zod").ZodRecord<import("zod").ZodString, import("zod").ZodObject<{
        keepEntityIds: import("zod").ZodOptional<import("zod").ZodArray<import("zod").ZodString>>;
        keepRelationshipIds: import("zod").ZodOptional<import("zod").ZodArray<import("zod").ZodString>>;
        excludeEntityIds: import("zod").ZodOptional<import("zod").ZodArray<import("zod").ZodString>>;
        excludeRelationshipIds: import("zod").ZodOptional<import("zod").ZodArray<import("zod").ZodString>>;
        unexcludeEntityIds: import("zod").ZodOptional<import("zod").ZodArray<import("zod").ZodString>>;
        unexcludeRelationshipIds: import("zod").ZodOptional<import("zod").ZodArray<import("zod").ZodString>>;
        removeIncidentManualEdges: import("zod").ZodOptional<import("zod").ZodBoolean>;
    }, import("zod/v4/core").$strict>>, unknown>>;
    sources: import("zod").ZodOptional<import("zod").ZodPreprocess<import("zod").ZodRecord<import("zod").ZodString, import("zod").ZodType<unknown, unknown, import("zod/v4/core").$ZodTypeInternals<unknown, unknown>>>, unknown>>;
}, import("zod/v4/core").$strict>;
