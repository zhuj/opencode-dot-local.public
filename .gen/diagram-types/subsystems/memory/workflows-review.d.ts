import type { ObjectFacade } from "../../lib/types.ts";
import { memoryReference } from "./workflow-scan.ts";
import { type ReviewMemory } from "./workflow-schemas.ts";
/** Maintenance signals only: authored edges and exact normalized-title candidates. */
export declare function memoryReview(facade: ObjectFacade, request: ReviewMemory, signal?: AbortSignal): Promise<{
    asOf: string;
    dateSource: string;
    findings: {
        kind: string;
        source: ReturnType<typeof memoryReference>;
        target?: ReturnType<typeof memoryReference> | {
            id: string;
        };
        reason: string;
    }[];
    findingCount: number;
    findingsTruncated: boolean;
    edgesExamined: number;
    edgesTruncated: boolean;
    assertionsExamined: number;
    assertionsTruncated: boolean;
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
    exhaustive: boolean;
    semantics: string;
}>;
