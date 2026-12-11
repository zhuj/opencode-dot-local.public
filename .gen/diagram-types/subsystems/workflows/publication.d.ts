import type { ObjectMutationRequest } from "../../lib/mutation-types.ts";
import type { ObjectFacade, ReadObject, StoredObject } from "../../lib/types.ts";
import type { WorkItem } from "../progress/schemas.ts";
import type { WorkflowFinding, WorkflowReceipt, WorkflowSourceRevision, WorkflowTargetChange } from "./workflow-record-schemas.ts";
/** Stable operation identities depend on the accepted contract, never on the retry's clock. */
export declare function workflowDigest(value: unknown): string;
export declare function operationRequestId(kind: string, identity: unknown): string;
/** A public composite call has its own identity; retries may use replacement coordination credentials. */
export declare function bindCompositeRequest(facade: ObjectFacade, operation: string, request: {
    readonly ownerId: string;
    readonly requestId: string;
    readonly claimToken?: string;
    readonly expectedChecksum?: string;
}, signal?: AbortSignal, contract?: unknown): Promise<import("../../lib/mutation-types.ts").ObjectMutationResult>;
export declare function assertReceiptMatches(receipt: WorkflowReceipt, request: Pick<ObjectMutationRequest, "requestId" | "type" | "id" | "payload" | "expectedChecksum">): void;
export declare function sourceRevision(source: StoredObject): WorkflowSourceRevision;
export declare function requireComplete(source: ReadObject): StoredObject;
export declare function requireWork(source: StoredObject | null): import("../progress/source.ts").CompleteWorkItem;
export declare function readOptional(facade: ObjectFacade, type: string, id: string, signal?: AbortSignal): Promise<StoredObject | null>;
export declare function errorFinding(error: unknown, type: string, id: string, field?: string): WorkflowFinding;
export declare function assertHistoricalArraysPreserved(current: StoredObject, candidate: unknown): void;
/** Validate the exact proposed snapshot at preview; applying it still requires a fresh guarded read. */
export declare function validateTargetChange(facade: ObjectFacade, target: WorkflowTargetChange, signal?: AbortSignal): Promise<{
    current: StoredObject<import("../../lib/types.ts").BaseObject> | null;
    object: import("../../lib/types.ts").BaseObject;
    encoded: Record<string, unknown>;
}>;
export declare function applyTargetChange(facade: ObjectFacade, target: WorkflowTargetChange, requestId: string, payload: unknown, signal?: AbortSignal, claimToken?: string, validateOwner?: () => Promise<void>): Promise<import("../../lib/mutation-types.ts").ObjectMutationResult>;
export interface OwnerMutation {
    readonly ownerId: string;
    readonly requestId: string;
    readonly payload: unknown;
    readonly expectedChecksum?: string;
    readonly claimToken?: string;
    readonly change: (work: WorkItem, stored: StoredObject<WorkItem>) => {
        readonly object: WorkItem;
        readonly body?: string;
    } | Promise<{
        readonly object: WorkItem;
        readonly body?: string;
    }>;
}
export declare function mutateOwner(facade: ObjectFacade, request: OwnerMutation, signal?: AbortSignal): Promise<import("../../lib/mutation-types.ts").ObjectMutationResult>;
export interface PublicationWrite {
    readonly kind: "manifest" | "target" | "receipt" | "complete";
    readonly operationId: string;
    readonly targetId: string;
}
export interface PublicationExecutionOptions {
    /** Fault injection for local callers and tests; no MCP argument can execute a callback. */
    readonly afterWrite?: (write: PublicationWrite) => void | Promise<void>;
}
export declare function reconcileReceipt(facade: ObjectFacade, receipt: WorkflowReceipt, signal?: AbortSignal): Promise<{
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
}>;
export declare function scanWorkItems(facade: ObjectFacade, maxScan?: number, signal?: AbortSignal): Promise<{
    work: StoredObject<{
        readonly name: string;
        readonly description: string;
        readonly createdAt: Date;
        readonly updatedAt: Date;
        readonly retiredAt: Date | null;
        readonly archivedAt?: Date | null | undefined;
        readonly deletedAt?: Date | null | undefined;
        readonly tags: {
            readonly [x: string]: string;
        };
        readonly metadata: {
            readonly [x: string]: any;
        };
        readonly fileBindings?: readonly {
            readonly root: "project";
            readonly path: string;
            readonly role: "documentation" | "implementation" | "test";
            readonly symbol?: string | undefined;
        }[] | undefined;
        readonly evidences?: readonly {
            readonly id: string;
            readonly kind: "documentation" | "owner-decision" | "source" | "test-result";
            readonly source: {
                readonly root: "project";
                readonly path: string;
                readonly locator?: string | undefined;
            };
            readonly description: string;
            readonly recordedAt?: string | undefined;
        }[] | undefined;
        readonly reviews?: readonly {
            readonly id: string;
            readonly reviewedAt: string;
            readonly scope: readonly string[];
            readonly limitations: readonly string[];
            readonly workingTree: "clean" | "dirty" | "unknown";
            readonly commit?: string | undefined;
        }[] | undefined;
        readonly knowledgeGraph?: {
            readonly observations?: readonly string[] | undefined;
            readonly relations?: readonly {
                readonly target: {
                    readonly type: string;
                    readonly id: string;
                    readonly instance?: string | undefined;
                };
                readonly relationType: string;
            }[] | undefined;
            readonly entity?: {
                readonly name: string;
                readonly entityType: string;
                readonly instance: string;
            } | undefined;
        } | undefined;
        readonly flex?: readonly {
            readonly type: string;
            readonly schemaVersion?: number | undefined;
            readonly card: {
                readonly [x: string]: any;
            };
            readonly updatedAt?: string | undefined;
        }[] | undefined;
        readonly intentRefs?: readonly {
            readonly id: string;
            readonly role: "constrains" | "implements" | "investigates" | "verifies";
            readonly target: {
                readonly type: string;
                readonly id: string;
                readonly modelId?: string | undefined;
            };
            readonly expectedChecksum?: string | undefined;
            readonly binding?: {
                readonly mode: "live" | "pinned";
                readonly expectedViewTypeId?: string | undefined;
                readonly expectedRenderer?: "class" | "data-type" | "er" | "estimation" | "graph" | "kanban" | "matrix" | "planning" | "sequence" | "swimlanes" | "table" | "use-case" | undefined;
                readonly selectedReferences?: readonly string[] | undefined;
                readonly membershipFingerprint?: string | undefined;
            } | undefined;
        }[] | undefined;
        readonly acceptanceItems?: readonly {
            readonly id: string;
            readonly text: string;
            readonly revision: string;
        }[] | undefined;
        readonly verificationObservations?: readonly {
            readonly id: string;
            readonly recordedAt: string;
            readonly kind: "asserted" | "observed";
            readonly state: "failed" | "not-run" | "passed";
            readonly criteria: readonly ({
                readonly type: "work_acceptance";
                readonly id: string;
                readonly revision: string;
            } | {
                readonly type: "scenario_acceptance_criteria";
                readonly id: string;
                readonly revision: string;
            })[];
            readonly provenance: {
                readonly command?: string | undefined;
                readonly probe?: string | undefined;
                readonly workingTree: "clean" | "dirty" | "unknown";
                readonly commit?: string | undefined;
                readonly inputsComplete: boolean;
                readonly inputs: readonly {
                    readonly root: "project";
                    readonly path: string;
                    readonly checksum: string;
                }[];
            };
            readonly artifacts: readonly {
                readonly root: "project";
                readonly path: string;
                readonly checksum?: string | undefined;
                readonly locator?: string | undefined;
            }[];
            readonly note?: string | undefined;
        }[] | undefined;
        readonly outcomeKey?: string | undefined;
        readonly discoveryEntries?: readonly {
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
        readonly promotions?: readonly {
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
                    readonly [x: string]: import("effect/Schema").Json;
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
        }[] | undefined;
        readonly publications?: readonly {
            readonly id: string;
            readonly fingerprint: string;
            readonly createdAt: string;
            readonly plan: {
                readonly id: string;
                readonly title: string;
                readonly baseline: string;
                readonly tasks: readonly {
                    readonly correlationId: string;
                    readonly id: string;
                    readonly title: string;
                    readonly outcome: string;
                    readonly outcomeKey?: string | undefined;
                    readonly acceptance: readonly string[];
                    readonly acceptanceItems?: readonly {
                        readonly id: string;
                        readonly text: string;
                    }[] | undefined;
                    readonly verification: readonly string[];
                    readonly body: string;
                    readonly owner?: string | undefined;
                    readonly dependencies: readonly string[];
                    readonly externalDependencies: readonly string[];
                    readonly intentRefs?: readonly {
                        readonly id: string;
                        readonly role: "constrains" | "implements" | "investigates" | "verifies";
                        readonly target: {
                            readonly type: string;
                            readonly id: string;
                            readonly modelId?: string | undefined;
                        };
                        readonly expectedChecksum?: string | undefined;
                        readonly binding?: {
                            readonly mode: "live" | "pinned";
                            readonly expectedViewTypeId?: string | undefined;
                            readonly expectedRenderer?: "class" | "data-type" | "er" | "estimation" | "graph" | "kanban" | "matrix" | "planning" | "sequence" | "swimlanes" | "table" | "use-case" | undefined;
                            readonly selectedReferences?: readonly string[] | undefined;
                            readonly membershipFingerprint?: string | undefined;
                        } | undefined;
                    }[] | undefined;
                    readonly expectedChecksum?: string | undefined;
                    readonly revisionNote?: string | undefined;
                }[];
                readonly requiredCriteria: readonly {
                    readonly type: "acceptance_test" | "adr" | "contract" | "entity" | "feature" | "interface" | "project" | "project_goal" | "prr" | "scenario" | "scenario_acceptance_criteria" | "scenario_test" | "unit_test";
                    readonly id: string;
                }[];
            };
            readonly order: readonly string[];
            readonly state: "partial" | "published" | "publishing";
            readonly receipts: readonly {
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
        }[] | undefined;
        readonly changeProposals?: readonly {
            readonly id: string;
            readonly rationale: string;
            readonly createdAt: string;
            readonly changes: readonly {
                readonly type: string;
                readonly id: string;
                readonly mode: "create" | "revise";
                readonly expectedChecksum?: string | undefined;
                readonly object: {
                    readonly [x: string]: import("effect/Schema").Json;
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
        }[] | undefined;
        readonly id: string;
        readonly title: string;
        readonly outcome: string;
        readonly acceptance: readonly string[];
        readonly status: "active" | "blocked" | "cancelled" | "completed" | "paused" | "planned";
        readonly owner?: string | undefined;
        readonly nextAction: string;
        readonly blockers: readonly string[];
        readonly verification: {
            readonly state: "failed" | "not-run" | "passed" | "pending";
            readonly note?: string | undefined;
            readonly evidence?: string | undefined;
            readonly testResult?: string | undefined;
            readonly recordedAt?: string | undefined;
        };
        readonly checkpoints: readonly {
            readonly id?: string | undefined;
            readonly note: string;
            readonly recordedAt: string;
            readonly verificationState: "failed" | "not-run" | "passed" | "pending";
            readonly verification?: {
                readonly state: "failed" | "not-run" | "passed" | "pending";
                readonly note?: string | undefined;
                readonly evidence?: string | undefined;
                readonly testResult?: string | undefined;
                readonly recordedAt?: string | undefined;
            } | undefined;
            readonly evidence?: string | undefined;
            readonly testResult?: string | undefined;
        }[];
        readonly relations: {
            readonly parent: string | null;
            readonly dependencies: readonly {
                readonly targetType: "planning_milestone" | "planning_sync_point" | "work_item";
                readonly targetId: string;
                readonly type: "FF" | "FS" | "SF" | "SS";
                readonly lagDays: number;
            }[];
        };
        readonly claim?: {
            readonly token: string;
            readonly owner: string;
            readonly fence: number;
            readonly expiresAt: string;
        } | undefined;
        readonly claimFence?: number | undefined;
        readonly display?: {
            readonly kind: "added" | "clarification" | "deferred" | "delegated" | "na" | "priority" | "waiting";
            readonly note?: string | undefined;
            readonly owner?: string | undefined;
            readonly target?: string | undefined;
            readonly dependency?: string | undefined;
            readonly eta?: string | undefined;
        } | undefined;
        readonly task?: {
            readonly version: 1;
            readonly queueId: string;
            readonly kind: "bug" | "chore" | "epic" | "feature" | "improvement" | "issue" | "spike" | "story" | "task";
            readonly deadline: string | null;
            readonly scheduledAt: string | null;
            readonly startedAt: string | null;
            readonly completedAt: string | null;
            readonly stages: readonly {
                readonly id: string;
                readonly text: string;
                readonly revision: string;
                readonly status: "active" | "blocked" | "done" | "pending" | "review" | "skipped";
                readonly required: boolean;
                readonly note?: string | undefined;
                readonly evidence?: string | undefined;
            }[];
            readonly requiresToFinish: readonly string[];
            readonly relatesTo: readonly string[];
        } | undefined;
    }>[];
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
    observed: number;
    complete: boolean;
    truncated: boolean;
    continuation: {
        offset: number;
    } | null;
}>;
