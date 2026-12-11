import type { ObjectFacade } from "../../lib/types.ts";
import { type PublicationExecutionOptions } from "./publication.ts";
import type { PlanContract } from "./workflow-record-schemas.ts";
import { type PlanAuditRequest, type PlanPreviewRequest, type PlanPublishRequest, type PlanResumeRequest } from "./workflow-requests.ts";
export declare function orderPlanTasks(plan: PlanContract, ownerId: string): {
    ordered: string[];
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
};
/** Only the canonical planner supplies decomposition. This function checks and orders its contract. */
export declare function previewPlan(facade: ObjectFacade, request: PlanPreviewRequest, signal?: AbortSignal): Promise<{
    valid: boolean;
    readOnly: boolean;
    owner: {
        readonly type: string;
        readonly id: string;
        readonly checksum: string;
        readonly path: string;
    };
    fingerprint: string;
    order: string[];
    tasks: {
        correlationId: string;
        id: string;
        operation: string;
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
    sources: {
        readonly type: string;
        readonly id: string;
        readonly checksum: string;
        readonly path: string;
    }[];
    consistency: string;
}>;
export declare function inspectPublication(facade: ObjectFacade, request: {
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
    fingerprint: string;
    state: string;
    manifestState: "partial" | "published" | "publishing";
    savedIds: string[];
    pending: {
        stepId: string;
        id: string;
    }[];
    receipts: readonly {
        readonly stepId: string;
        readonly receipt: {
            readonly requestId: string;
            readonly payloadHash: string;
            readonly type: string;
            readonly id: string;
            readonly checksum: string | null;
            readonly recordedAt: string;
        };
    }[];
    sources: ({
        type: string;
        id: string;
        receiptChecksum: string | null;
        currentChecksum: string;
        path: string;
        state: "changed-after-publication" | "published";
        diagnostic?: undefined;
        stepId: string;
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
        stepId: string;
    })[];
    unreceiptedSources: ({
        type: string;
        id: string;
        checksum: string;
        path: string;
        diagnostic?: undefined;
        stepId: string;
        state: string;
    } | {
        stepId: string;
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
    changedAfterPublication: string[];
    recovery: string;
    semantics: string;
}>;
export declare function resumePlan(facade: ObjectFacade, request: PlanResumeRequest, signal?: AbortSignal, options?: PublicationExecutionOptions): Promise<{
    owner: {
        readonly type: string;
        readonly id: string;
        readonly checksum: string;
        readonly path: string;
    };
    id: string;
    fingerprint: string;
    state: string;
    manifestState: "partial" | "published" | "publishing";
    savedIds: string[];
    pending: {
        stepId: string;
        id: string;
    }[];
    receipts: readonly {
        readonly stepId: string;
        readonly receipt: {
            readonly requestId: string;
            readonly payloadHash: string;
            readonly type: string;
            readonly id: string;
            readonly checksum: string | null;
            readonly recordedAt: string;
        };
    }[];
    sources: ({
        type: string;
        id: string;
        receiptChecksum: string | null;
        currentChecksum: string;
        path: string;
        state: "changed-after-publication" | "published";
        diagnostic?: undefined;
        stepId: string;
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
        stepId: string;
    })[];
    unreceiptedSources: ({
        type: string;
        id: string;
        checksum: string;
        path: string;
        diagnostic?: undefined;
        stepId: string;
        state: string;
    } | {
        stepId: string;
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
    changedAfterPublication: string[];
    recovery: string;
    semantics: string;
} | {
    owner: {
        readonly type: string;
        readonly id: string;
        readonly checksum: string;
        readonly path: string;
    };
    id: string;
    fingerprint: string;
    state: string;
    manifestState: "partial" | "published" | "publishing";
    savedIds: string[];
    pending: {
        stepId: string;
        id: string;
    }[];
    receipts: readonly {
        readonly stepId: string;
        readonly receipt: {
            readonly requestId: string;
            readonly payloadHash: string;
            readonly type: string;
            readonly id: string;
            readonly checksum: string | null;
            readonly recordedAt: string;
        };
    }[];
    sources: ({
        type: string;
        id: string;
        receiptChecksum: string | null;
        currentChecksum: string;
        path: string;
        state: "changed-after-publication" | "published";
        diagnostic?: undefined;
        stepId: string;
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
        stepId: string;
    })[];
    unreceiptedSources: ({
        type: string;
        id: string;
        checksum: string;
        path: string;
        diagnostic?: undefined;
        stepId: string;
        state: string;
    } | {
        stepId: string;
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
    changedAfterPublication: string[];
    recovery: string;
    semantics: string;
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
export declare function publishPlan(facade: ObjectFacade, request: PlanPublishRequest, signal?: AbortSignal, options?: PublicationExecutionOptions): Promise<{
    owner: {
        readonly type: string;
        readonly id: string;
        readonly checksum: string;
        readonly path: string;
    };
    id: string;
    fingerprint: string;
    state: string;
    manifestState: "partial" | "published" | "publishing";
    savedIds: string[];
    pending: {
        stepId: string;
        id: string;
    }[];
    receipts: readonly {
        readonly stepId: string;
        readonly receipt: {
            readonly requestId: string;
            readonly payloadHash: string;
            readonly type: string;
            readonly id: string;
            readonly checksum: string | null;
            readonly recordedAt: string;
        };
    }[];
    sources: ({
        type: string;
        id: string;
        receiptChecksum: string | null;
        currentChecksum: string;
        path: string;
        state: "changed-after-publication" | "published";
        diagnostic?: undefined;
        stepId: string;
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
        stepId: string;
    })[];
    unreceiptedSources: ({
        type: string;
        id: string;
        checksum: string;
        path: string;
        diagnostic?: undefined;
        stepId: string;
        state: string;
    } | {
        stepId: string;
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
    changedAfterPublication: string[];
    recovery: string;
    semantics: string;
}>;
export declare function auditPlan(facade: ObjectFacade, request: PlanAuditRequest, signal?: AbortSignal): Promise<{
    owner: {
        readonly type: string;
        readonly id: string;
        readonly checksum: string;
        readonly path: string;
    };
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
    sources: {
        readonly type: string;
        readonly id: string;
        readonly checksum: string;
        readonly path: string;
    }[];
    source: {
        observed: number;
        complete: boolean;
        truncated: boolean;
        continuation: {
            offset: number;
        } | null;
        snapshot: boolean;
    };
    semantics: string;
}>;
