import { z } from "zod";
import type { EquivalenceChangeRequest, IdentityAliases, ObjectMergeRequest, ObjectMergeResolution } from "./contracts.js";
export declare const identityAliasesSchema: z.ZodType<IdentityAliases>;
export declare const objectMergeResolutionSchema: z.ZodType<ObjectMergeResolution>;
export declare const objectMergeRequestSchema: z.ZodType<ObjectMergeRequest>;
export declare const equivalenceChangeRequestSchema: z.ZodType<EquivalenceChangeRequest>;
