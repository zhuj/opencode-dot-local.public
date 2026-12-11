import { Schema } from "effect";
import type { ObjectFacade } from "../../lib/types.ts";
import { type PublicationExecutionOptions } from "./publication.ts";
import type { DiscoveryEntry } from "./workflow-record-schemas.ts";
import { type DiscoveryCaptureRequest, DiscoveryReadRequestSchema, type PromotionApplyRequest, type PromotionPreviewRequest, type PromotionProposeRequest, PromotionRejectRequestSchema } from "./workflow-requests.ts";
/** Preserve revisions rather than replacing the question or silently reconciling contradictory answers. */
export declare function captureDiscovery(facade: ObjectFacade, request: DiscoveryCaptureRequest, signal?: AbortSignal): Promise<{
    receipt: import("../../lib/mutation-types.ts").ObjectMutationReceipt;
    ownerId: string;
    entryId: string;
    revisionId: string;
} | {
    receipt: import("../../lib/mutation-types.ts").ObjectMutationReceipt;
    ownerId: string;
    entries: {
        entryId: string;
        revisionId: string;
    }[];
    count: number;
}>;
/** Current assertions retain their authored provenance; answers determine question state. */
export declare function currentDiscovery(history: readonly DiscoveryEntry[]): {
    entries: {
        readonly id: string;
        readonly revisionId: string;
        readonly kind: "answer" | "assumption" | "conclusion" | "issue" | "option" | "question";
        readonly epistemic: "accepted-decision" | "agent-proposal" | "hypothesis" | "observation" | "user-requirement";
        readonly text: string;
        readonly sources: readonly {
            readonly kind: "agent" | "document" | "tool" | "user";
            readonly reference: string;
            readonly checksum?: string | undefined;
            readonly locator?: string | undefined;
        }[];
        readonly questionId?: string | undefined;
        readonly supersedes?: string | undefined;
        readonly contradicts: readonly string[];
        readonly resolution: "answered" | "resolved" | "unresolved";
        readonly recordedAt: string;
    }[];
    questions: {
        question: {
            readonly id: string;
            readonly revisionId: string;
            readonly kind: "answer" | "assumption" | "conclusion" | "issue" | "option" | "question";
            readonly epistemic: "accepted-decision" | "agent-proposal" | "hypothesis" | "observation" | "user-requirement";
            readonly text: string;
            readonly sources: readonly {
                readonly kind: "agent" | "document" | "tool" | "user";
                readonly reference: string;
                readonly checksum?: string | undefined;
                readonly locator?: string | undefined;
            }[];
            readonly questionId?: string | undefined;
            readonly supersedes?: string | undefined;
            readonly contradicts: readonly string[];
            readonly resolution: "answered" | "resolved" | "unresolved";
            readonly recordedAt: string;
        };
        answers: {
            readonly id: string;
            readonly revisionId: string;
            readonly kind: "answer" | "assumption" | "conclusion" | "issue" | "option" | "question";
            readonly epistemic: "accepted-decision" | "agent-proposal" | "hypothesis" | "observation" | "user-requirement";
            readonly text: string;
            readonly sources: readonly {
                readonly kind: "agent" | "document" | "tool" | "user";
                readonly reference: string;
                readonly checksum?: string | undefined;
                readonly locator?: string | undefined;
            }[];
            readonly questionId?: string | undefined;
            readonly supersedes?: string | undefined;
            readonly contradicts: readonly string[];
            readonly resolution: "answered" | "resolved" | "unresolved";
            readonly recordedAt: string;
        }[];
        state: "answered" | "unresolved";
    }[];
    openQuestions: {
        question: {
            readonly id: string;
            readonly revisionId: string;
            readonly kind: "answer" | "assumption" | "conclusion" | "issue" | "option" | "question";
            readonly epistemic: "accepted-decision" | "agent-proposal" | "hypothesis" | "observation" | "user-requirement";
            readonly text: string;
            readonly sources: readonly {
                readonly kind: "agent" | "document" | "tool" | "user";
                readonly reference: string;
                readonly checksum?: string | undefined;
                readonly locator?: string | undefined;
            }[];
            readonly questionId?: string | undefined;
            readonly supersedes?: string | undefined;
            readonly contradicts: readonly string[];
            readonly resolution: "answered" | "resolved" | "unresolved";
            readonly recordedAt: string;
        };
        answers: {
            readonly id: string;
            readonly revisionId: string;
            readonly kind: "answer" | "assumption" | "conclusion" | "issue" | "option" | "question";
            readonly epistemic: "accepted-decision" | "agent-proposal" | "hypothesis" | "observation" | "user-requirement";
            readonly text: string;
            readonly sources: readonly {
                readonly kind: "agent" | "document" | "tool" | "user";
                readonly reference: string;
                readonly checksum?: string | undefined;
                readonly locator?: string | undefined;
            }[];
            readonly questionId?: string | undefined;
            readonly supersedes?: string | undefined;
            readonly contradicts: readonly string[];
            readonly resolution: "answered" | "resolved" | "unresolved";
            readonly recordedAt: string;
        }[];
        state: "answered" | "unresolved";
    }[];
    unresolved: {
        readonly id: string;
        readonly revisionId: string;
        readonly kind: "answer" | "assumption" | "conclusion" | "issue" | "option" | "question";
        readonly epistemic: "accepted-decision" | "agent-proposal" | "hypothesis" | "observation" | "user-requirement";
        readonly text: string;
        readonly sources: readonly {
            readonly kind: "agent" | "document" | "tool" | "user";
            readonly reference: string;
            readonly checksum?: string | undefined;
            readonly locator?: string | undefined;
        }[];
        readonly questionId?: string | undefined;
        readonly supersedes?: string | undefined;
        readonly contradicts: readonly string[];
        readonly resolution: "answered" | "resolved" | "unresolved";
        readonly recordedAt: string;
    }[];
};
export declare function readDiscovery(facade: ObjectFacade, request: typeof DiscoveryReadRequestSchema.Type, signal?: AbortSignal): Promise<{
    entries: {
        readonly id: string;
        readonly revisionId: string;
        readonly kind: "answer" | "assumption" | "conclusion" | "issue" | "option" | "question";
        readonly epistemic: "accepted-decision" | "agent-proposal" | "hypothesis" | "observation" | "user-requirement";
        readonly text: string;
        readonly sources: readonly {
            readonly kind: "agent" | "document" | "tool" | "user";
            readonly reference: string;
            readonly checksum?: string | undefined;
            readonly locator?: string | undefined;
        }[];
        readonly questionId?: string | undefined;
        readonly supersedes?: string | undefined;
        readonly contradicts: readonly string[];
        readonly resolution: "answered" | "resolved" | "unresolved";
        readonly recordedAt: string;
    }[];
    questions: {
        question: {
            readonly id: string;
            readonly revisionId: string;
            readonly kind: "answer" | "assumption" | "conclusion" | "issue" | "option" | "question";
            readonly epistemic: "accepted-decision" | "agent-proposal" | "hypothesis" | "observation" | "user-requirement";
            readonly text: string;
            readonly sources: readonly {
                readonly kind: "agent" | "document" | "tool" | "user";
                readonly reference: string;
                readonly checksum?: string | undefined;
                readonly locator?: string | undefined;
            }[];
            readonly questionId?: string | undefined;
            readonly supersedes?: string | undefined;
            readonly contradicts: readonly string[];
            readonly resolution: "answered" | "resolved" | "unresolved";
            readonly recordedAt: string;
        };
        answers: {
            readonly id: string;
            readonly revisionId: string;
            readonly kind: "answer" | "assumption" | "conclusion" | "issue" | "option" | "question";
            readonly epistemic: "accepted-decision" | "agent-proposal" | "hypothesis" | "observation" | "user-requirement";
            readonly text: string;
            readonly sources: readonly {
                readonly kind: "agent" | "document" | "tool" | "user";
                readonly reference: string;
                readonly checksum?: string | undefined;
                readonly locator?: string | undefined;
            }[];
            readonly questionId?: string | undefined;
            readonly supersedes?: string | undefined;
            readonly contradicts: readonly string[];
            readonly resolution: "answered" | "resolved" | "unresolved";
            readonly recordedAt: string;
        }[];
        state: "answered" | "unresolved";
    }[];
    openQuestions: {
        question: {
            readonly id: string;
            readonly revisionId: string;
            readonly kind: "answer" | "assumption" | "conclusion" | "issue" | "option" | "question";
            readonly epistemic: "accepted-decision" | "agent-proposal" | "hypothesis" | "observation" | "user-requirement";
            readonly text: string;
            readonly sources: readonly {
                readonly kind: "agent" | "document" | "tool" | "user";
                readonly reference: string;
                readonly checksum?: string | undefined;
                readonly locator?: string | undefined;
            }[];
            readonly questionId?: string | undefined;
            readonly supersedes?: string | undefined;
            readonly contradicts: readonly string[];
            readonly resolution: "answered" | "resolved" | "unresolved";
            readonly recordedAt: string;
        };
        answers: {
            readonly id: string;
            readonly revisionId: string;
            readonly kind: "answer" | "assumption" | "conclusion" | "issue" | "option" | "question";
            readonly epistemic: "accepted-decision" | "agent-proposal" | "hypothesis" | "observation" | "user-requirement";
            readonly text: string;
            readonly sources: readonly {
                readonly kind: "agent" | "document" | "tool" | "user";
                readonly reference: string;
                readonly checksum?: string | undefined;
                readonly locator?: string | undefined;
            }[];
            readonly questionId?: string | undefined;
            readonly supersedes?: string | undefined;
            readonly contradicts: readonly string[];
            readonly resolution: "answered" | "resolved" | "unresolved";
            readonly recordedAt: string;
        }[];
        state: "answered" | "unresolved";
    }[];
    unresolved: {
        readonly id: string;
        readonly revisionId: string;
        readonly kind: "answer" | "assumption" | "conclusion" | "issue" | "option" | "question";
        readonly epistemic: "accepted-decision" | "agent-proposal" | "hypothesis" | "observation" | "user-requirement";
        readonly text: string;
        readonly sources: readonly {
            readonly kind: "agent" | "document" | "tool" | "user";
            readonly reference: string;
            readonly checksum?: string | undefined;
            readonly locator?: string | undefined;
        }[];
        readonly questionId?: string | undefined;
        readonly supersedes?: string | undefined;
        readonly contradicts: readonly string[];
        readonly resolution: "answered" | "resolved" | "unresolved";
        readonly recordedAt: string;
    }[];
    source: {
        readonly type: string;
        readonly id: string;
        readonly checksum: string;
        readonly path: string;
    };
    historyCount: number;
    history?: readonly {
        readonly id: string;
        readonly revisionId: string;
        readonly kind: "answer" | "assumption" | "conclusion" | "issue" | "option" | "question";
        readonly epistemic: "accepted-decision" | "agent-proposal" | "hypothesis" | "observation" | "user-requirement";
        readonly text: string;
        readonly sources: readonly {
            readonly kind: "agent" | "document" | "tool" | "user";
            readonly reference: string;
            readonly checksum?: string | undefined;
            readonly locator?: string | undefined;
        }[];
        readonly questionId?: string | undefined;
        readonly supersedes?: string | undefined;
        readonly contradicts: readonly string[];
        readonly resolution: "answered" | "resolved" | "unresolved";
        readonly recordedAt: string;
    }[] | undefined;
    semantics: string;
}>;
export declare function previewPromotion(facade: ObjectFacade, request: PromotionPreviewRequest, signal?: AbortSignal): Promise<{
    proposal: {
        readonly id: string;
        readonly rationale: string;
        readonly discoveryRevisionIds: readonly string[];
        readonly discoveryRevisions: readonly {
            readonly revisionId: string;
            readonly checksum: string;
        }[];
        readonly source: {
            readonly type: string;
            readonly id: string;
            readonly checksum: string;
            readonly path: string;
        };
        readonly target: {
            readonly type: string;
            readonly id: string;
            readonly mode: "create" | "revise";
            readonly expectedChecksum?: string | undefined;
            readonly object: {
                readonly [x: string]: Schema.Json;
            };
            readonly body: string;
        };
        readonly createdAt: string;
        readonly status: "applied" | "applying" | "partial" | "proposed" | "rejected";
        readonly receipt?: {
            readonly requestId: string;
            readonly payloadHash: string;
            readonly type: string;
            readonly id: string;
            readonly checksum: string | null;
            readonly recordedAt: string;
        } | undefined;
        readonly rejection?: string | undefined;
    };
    readOnly: boolean;
    authorization: string;
}>;
export declare function proposePromotion(facade: ObjectFacade, request: PromotionProposeRequest, signal?: AbortSignal): Promise<{
    ownerId: string;
    id: string;
    receipt: import("../../lib/mutation-types.ts").ObjectMutationReceipt;
}>;
/** The target receipt is authoritative even if recording the backlink is interrupted. */
export declare function applyPromotion(facade: ObjectFacade, request: PromotionApplyRequest, signal?: AbortSignal, options?: PublicationExecutionOptions): Promise<{
    diagnostic?: undefined;
    status: string;
    receipt: {
        readonly requestId: string;
        readonly payloadHash: string;
        readonly type: string;
        readonly id: string;
        readonly checksum: string | null;
        readonly recordedAt: string;
    };
    target: {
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
    };
    recovery?: undefined;
} | {
    status: string;
    receipt: import("../../lib/mutation-types.ts").ObjectMutationReceipt;
    target: {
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
    };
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
    recovery: string;
}>;
export declare function rejectPromotion(facade: ObjectFacade, request: typeof PromotionRejectRequestSchema.Type, signal?: AbortSignal): Promise<{
    status: string;
    ownerId: string;
    id: string;
    receipt: import("../../lib/mutation-types.ts").ObjectMutationReceipt;
    targetUnchanged: boolean;
}>;
