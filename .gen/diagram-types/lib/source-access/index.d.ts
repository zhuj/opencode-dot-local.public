import { type SourceAccess, type SourceAccessOptions } from "./types.ts";
export type { CapabilityReadiness, SourceAccess, SourceAccessOptions, SourceIdentityAssurance, SourceReadObject, SourceRetryCode, SourceRetryReport, } from "./types.ts";
export declare function createSourceAccess(options: SourceAccessOptions): Promise<SourceAccess>;
