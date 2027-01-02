import { type ModelingContext, type ModelingDocument, type ModelingNode, type ModelingProfile } from "./modeling-context.ts";
/** Transparent aliases may be followed for compatibility; opaque aliases keep their identity. */
export declare function resolvedDataType(ctx: ModelingContext, node: ModelingNode | undefined): ModelingNode | undefined;
export declare function dataTypeCompatibility(ctx: ModelingContext, left: ModelingNode | undefined, right: ModelingNode | undefined): "same" | "incompatible" | "unknown";
export declare function checkDataTypes(ctx: ModelingContext): void;
export declare function validateDataTypes(document: ModelingDocument, profile: ModelingProfile): import("./modeling-context.ts").ModelingDiagnostic[];
