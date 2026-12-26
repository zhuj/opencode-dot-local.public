import type { ReadObject } from "../../lib/types.ts";
import { type WorkItem } from "./schemas.ts";
export declare const sha256Hex: (value: string) => string;
export declare const isRecord: (value: unknown) => value is Record<string, unknown>;
/**
 * Native stored-record conversion: legacy `relations.dependsOn: string[]`
 * becomes typed FS dependencies. Diagram-artifact conversion is a later
 * phase; candidates carry a `kind` so that phase can extend this same
 * preview/apply skeleton without changing the selection protocol.
 */
export interface ProgressDependencyConversionCandidate {
    readonly id: string;
    readonly kind: "native-work-item-dependencies";
    readonly type: "work_item";
    readonly recordId: string;
    readonly path: string;
    readonly checksum: string;
    readonly dependencyCount: number;
    readonly targetIds: readonly string[];
}
export interface ProgressDependencyConversionInvalid {
    readonly recordId: string;
    readonly path: string;
    readonly reason: string;
}
export interface ProgressDependencyConversionPlan {
    readonly schema: "progress-dependency-conversion-plan/v1";
    readonly candidates: readonly ProgressDependencyConversionCandidate[];
    readonly invalid: readonly ProgressDependencyConversionInvalid[];
    readonly preimage: string;
}
export interface ProgressDependencyConversionResult {
    readonly schema: "progress-dependency-conversion-result/v1";
    readonly results: readonly {
        readonly id: string;
        readonly recordId: string;
        readonly path: string;
        readonly state: "applied" | "already-applied" | "failed";
        readonly reason?: string;
        readonly guidance?: string;
    }[];
    readonly remaining: readonly ProgressDependencyConversionCandidate[];
    readonly rePreviewRequired?: boolean;
}
export type LegacyWorkItemConversion = {
    readonly kind: "candidate";
    readonly object: WorkItem;
} | {
    readonly kind: "already-typed";
} | {
    readonly kind: "invalid";
    readonly reason: string;
};
/**
 * Pure raw-record conversion. Reads the stored JSON shape directly, so a
 * pre-flip record that no longer decodes under the new schema is still
 * convertible. The converted record must decode under WorkItemSchema
 * (via its JSON codec, matching how stored files are read) before it can
 * be written; anything else is reported invalid, never half-written.
 */
export declare function convertLegacyWorkItemRaw(raw: unknown): LegacyWorkItemConversion;
export declare function rawStoredRecord(source: ReadObject): unknown;
