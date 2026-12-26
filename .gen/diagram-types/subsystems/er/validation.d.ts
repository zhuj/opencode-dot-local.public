import { type ModelingContext, type ModelingDocument, type ModelingProfile } from "../data-type/modeling-context.ts";
export declare function checkEr(ctx: ModelingContext): void;
export declare function validateEr(document: ModelingDocument, profile: ModelingProfile): import("../data-type/modeling-context.ts").ModelingDiagnostic[];
