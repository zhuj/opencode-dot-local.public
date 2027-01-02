import { z } from "zod";
import type { ViewGenerationState } from "./contracts.js";
export declare const viewUpdatePolicySchema: z.ZodEnum<{
    automatic: "automatic";
    "legacy-on-open": "legacy-on-open";
    manual: "manual";
    review: "review";
}>;
export declare const viewPlacementPolicySchema: z.ZodEnum<{
    "place-new": "place-new";
    "review-affected": "review-affected";
    "review-full": "review-full";
}>;
export declare const viewRecipeSchema: z.ZodObject<{
    id: z.ZodString;
    version: z.ZodNumber;
    parameters: z.ZodPreprocess<z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodArray<z.ZodString>, z.ZodNull]>>, unknown>;
    nodeTypeIds: z.ZodArray<z.ZodString>;
    edgeTypeIds: z.ZodArray<z.ZodString>;
    queryDigest: z.ZodOptional<z.ZodString>;
}, z.core.$strict>;
export declare const viewMembershipDecisionSchema: z.ZodObject<{
    keepEntityIds: z.ZodOptional<z.ZodArray<z.ZodString>>;
    keepRelationshipIds: z.ZodOptional<z.ZodArray<z.ZodString>>;
    excludeEntityIds: z.ZodOptional<z.ZodArray<z.ZodString>>;
    excludeRelationshipIds: z.ZodOptional<z.ZodArray<z.ZodString>>;
    unexcludeEntityIds: z.ZodOptional<z.ZodArray<z.ZodString>>;
    unexcludeRelationshipIds: z.ZodOptional<z.ZodArray<z.ZodString>>;
    removeIncidentManualEdges: z.ZodOptional<z.ZodBoolean>;
}, z.core.$strict>;
export declare const viewSourceResultSchema: z.ZodObject<{
    sourceId: z.ZodString;
    entityIds: z.ZodArray<z.ZodString>;
    relationshipIds: z.ZodArray<z.ZodString>;
    contextEntityIds: z.ZodOptional<z.ZodArray<z.ZodString>>;
}, z.core.$strict>;
/** Reuses the existing strict occurrence/hint schemas without a runtime domain import cycle. */
export declare function createViewGenerationSchema(node: z.ZodType, edge: z.ZodType, hint: z.ZodType, sources: z.ZodType): z.ZodType<ViewGenerationState>;
export declare function createViewReconciliationRequestSchema(sources: z.ZodType): z.ZodObject<{
    viewIds: z.ZodArray<z.ZodString>;
    expectedRevision: z.ZodOptional<z.ZodNumber>;
    expectedChecksum: z.ZodOptional<z.ZodString>;
    mode: z.ZodOptional<z.ZodEnum<{
        "add-only": "add-only";
        sync: "sync";
    }>>;
    placement: z.ZodOptional<z.ZodEnum<{
        "arrange-affected": "arrange-affected";
        "place-new": "place-new";
        preserve: "preserve";
        rebuild: "rebuild";
    }>>;
    decisions: z.ZodOptional<z.ZodPreprocess<z.ZodRecord<z.ZodString, z.ZodObject<{
        keepEntityIds: z.ZodOptional<z.ZodArray<z.ZodString>>;
        keepRelationshipIds: z.ZodOptional<z.ZodArray<z.ZodString>>;
        excludeEntityIds: z.ZodOptional<z.ZodArray<z.ZodString>>;
        excludeRelationshipIds: z.ZodOptional<z.ZodArray<z.ZodString>>;
        unexcludeEntityIds: z.ZodOptional<z.ZodArray<z.ZodString>>;
        unexcludeRelationshipIds: z.ZodOptional<z.ZodArray<z.ZodString>>;
        removeIncidentManualEdges: z.ZodOptional<z.ZodBoolean>;
    }, z.core.$strict>>, unknown>>;
    sources: z.ZodOptional<z.ZodPreprocess<z.ZodRecord<z.ZodString, z.ZodType<unknown, unknown, z.core.$ZodTypeInternals<unknown, unknown>>>, unknown>>;
}, z.core.$strict>;
export declare const viewReconciliationApplySchema: z.ZodObject<{
    planId: z.ZodString;
    requestId: z.ZodString;
    viewIds: z.ZodOptional<z.ZodArray<z.ZodString>>;
}, z.core.$strict>;
