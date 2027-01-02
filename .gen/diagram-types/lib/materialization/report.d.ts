import type { CallToolResult } from "@modelcontextprotocol/server";
import type { MaterializationResult, ValidationResult } from "./types.ts";
export declare const REPORT_BYTES_DEFAULT = 32768;
export declare const REPORT_BYTES_MIN = 4096;
export declare const REPORT_BYTES_MAX = 262144;
export interface ValidationReportRequest {
    readonly invalidAsData?: boolean;
    readonly inventory?: boolean;
    readonly includeBody?: boolean;
    readonly offset?: number;
    readonly limit?: number;
    readonly diagnosticOffset?: number;
    readonly diagnosticLimit?: number;
    readonly driftOffset?: number;
    readonly driftLimit?: number;
    readonly maxBytes?: number;
    readonly expectedRevision?: string;
}
/** Validate before invoking a materializer so malformed paging cannot publish anything. */
export declare function assertReportRequest(request: ValidationReportRequest, publishing?: boolean): void;
/** Hash observations, including partial-source checksums and findings, without serializing bodies again. */
export declare function validationReportRevision(result: ValidationResult | MaterializationResult): string;
/** Bounds the complete serialized tool result, including both copies of its JSON report. */
export declare function validationReport(result: ValidationResult | MaterializationResult, request: ValidationReportRequest | undefined, observation: {
    readonly observedAt: string;
    readonly registeredTypes: number;
    readonly materializationMode?: "check" | "publish";
}): CallToolResult;
