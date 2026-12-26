import { type ModelingContext, type ModelingDocument, type ModelingProfile } from "../data-type/modeling-context.ts";
export declare function checkUseCase(ctx: ModelingContext): void;
export declare function validateUseCase(document: ModelingDocument, profile: ModelingProfile): import("../data-type/modeling-context.ts").ModelingDiagnostic[];
