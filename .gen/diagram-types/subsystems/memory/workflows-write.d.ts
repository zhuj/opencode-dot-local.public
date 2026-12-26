import type { ObjectFacade } from "../../lib/types.ts";
import { type RememberMemory, type ReviseMemory } from "./workflow-schemas.ts";
export declare function rememberMemory(facade: ObjectFacade, request: RememberMemory, signal?: AbortSignal): Promise<{
    stored: import("../../lib/types.ts").StoredObject<import("../../lib/types.ts").BaseObject>;
    candidates: {
        id: string;
        checksum: string;
        path: string;
    }[];
    candidateScan: {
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
    reconciliation: string;
}>;
/** Replace only intentional fields; neither citations nor relations confer approval. */
export declare function reviseMemory(facade: ObjectFacade, request: ReviseMemory, signal?: AbortSignal): Promise<import("../../lib/types.ts").StoredObject<import("../../lib/types.ts").BaseObject>>;
