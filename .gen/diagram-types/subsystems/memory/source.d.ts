import type { ReadObject, StoredObject } from "../../lib/types.ts";
import { type Memory, type MemoryCategory, type MemoryStatus } from "./schemas/index.ts";
type CompleteMemory = StoredObject<Memory> & Pick<ReadObject, "assurance">;
export interface MemoryFilters {
    readonly category?: MemoryCategory;
    readonly status?: MemoryStatus;
    readonly label?: string;
    readonly includeRetired?: boolean;
}
export declare function completeMemory(stored: ReadObject): CompleteMemory;
export declare function memoryDiagnostic(stored: ReadObject): Record<string, unknown> | undefined;
export declare function matchesMemory(memory: Memory, filters: MemoryFilters): boolean;
export declare function summarizeMemory(stored: CompleteMemory, asOf?: string): {
    id: string;
    category: "approaches" | "architecture" | "decisions" | "domain" | "environment" | "interfaces" | "investigations" | "lessons" | "operations" | "rules" | "security" | "testing";
    status: "active" | "draft" | "obsolete" | "superseded";
    title: string;
    description: string;
    scope: readonly string[];
    labels: readonly string[];
    confidence: "high" | "low" | "medium" | "verified";
    assertions?: readonly {
        readonly id: string;
        readonly subject: string;
        readonly predicate: string;
        readonly object: {
            readonly kind: "reference";
            readonly reference: string;
        } | {
            readonly kind: "literal";
            readonly value: string | number | boolean;
            readonly datatype?: string | undefined;
            readonly language?: string | undefined;
            readonly unit?: string | undefined;
        } | {
            readonly kind: "unknown";
        } | {
            readonly kind: "none";
        };
        readonly annotation?: {
            readonly origin?: "authored" | "imported" | "inferred" | undefined;
            readonly reviewState?: "accepted" | "disputed" | "proposed" | "retracted" | "superseded" | undefined;
            readonly qualifiers?: readonly {
                readonly predicate: string;
                readonly value: {
                    readonly kind: "reference";
                    readonly reference: string;
                } | {
                    readonly kind: "literal";
                    readonly value: string | number | boolean;
                    readonly datatype?: string | undefined;
                    readonly language?: string | undefined;
                    readonly unit?: string | undefined;
                } | {
                    readonly kind: "unknown";
                } | {
                    readonly kind: "none";
                };
            }[] | undefined;
            readonly evidence?: readonly {
                readonly reference: string;
                readonly locator?: string | undefined;
                readonly checksum?: string | undefined;
            }[] | undefined;
            readonly validFrom?: string | undefined;
            readonly validUntil?: string | undefined;
            readonly recordedAt?: string | undefined;
            readonly attributedTo?: string | undefined;
            readonly derivedFrom?: readonly string[] | undefined;
            readonly rule?: {
                readonly id: string;
                readonly version: string;
            } | undefined;
            readonly reason?: string | undefined;
        } | undefined;
    }[] | undefined;
    reviewAfter?: string | undefined;
    retiredAt: string | null;
    relations: {
        readonly buildsOn: readonly string[];
        readonly supersedes: readonly string[];
        readonly contradicts: readonly string[];
        readonly relatedTo: readonly string[];
        readonly implements: readonly string[];
        readonly constrains: readonly string[];
        readonly motivatedBy: readonly string[];
        readonly validatedBy: readonly string[];
    };
    checksum: string;
    path: string;
    currentGuidance: boolean;
    uncertainty: boolean;
    reviewDue: boolean | null;
    assurance?: import("../../lib/types.ts").SourceIdentityAssurance | undefined;
};
export {};
