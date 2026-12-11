import type { ObjectFacade } from "../../lib/types.ts";
import { type RecallMemory } from "./workflow-schemas.ts";
export { memoryReview } from "./workflows-review.ts";
/** Token-AND lexical source retrieval, with filtering before result selection. */
export declare function memoryRecall(facade: ObjectFacade, request: RecallMemory, signal?: AbortSignal): Promise<{
    memories: {
        id: string;
        checksum: string;
        path: string;
        title: string;
        category: "approaches" | "architecture" | "decisions" | "domain" | "environment" | "interfaces" | "investigations" | "lessons" | "operations" | "rules" | "security" | "testing";
        status: "active" | "draft" | "obsolete" | "superseded";
        confidence: "high" | "low" | "medium" | "verified";
        description: string;
        scope: string[];
        labels: string[];
        currentGuidance: boolean;
        uncertainty: boolean;
        assertions: {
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
        }[];
        assertionsOmitted: number;
        evidences: {
            id: string;
            kind: "documentation" | "owner-decision" | "source" | "test-result";
            source: {
                root: "project";
                path: string;
                locator?: string | undefined;
            };
            description: string;
        }[];
        bodyOffset: number;
        body: string;
        contentTruncated: boolean;
    }[];
    diagnostics: Record<string, unknown>[];
    source: {
        offset: number;
        maxScan: number;
        scanned: number;
        total: number | null;
        complete: boolean;
        exhausted: boolean;
        continuation: {
            offset: number;
        } | null;
        issues: import("../../lib/types.ts").SyncIssue[];
        issueCount: number;
        diagnosticCount: number;
        diagnosticsTruncated: boolean;
        snapshot: boolean;
    };
    matchingScanned: number;
    exhaustive: boolean;
    resultsTruncated: boolean;
    budget: {
        maxChars: number;
        usedChars: number;
        appliesTo: string;
        limit: number;
    };
    semantics: string;
}>;
