import { Schema } from "effect";
import type { ObjectFacade, StoredObject } from "../../lib/types.ts";
import { type PublicationExecutionOptions } from "./publication.ts";
import type { ChangeImpact, WorkflowSourceRevision } from "./workflow-record-schemas.ts";
import { type ChangeApplyRequest, type ChangePreviewRequest, type ChangeProposeRequest, ChangeRejectRequestSchema, ChangeReviewQueueRequestSchema, ChangeReviewRecordRequestSchema } from "./workflow-requests.ts";
/** A bounded impact projection names its limits even when every observed source was readable. */
export declare function inspectChangeImpact(facade: ObjectFacade, roots: readonly StoredObject[], options?: {
    readonly depth?: number;
    readonly maxScan?: number;
}, signal?: AbortSignal): Promise<ChangeImpact>;
export declare function previewChange(facade: ObjectFacade, request: ChangePreviewRequest, signal?: AbortSignal): Promise<{
    owner: {
        readonly type: string;
        readonly id: string;
        readonly checksum: string;
        readonly path: string;
    };
    proposal: {
        readonly id: string;
        readonly rationale: string;
        readonly createdAt: string;
        readonly changes: readonly {
            readonly type: string;
            readonly id: string;
            readonly mode: "create" | "revise";
            readonly expectedChecksum?: string | undefined;
            readonly object: {
                readonly [x: string]: Schema.Json;
            };
            readonly body: string;
        }[];
        readonly impact: {
            readonly observedAt: string;
            readonly roots: readonly {
                readonly type: string;
                readonly id: string;
                readonly checksum: string;
                readonly path: string;
            }[];
            readonly affected: readonly {
                readonly type: string;
                readonly id: string;
                readonly checksum: string;
                readonly path: string;
                readonly reasons: readonly string[];
            }[];
            readonly findings: readonly {
                readonly code: string;
                readonly message: string;
                readonly repairOwner: {
                    readonly type: string;
                    readonly id: string;
                };
                readonly field?: string | undefined;
                readonly category: "candidate-semantic" | "structural";
                readonly severity: "error" | "info" | "warning";
            }[];
            readonly depth: number;
            readonly maxScan: number;
            readonly complete: boolean;
            readonly truncated: boolean;
            readonly exhaustive: false;
            readonly snapshot: false;
        };
        readonly status: "applied" | "applying" | "partial" | "proposed" | "rejected";
        readonly receipts: readonly {
            readonly requestId: string;
            readonly payloadHash: string;
            readonly type: string;
            readonly id: string;
            readonly checksum: string | null;
            readonly recordedAt: string;
        }[];
        readonly reviews: readonly {
            readonly id: string;
            readonly candidateId: string;
            readonly target: {
                readonly type: string;
                readonly id: string;
            };
            readonly sourceChecksum?: string | undefined;
            readonly outcome: "confirmed" | "deferred" | "dismissed" | "revise";
            readonly note: string;
            readonly recordedAt: string;
        }[];
        readonly rejection?: string | undefined;
    };
    readOnly: boolean;
    acceptedGuidanceUnchanged: boolean;
}>;
export declare function proposeChange(facade: ObjectFacade, request: ChangeProposeRequest, signal?: AbortSignal): Promise<{
    ownerId: string;
    id: string;
    receipt: import("../../lib/mutation-types.ts").ObjectMutationReceipt;
    acceptedGuidanceUnchanged: boolean;
}>;
export declare function inspectChangeApplication(facade: ObjectFacade, request: {
    readonly ownerId: string;
    readonly id: string;
}, signal?: AbortSignal): Promise<{
    owner: {
        readonly type: string;
        readonly id: string;
        readonly checksum: string;
        readonly path: string;
    };
    id: string;
    status: "applied" | "applying" | "partial" | "proposed" | "rejected";
    manifestStatus: "applied" | "applying" | "partial" | "proposed" | "rejected";
    savedIds: {
        type: string;
        id: string;
    }[];
    receipts: readonly {
        readonly requestId: string;
        readonly payloadHash: string;
        readonly type: string;
        readonly id: string;
        readonly checksum: string | null;
        readonly recordedAt: string;
    }[];
    sources: ({
        type: string;
        id: string;
        receiptChecksum: string | null;
        currentChecksum: string;
        path: string;
        state: "changed-after-publication" | "published";
        diagnostic?: undefined;
    } | {
        currentChecksum?: undefined;
        path?: undefined;
        type: string;
        id: string;
        receiptChecksum: string | null;
        state: "unresolved";
        diagnostic: {
            readonly code: string;
            readonly message: string;
            readonly repairOwner: {
                readonly type: string;
                readonly id: string;
            };
            readonly field?: string | undefined;
            readonly category: "candidate-semantic" | "structural";
            readonly severity: "error" | "info" | "warning";
        };
    })[];
    pending: {
        type: string;
        id: string;
        mode: "create" | "revise";
        expectedChecksum: string | null;
    }[];
    unreceiptedChanges: ({
        type: string;
        id: string;
        checksum: string;
        path: string;
        diagnostic?: undefined;
        baseChecksum: string | null;
        state: string;
    } | {
        type: string;
        id: string;
        state: string;
        diagnostic: {
            readonly code: string;
            readonly message: string;
            readonly repairOwner: {
                readonly type: string;
                readonly id: string;
            };
            readonly field?: string | undefined;
            readonly category: "candidate-semantic" | "structural";
            readonly severity: "error" | "info" | "warning";
        };
    })[];
    recovery: string;
}>;
export declare function applyChange(facade: ObjectFacade, request: ChangeApplyRequest, signal?: AbortSignal, options?: PublicationExecutionOptions): Promise<{
    owner: {
        readonly type: string;
        readonly id: string;
        readonly checksum: string;
        readonly path: string;
    };
    id: string;
    status: "applied" | "applying" | "partial" | "proposed" | "rejected";
    manifestStatus: "applied" | "applying" | "partial" | "proposed" | "rejected";
    savedIds: {
        type: string;
        id: string;
    }[];
    receipts: readonly {
        readonly requestId: string;
        readonly payloadHash: string;
        readonly type: string;
        readonly id: string;
        readonly checksum: string | null;
        readonly recordedAt: string;
    }[];
    sources: ({
        type: string;
        id: string;
        receiptChecksum: string | null;
        currentChecksum: string;
        path: string;
        state: "changed-after-publication" | "published";
        diagnostic?: undefined;
    } | {
        currentChecksum?: undefined;
        path?: undefined;
        type: string;
        id: string;
        receiptChecksum: string | null;
        state: "unresolved";
        diagnostic: {
            readonly code: string;
            readonly message: string;
            readonly repairOwner: {
                readonly type: string;
                readonly id: string;
            };
            readonly field?: string | undefined;
            readonly category: "candidate-semantic" | "structural";
            readonly severity: "error" | "info" | "warning";
        };
    })[];
    pending: {
        type: string;
        id: string;
        mode: "create" | "revise";
        expectedChecksum: string | null;
    }[];
    unreceiptedChanges: ({
        type: string;
        id: string;
        checksum: string;
        path: string;
        diagnostic?: undefined;
        baseChecksum: string | null;
        state: string;
    } | {
        type: string;
        id: string;
        state: string;
        diagnostic: {
            readonly code: string;
            readonly message: string;
            readonly repairOwner: {
                readonly type: string;
                readonly id: string;
            };
            readonly field?: string | undefined;
            readonly category: "candidate-semantic" | "structural";
            readonly severity: "error" | "info" | "warning";
        };
    })[];
    recovery: string;
} | {
    owner: {
        readonly type: string;
        readonly id: string;
        readonly checksum: string;
        readonly path: string;
    };
    id: string;
    status: "applied" | "applying" | "partial" | "proposed" | "rejected";
    manifestStatus: "applied" | "applying" | "partial" | "proposed" | "rejected";
    savedIds: {
        type: string;
        id: string;
    }[];
    receipts: readonly {
        readonly requestId: string;
        readonly payloadHash: string;
        readonly type: string;
        readonly id: string;
        readonly checksum: string | null;
        readonly recordedAt: string;
    }[];
    sources: ({
        type: string;
        id: string;
        receiptChecksum: string | null;
        currentChecksum: string;
        path: string;
        state: "changed-after-publication" | "published";
        diagnostic?: undefined;
    } | {
        currentChecksum?: undefined;
        path?: undefined;
        type: string;
        id: string;
        receiptChecksum: string | null;
        state: "unresolved";
        diagnostic: {
            readonly code: string;
            readonly message: string;
            readonly repairOwner: {
                readonly type: string;
                readonly id: string;
            };
            readonly field?: string | undefined;
            readonly category: "candidate-semantic" | "structural";
            readonly severity: "error" | "info" | "warning";
        };
    })[];
    pending: {
        type: string;
        id: string;
        mode: "create" | "revise";
        expectedChecksum: string | null;
    }[];
    unreceiptedChanges: ({
        type: string;
        id: string;
        checksum: string;
        path: string;
        diagnostic?: undefined;
        baseChecksum: string | null;
        state: string;
    } | {
        type: string;
        id: string;
        state: string;
        diagnostic: {
            readonly code: string;
            readonly message: string;
            readonly repairOwner: {
                readonly type: string;
                readonly id: string;
            };
            readonly field?: string | undefined;
            readonly category: "candidate-semantic" | "structural";
            readonly severity: "error" | "info" | "warning";
        };
    })[];
    recovery: string;
    diagnostic: {
        readonly code: string;
        readonly message: string;
        readonly repairOwner: {
            readonly type: string;
            readonly id: string;
        };
        readonly field?: string | undefined;
        readonly category: "candidate-semantic" | "structural";
        readonly severity: "error" | "info" | "warning";
    };
}>;
export declare function rejectChange(facade: ObjectFacade, request: typeof ChangeRejectRequestSchema.Type, signal?: AbortSignal): Promise<{
    status: string;
    receipt: import("../../lib/mutation-types.ts").ObjectMutationReceipt;
    acceptedGuidanceUnchanged: boolean;
}>;
export declare function changeReviewQueue(facade: ObjectFacade, request: typeof ChangeReviewQueueRequestSchema.Type, signal?: AbortSignal): Promise<{
    owner: {
        readonly type: string;
        readonly id: string;
        readonly checksum: string;
        readonly path: string;
    };
    proposalId: string;
    asOf: string;
    candidates: {
        id: string;
        source: WorkflowSourceRevision;
        code: string;
        reason: string;
        reviews: {
            readonly id: string;
            readonly candidateId: string;
            readonly target: {
                readonly type: string;
                readonly id: string;
            };
            readonly sourceChecksum?: string | undefined;
            readonly outcome: "confirmed" | "deferred" | "dismissed" | "revise";
            readonly note: string;
            readonly recordedAt: string;
        }[];
    }[];
    findings: {
        readonly code: string;
        readonly message: string;
        readonly repairOwner: {
            readonly type: string;
            readonly id: string;
        };
        readonly field?: string | undefined;
        readonly category: "candidate-semantic" | "structural";
        readonly severity: "error" | "info" | "warning";
    }[];
    findingCount: number;
    complete: boolean;
    truncated: boolean;
    exhaustive: boolean;
    capturedImpact: {
        observedAt: string;
        depth: number;
        maxScan: number;
        complete: boolean;
        truncated: boolean;
        findingCount: number;
    };
    memoryScan: Record<string, unknown>;
    snapshot: boolean;
    semantics: string;
}>;
export declare function recordChangeReview(facade: ObjectFacade, request: typeof ChangeReviewRecordRequestSchema.Type, signal?: AbortSignal): Promise<{
    ownerId: string;
    id: string;
    reviewId: string;
    receipt: import("../../lib/mutation-types.ts").ObjectMutationReceipt;
    guidanceUnchanged: boolean;
}>;
