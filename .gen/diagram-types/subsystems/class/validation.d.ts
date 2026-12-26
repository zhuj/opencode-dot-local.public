import { type ModelingContext, type ModelingDocument, type ModelingProfile } from "../data-type/modeling-context.ts";
export declare function checkClasses(ctx: ModelingContext): void;
export declare function validateClasses(document: ModelingDocument, profile: ModelingProfile): import("../data-type/modeling-context.ts").ModelingDiagnostic[];
