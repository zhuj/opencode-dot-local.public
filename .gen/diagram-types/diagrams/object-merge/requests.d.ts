import { z } from "zod";
export declare const objectMergePlanIdSchema: z.ZodString;
export declare const objectMergeRequestIdSchema: z.ZodString;
export declare const objectMergeMemberIdSchema: z.ZodString;
export declare const objectMergeApplyRequestSchema: z.ZodObject<{
    planId: z.ZodString;
    requestId: z.ZodString;
}, z.core.$strict>;
export declare const equivalenceListRequestSchema: z.ZodObject<{
    includeSingletons: z.ZodOptional<z.ZodBoolean>;
    offset: z.ZodDefault<z.ZodNumber>;
    limit: z.ZodDefault<z.ZodNumber>;
}, z.core.$strict>;
export declare const objectMergePlanPageSchema: z.ZodObject<{
    section: z.ZodDefault<z.ZodEnum<{
        affectedViews: "affectedViews";
        aliases: "aliases";
        changes: "changes";
        conflicts: "conflicts";
        json: "json";
        mergeGroups: "mergeGroups";
        nativeChanges: "nativeChanges";
        nodeChanges: "nodeChanges";
        peerChanges: "peerChanges";
        relationshipChanges: "relationshipChanges";
        resultingEntityIds: "resultingEntityIds";
        retainedViewChanges: "retainedViewChanges";
        summary: "summary";
    }>>;
    offset: z.ZodDefault<z.ZodNumber>;
    limit: z.ZodDefault<z.ZodNumber>;
}, z.core.$strict>;
export type ObjectMergeApplyRequest = z.infer<typeof objectMergeApplyRequestSchema>;
export type EquivalenceListRequest = z.input<typeof equivalenceListRequestSchema>;
export type ObjectMergePlanPageRequest = z.input<typeof objectMergePlanPageSchema>;
