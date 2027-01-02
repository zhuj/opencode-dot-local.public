import { Schema } from "effect";
export declare const WorkflowObjectTypeSchema: Schema.String;
export declare const WorkflowObjectReferenceSchema: Schema.Struct<{
    readonly type: Schema.String;
    readonly id: Schema.NonEmptyString;
}>;
export declare const WorkflowSourceRevisionSchema: Schema.Struct<{
    readonly type: Schema.String;
    readonly id: Schema.NonEmptyString;
    readonly checksum: Schema.String;
    readonly path: Schema.String;
}>;
export declare const WorkflowReceiptSchema: Schema.Struct<{
    readonly requestId: Schema.String;
    readonly payloadHash: Schema.String;
    readonly type: Schema.String;
    readonly id: Schema.NonEmptyString;
    readonly checksum: Schema.NullOr<Schema.String>;
    readonly recordedAt: Schema.String;
}>;
export declare const DiscoveryProvenanceSchema: Schema.Struct<{
    readonly kind: Schema.Literals<readonly ["user", "document", "tool", "agent"]>;
    readonly reference: Schema.String;
    readonly checksum: Schema.optionalKey<Schema.String>;
    readonly locator: Schema.optionalKey<Schema.String>;
}>;
export declare const DiscoveryEntryInputSchema: Schema.Struct<{
    readonly id: Schema.String;
    readonly revisionId: Schema.String;
    readonly kind: Schema.Literals<readonly ["question", "answer", "assumption", "option", "issue", "conclusion"]>;
    readonly epistemic: Schema.Literals<readonly ["user-requirement", "observation", "hypothesis", "agent-proposal", "accepted-decision"]>;
    readonly text: Schema.String;
    readonly sources: Schema.$Array<Schema.Struct<{
        readonly kind: Schema.Literals<readonly ["user", "document", "tool", "agent"]>;
        readonly reference: Schema.String;
        readonly checksum: Schema.optionalKey<Schema.String>;
        readonly locator: Schema.optionalKey<Schema.String>;
    }>>;
    readonly questionId: Schema.optionalKey<Schema.String>;
    readonly supersedes: Schema.optionalKey<Schema.String>;
    readonly contradicts: Schema.$Array<Schema.String>;
    readonly resolution: Schema.Literals<readonly ["unresolved", "answered", "resolved"]>;
}>;
export declare const DiscoveryEntrySchema: Schema.Struct<{
    readonly id: Schema.String;
    readonly revisionId: Schema.String;
    readonly kind: Schema.Literals<readonly ["question", "answer", "assumption", "option", "issue", "conclusion"]>;
    readonly epistemic: Schema.Literals<readonly ["user-requirement", "observation", "hypothesis", "agent-proposal", "accepted-decision"]>;
    readonly text: Schema.String;
    readonly sources: Schema.$Array<Schema.Struct<{
        readonly kind: Schema.Literals<readonly ["user", "document", "tool", "agent"]>;
        readonly reference: Schema.String;
        readonly checksum: Schema.optionalKey<Schema.String>;
        readonly locator: Schema.optionalKey<Schema.String>;
    }>>;
    readonly questionId: Schema.optionalKey<Schema.String>;
    readonly supersedes: Schema.optionalKey<Schema.String>;
    readonly contradicts: Schema.$Array<Schema.String>;
    readonly resolution: Schema.Literals<readonly ["unresolved", "answered", "resolved"]>;
    readonly recordedAt: Schema.String;
}>;
/** Target snapshots are decoded against the registered schema before capture and again at apply. */
export declare const WorkflowTargetChangeSchema: Schema.Struct<{
    readonly type: Schema.String;
    readonly id: Schema.NonEmptyString;
    readonly mode: Schema.Literals<readonly ["create", "revise"]>;
    readonly expectedChecksum: Schema.optionalKey<Schema.String>;
    readonly object: Schema.$Record<Schema.String, Schema.Codec<Schema.Json, Schema.Json, never, never>>;
    readonly body: Schema.String;
}>;
export declare const WorkflowReviewOutcomeSchema: Schema.Struct<{
    readonly id: Schema.String;
    readonly candidateId: Schema.String;
    readonly target: Schema.Struct<{
        readonly type: Schema.String;
        readonly id: Schema.NonEmptyString;
    }>;
    readonly sourceChecksum: Schema.optionalKey<Schema.String>;
    readonly outcome: Schema.Literals<readonly ["confirmed", "revise", "dismissed", "deferred"]>;
    readonly note: Schema.String;
    readonly recordedAt: Schema.String;
}>;
export declare const PromotionSchema: Schema.Struct<{
    readonly id: Schema.String;
    readonly rationale: Schema.String;
    readonly discoveryRevisionIds: Schema.$Array<Schema.String>;
    readonly discoveryRevisions: Schema.$Array<Schema.Struct<{
        readonly revisionId: Schema.String;
        readonly checksum: Schema.String;
    }>>;
    readonly source: Schema.Struct<{
        readonly type: Schema.String;
        readonly id: Schema.NonEmptyString;
        readonly checksum: Schema.String;
        readonly path: Schema.String;
    }>;
    readonly target: Schema.Struct<{
        readonly type: Schema.String;
        readonly id: Schema.NonEmptyString;
        readonly mode: Schema.Literals<readonly ["create", "revise"]>;
        readonly expectedChecksum: Schema.optionalKey<Schema.String>;
        readonly object: Schema.$Record<Schema.String, Schema.Codec<Schema.Json, Schema.Json, never, never>>;
        readonly body: Schema.String;
    }>;
    readonly createdAt: Schema.String;
    readonly status: Schema.Literals<readonly ["proposed", "applying", "partial", "applied", "rejected"]>;
    readonly receipt: Schema.optionalKey<Schema.Struct<{
        readonly requestId: Schema.String;
        readonly payloadHash: Schema.String;
        readonly type: Schema.String;
        readonly id: Schema.NonEmptyString;
        readonly checksum: Schema.NullOr<Schema.String>;
        readonly recordedAt: Schema.String;
    }>>;
    readonly rejection: Schema.optionalKey<Schema.String>;
}>;
export declare const PlanTaskSchema: Schema.Struct<{
    readonly correlationId: Schema.String;
    readonly id: Schema.NonEmptyString;
    readonly title: Schema.String;
    readonly outcome: Schema.String;
    readonly outcomeKey: Schema.optionalKey<Schema.String>;
    readonly acceptance: Schema.$Array<Schema.String>;
    readonly acceptanceItems: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly id: Schema.String;
        readonly text: Schema.String;
    }>>>;
    readonly verification: Schema.$Array<Schema.String>;
    readonly body: Schema.String;
    readonly owner: Schema.optionalKey<Schema.String>;
    readonly dependencies: Schema.$Array<Schema.String>;
    readonly externalDependencies: Schema.$Array<Schema.NonEmptyString>;
    readonly intentRefs: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly id: Schema.String;
        readonly role: Schema.Literals<readonly ["implements", "investigates", "verifies", "constrains"]>;
        readonly target: Schema.Struct<{
            readonly type: Schema.Union<readonly [Schema.Literals<readonly ["project", "project_goal", "prr", "feature", "scenario", "scenario_acceptance_criteria", "adr", "contract", "interface", "entity", "unit_test", "scenario_test", "acceptance_test"]>, Schema.String, Schema.Literal<"view">]>;
            readonly id: Schema.String;
            readonly modelId: Schema.optionalKey<Schema.String>;
        }>;
        readonly expectedChecksum: Schema.optionalKey<Schema.String>;
        readonly binding: Schema.optionalKey<Schema.Struct<{
            readonly mode: Schema.Literals<readonly ["live", "pinned"]>;
            readonly expectedViewTypeId: Schema.optionalKey<Schema.String>;
            readonly expectedRenderer: Schema.optionalKey<Schema.Literals<readonly ["graph", "estimation", "planning", "use-case", "data-type", "class", "sequence", "er", "table", "matrix", "kanban", "swimlanes"]>>;
            readonly selectedReferences: Schema.optionalKey<Schema.$Array<Schema.String>>;
            readonly membershipFingerprint: Schema.optionalKey<Schema.String>;
        }>>;
    }>>>;
    readonly expectedChecksum: Schema.optionalKey<Schema.String>;
    readonly revisionNote: Schema.optionalKey<Schema.String>;
}>;
export declare const PlanContractSchema: Schema.Struct<{
    readonly id: Schema.String;
    readonly title: Schema.String;
    readonly baseline: Schema.String;
    readonly tasks: Schema.$Array<Schema.Struct<{
        readonly correlationId: Schema.String;
        readonly id: Schema.NonEmptyString;
        readonly title: Schema.String;
        readonly outcome: Schema.String;
        readonly outcomeKey: Schema.optionalKey<Schema.String>;
        readonly acceptance: Schema.$Array<Schema.String>;
        readonly acceptanceItems: Schema.optionalKey<Schema.$Array<Schema.Struct<{
            readonly id: Schema.String;
            readonly text: Schema.String;
        }>>>;
        readonly verification: Schema.$Array<Schema.String>;
        readonly body: Schema.String;
        readonly owner: Schema.optionalKey<Schema.String>;
        readonly dependencies: Schema.$Array<Schema.String>;
        readonly externalDependencies: Schema.$Array<Schema.NonEmptyString>;
        readonly intentRefs: Schema.optionalKey<Schema.$Array<Schema.Struct<{
            readonly id: Schema.String;
            readonly role: Schema.Literals<readonly ["implements", "investigates", "verifies", "constrains"]>;
            readonly target: Schema.Struct<{
                readonly type: Schema.Union<readonly [Schema.Literals<readonly ["project", "project_goal", "prr", "feature", "scenario", "scenario_acceptance_criteria", "adr", "contract", "interface", "entity", "unit_test", "scenario_test", "acceptance_test"]>, Schema.String, Schema.Literal<"view">]>;
                readonly id: Schema.String;
                readonly modelId: Schema.optionalKey<Schema.String>;
            }>;
            readonly expectedChecksum: Schema.optionalKey<Schema.String>;
            readonly binding: Schema.optionalKey<Schema.Struct<{
                readonly mode: Schema.Literals<readonly ["live", "pinned"]>;
                readonly expectedViewTypeId: Schema.optionalKey<Schema.String>;
                readonly expectedRenderer: Schema.optionalKey<Schema.Literals<readonly ["graph", "estimation", "planning", "use-case", "data-type", "class", "sequence", "er", "table", "matrix", "kanban", "swimlanes"]>>;
                readonly selectedReferences: Schema.optionalKey<Schema.$Array<Schema.String>>;
                readonly membershipFingerprint: Schema.optionalKey<Schema.String>;
            }>>;
        }>>>;
        readonly expectedChecksum: Schema.optionalKey<Schema.String>;
        readonly revisionNote: Schema.optionalKey<Schema.String>;
    }>>;
    readonly requiredCriteria: Schema.$Array<Schema.Struct<{
        readonly type: Schema.Literals<readonly ["project", "project_goal", "prr", "feature", "scenario", "scenario_acceptance_criteria", "adr", "contract", "interface", "entity", "unit_test", "scenario_test", "acceptance_test"]>;
        readonly id: Schema.NonEmptyString;
    }>>;
}>;
export declare const PublicationReceiptSchema: Schema.Struct<{
    readonly stepId: Schema.String;
    readonly receipt: Schema.Struct<{
        readonly requestId: Schema.String;
        readonly payloadHash: Schema.String;
        readonly type: Schema.String;
        readonly id: Schema.NonEmptyString;
        readonly checksum: Schema.NullOr<Schema.String>;
        readonly recordedAt: Schema.String;
    }>;
}>;
export declare const PublicationSchema: Schema.Struct<{
    readonly id: Schema.String;
    readonly fingerprint: Schema.String;
    readonly createdAt: Schema.String;
    readonly plan: Schema.Struct<{
        readonly id: Schema.String;
        readonly title: Schema.String;
        readonly baseline: Schema.String;
        readonly tasks: Schema.$Array<Schema.Struct<{
            readonly correlationId: Schema.String;
            readonly id: Schema.NonEmptyString;
            readonly title: Schema.String;
            readonly outcome: Schema.String;
            readonly outcomeKey: Schema.optionalKey<Schema.String>;
            readonly acceptance: Schema.$Array<Schema.String>;
            readonly acceptanceItems: Schema.optionalKey<Schema.$Array<Schema.Struct<{
                readonly id: Schema.String;
                readonly text: Schema.String;
            }>>>;
            readonly verification: Schema.$Array<Schema.String>;
            readonly body: Schema.String;
            readonly owner: Schema.optionalKey<Schema.String>;
            readonly dependencies: Schema.$Array<Schema.String>;
            readonly externalDependencies: Schema.$Array<Schema.NonEmptyString>;
            readonly intentRefs: Schema.optionalKey<Schema.$Array<Schema.Struct<{
                readonly id: Schema.String;
                readonly role: Schema.Literals<readonly ["implements", "investigates", "verifies", "constrains"]>;
                readonly target: Schema.Struct<{
                    readonly type: Schema.Union<readonly [Schema.Literals<readonly ["project", "project_goal", "prr", "feature", "scenario", "scenario_acceptance_criteria", "adr", "contract", "interface", "entity", "unit_test", "scenario_test", "acceptance_test"]>, Schema.String, Schema.Literal<"view">]>;
                    readonly id: Schema.String;
                    readonly modelId: Schema.optionalKey<Schema.String>;
                }>;
                readonly expectedChecksum: Schema.optionalKey<Schema.String>;
                readonly binding: Schema.optionalKey<Schema.Struct<{
                    readonly mode: Schema.Literals<readonly ["live", "pinned"]>;
                    readonly expectedViewTypeId: Schema.optionalKey<Schema.String>;
                    readonly expectedRenderer: Schema.optionalKey<Schema.Literals<readonly ["graph", "estimation", "planning", "use-case", "data-type", "class", "sequence", "er", "table", "matrix", "kanban", "swimlanes"]>>;
                    readonly selectedReferences: Schema.optionalKey<Schema.$Array<Schema.String>>;
                    readonly membershipFingerprint: Schema.optionalKey<Schema.String>;
                }>>;
            }>>>;
            readonly expectedChecksum: Schema.optionalKey<Schema.String>;
            readonly revisionNote: Schema.optionalKey<Schema.String>;
        }>>;
        readonly requiredCriteria: Schema.$Array<Schema.Struct<{
            readonly type: Schema.Literals<readonly ["project", "project_goal", "prr", "feature", "scenario", "scenario_acceptance_criteria", "adr", "contract", "interface", "entity", "unit_test", "scenario_test", "acceptance_test"]>;
            readonly id: Schema.NonEmptyString;
        }>>;
    }>;
    readonly order: Schema.$Array<Schema.String>;
    readonly state: Schema.Literals<readonly ["publishing", "partial", "published"]>;
    readonly receipts: Schema.$Array<Schema.Struct<{
        readonly stepId: Schema.String;
        readonly receipt: Schema.Struct<{
            readonly requestId: Schema.String;
            readonly payloadHash: Schema.String;
            readonly type: Schema.String;
            readonly id: Schema.NonEmptyString;
            readonly checksum: Schema.NullOr<Schema.String>;
            readonly recordedAt: Schema.String;
        }>;
    }>>;
}>;
export declare const WorkflowFindingSchema: Schema.Struct<{
    readonly code: Schema.String;
    readonly message: Schema.String;
    readonly repairOwner: Schema.Struct<{
        readonly type: Schema.String;
        readonly id: Schema.NonEmptyString;
    }>;
    readonly field: Schema.optionalKey<Schema.String>;
    readonly category: Schema.Literals<readonly ["structural", "candidate-semantic"]>;
    readonly severity: Schema.Literals<readonly ["error", "warning", "info"]>;
}>;
export declare const ImpactCandidateSchema: Schema.Struct<{
    readonly type: Schema.String;
    readonly id: Schema.NonEmptyString;
    readonly checksum: Schema.String;
    readonly path: Schema.String;
    readonly reasons: Schema.$Array<Schema.String>;
}>;
export declare const ChangeImpactSchema: Schema.Struct<{
    readonly observedAt: Schema.String;
    readonly roots: Schema.$Array<Schema.Struct<{
        readonly type: Schema.String;
        readonly id: Schema.NonEmptyString;
        readonly checksum: Schema.String;
        readonly path: Schema.String;
    }>>;
    readonly affected: Schema.$Array<Schema.Struct<{
        readonly type: Schema.String;
        readonly id: Schema.NonEmptyString;
        readonly checksum: Schema.String;
        readonly path: Schema.String;
        readonly reasons: Schema.$Array<Schema.String>;
    }>>;
    readonly findings: Schema.$Array<Schema.Struct<{
        readonly code: Schema.String;
        readonly message: Schema.String;
        readonly repairOwner: Schema.Struct<{
            readonly type: Schema.String;
            readonly id: Schema.NonEmptyString;
        }>;
        readonly field: Schema.optionalKey<Schema.String>;
        readonly category: Schema.Literals<readonly ["structural", "candidate-semantic"]>;
        readonly severity: Schema.Literals<readonly ["error", "warning", "info"]>;
    }>>;
    readonly depth: Schema.Int;
    readonly maxScan: Schema.Int;
    readonly complete: Schema.Boolean;
    readonly truncated: Schema.Boolean;
    readonly exhaustive: Schema.Literal<false>;
    readonly snapshot: Schema.Literal<false>;
}>;
export declare const ChangeProposalSchema: Schema.Struct<{
    readonly id: Schema.String;
    readonly rationale: Schema.String;
    readonly createdAt: Schema.String;
    readonly changes: Schema.$Array<Schema.Struct<{
        readonly type: Schema.String;
        readonly id: Schema.NonEmptyString;
        readonly mode: Schema.Literals<readonly ["create", "revise"]>;
        readonly expectedChecksum: Schema.optionalKey<Schema.String>;
        readonly object: Schema.$Record<Schema.String, Schema.Codec<Schema.Json, Schema.Json, never, never>>;
        readonly body: Schema.String;
    }>>;
    readonly impact: Schema.Struct<{
        readonly observedAt: Schema.String;
        readonly roots: Schema.$Array<Schema.Struct<{
            readonly type: Schema.String;
            readonly id: Schema.NonEmptyString;
            readonly checksum: Schema.String;
            readonly path: Schema.String;
        }>>;
        readonly affected: Schema.$Array<Schema.Struct<{
            readonly type: Schema.String;
            readonly id: Schema.NonEmptyString;
            readonly checksum: Schema.String;
            readonly path: Schema.String;
            readonly reasons: Schema.$Array<Schema.String>;
        }>>;
        readonly findings: Schema.$Array<Schema.Struct<{
            readonly code: Schema.String;
            readonly message: Schema.String;
            readonly repairOwner: Schema.Struct<{
                readonly type: Schema.String;
                readonly id: Schema.NonEmptyString;
            }>;
            readonly field: Schema.optionalKey<Schema.String>;
            readonly category: Schema.Literals<readonly ["structural", "candidate-semantic"]>;
            readonly severity: Schema.Literals<readonly ["error", "warning", "info"]>;
        }>>;
        readonly depth: Schema.Int;
        readonly maxScan: Schema.Int;
        readonly complete: Schema.Boolean;
        readonly truncated: Schema.Boolean;
        readonly exhaustive: Schema.Literal<false>;
        readonly snapshot: Schema.Literal<false>;
    }>;
    readonly status: Schema.Literals<readonly ["proposed", "rejected", "applying", "partial", "applied"]>;
    readonly receipts: Schema.$Array<Schema.Struct<{
        readonly requestId: Schema.String;
        readonly payloadHash: Schema.String;
        readonly type: Schema.String;
        readonly id: Schema.NonEmptyString;
        readonly checksum: Schema.NullOr<Schema.String>;
        readonly recordedAt: Schema.String;
    }>>;
    readonly reviews: Schema.$Array<Schema.Struct<{
        readonly id: Schema.String;
        readonly candidateId: Schema.String;
        readonly target: Schema.Struct<{
            readonly type: Schema.String;
            readonly id: Schema.NonEmptyString;
        }>;
        readonly sourceChecksum: Schema.optionalKey<Schema.String>;
        readonly outcome: Schema.Literals<readonly ["confirmed", "revise", "dismissed", "deferred"]>;
        readonly note: Schema.String;
        readonly recordedAt: Schema.String;
    }>>;
    readonly rejection: Schema.optionalKey<Schema.String>;
}>;
export declare const WorkflowRecordFields: {
    outcomeKey: Schema.optionalKey<Schema.String>;
    discoveryEntries: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly id: Schema.String;
        readonly revisionId: Schema.String;
        readonly kind: Schema.Literals<readonly ["question", "answer", "assumption", "option", "issue", "conclusion"]>;
        readonly epistemic: Schema.Literals<readonly ["user-requirement", "observation", "hypothesis", "agent-proposal", "accepted-decision"]>;
        readonly text: Schema.String;
        readonly sources: Schema.$Array<Schema.Struct<{
            readonly kind: Schema.Literals<readonly ["user", "document", "tool", "agent"]>;
            readonly reference: Schema.String;
            readonly checksum: Schema.optionalKey<Schema.String>;
            readonly locator: Schema.optionalKey<Schema.String>;
        }>>;
        readonly questionId: Schema.optionalKey<Schema.String>;
        readonly supersedes: Schema.optionalKey<Schema.String>;
        readonly contradicts: Schema.$Array<Schema.String>;
        readonly resolution: Schema.Literals<readonly ["unresolved", "answered", "resolved"]>;
        readonly recordedAt: Schema.String;
    }>>>;
    promotions: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly id: Schema.String;
        readonly rationale: Schema.String;
        readonly discoveryRevisionIds: Schema.$Array<Schema.String>;
        readonly discoveryRevisions: Schema.$Array<Schema.Struct<{
            readonly revisionId: Schema.String;
            readonly checksum: Schema.String;
        }>>;
        readonly source: Schema.Struct<{
            readonly type: Schema.String;
            readonly id: Schema.NonEmptyString;
            readonly checksum: Schema.String;
            readonly path: Schema.String;
        }>;
        readonly target: Schema.Struct<{
            readonly type: Schema.String;
            readonly id: Schema.NonEmptyString;
            readonly mode: Schema.Literals<readonly ["create", "revise"]>;
            readonly expectedChecksum: Schema.optionalKey<Schema.String>;
            readonly object: Schema.$Record<Schema.String, Schema.Codec<Schema.Json, Schema.Json, never, never>>;
            readonly body: Schema.String;
        }>;
        readonly createdAt: Schema.String;
        readonly status: Schema.Literals<readonly ["proposed", "applying", "partial", "applied", "rejected"]>;
        readonly receipt: Schema.optionalKey<Schema.Struct<{
            readonly requestId: Schema.String;
            readonly payloadHash: Schema.String;
            readonly type: Schema.String;
            readonly id: Schema.NonEmptyString;
            readonly checksum: Schema.NullOr<Schema.String>;
            readonly recordedAt: Schema.String;
        }>>;
        readonly rejection: Schema.optionalKey<Schema.String>;
    }>>>;
    publications: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly id: Schema.String;
        readonly fingerprint: Schema.String;
        readonly createdAt: Schema.String;
        readonly plan: Schema.Struct<{
            readonly id: Schema.String;
            readonly title: Schema.String;
            readonly baseline: Schema.String;
            readonly tasks: Schema.$Array<Schema.Struct<{
                readonly correlationId: Schema.String;
                readonly id: Schema.NonEmptyString;
                readonly title: Schema.String;
                readonly outcome: Schema.String;
                readonly outcomeKey: Schema.optionalKey<Schema.String>;
                readonly acceptance: Schema.$Array<Schema.String>;
                readonly acceptanceItems: Schema.optionalKey<Schema.$Array<Schema.Struct<{
                    readonly id: Schema.String;
                    readonly text: Schema.String;
                }>>>;
                readonly verification: Schema.$Array<Schema.String>;
                readonly body: Schema.String;
                readonly owner: Schema.optionalKey<Schema.String>;
                readonly dependencies: Schema.$Array<Schema.String>;
                readonly externalDependencies: Schema.$Array<Schema.NonEmptyString>;
                readonly intentRefs: Schema.optionalKey<Schema.$Array<Schema.Struct<{
                    readonly id: Schema.String;
                    readonly role: Schema.Literals<readonly ["implements", "investigates", "verifies", "constrains"]>;
                    readonly target: Schema.Struct<{
                        readonly type: Schema.Union<readonly [Schema.Literals<readonly ["project", "project_goal", "prr", "feature", "scenario", "scenario_acceptance_criteria", "adr", "contract", "interface", "entity", "unit_test", "scenario_test", "acceptance_test"]>, Schema.String, Schema.Literal<"view">]>;
                        readonly id: Schema.String;
                        readonly modelId: Schema.optionalKey<Schema.String>;
                    }>;
                    readonly expectedChecksum: Schema.optionalKey<Schema.String>;
                    readonly binding: Schema.optionalKey<Schema.Struct<{
                        readonly mode: Schema.Literals<readonly ["live", "pinned"]>;
                        readonly expectedViewTypeId: Schema.optionalKey<Schema.String>;
                        readonly expectedRenderer: Schema.optionalKey<Schema.Literals<readonly ["graph", "estimation", "planning", "use-case", "data-type", "class", "sequence", "er", "table", "matrix", "kanban", "swimlanes"]>>;
                        readonly selectedReferences: Schema.optionalKey<Schema.$Array<Schema.String>>;
                        readonly membershipFingerprint: Schema.optionalKey<Schema.String>;
                    }>>;
                }>>>;
                readonly expectedChecksum: Schema.optionalKey<Schema.String>;
                readonly revisionNote: Schema.optionalKey<Schema.String>;
            }>>;
            readonly requiredCriteria: Schema.$Array<Schema.Struct<{
                readonly type: Schema.Literals<readonly ["project", "project_goal", "prr", "feature", "scenario", "scenario_acceptance_criteria", "adr", "contract", "interface", "entity", "unit_test", "scenario_test", "acceptance_test"]>;
                readonly id: Schema.NonEmptyString;
            }>>;
        }>;
        readonly order: Schema.$Array<Schema.String>;
        readonly state: Schema.Literals<readonly ["publishing", "partial", "published"]>;
        readonly receipts: Schema.$Array<Schema.Struct<{
            readonly stepId: Schema.String;
            readonly receipt: Schema.Struct<{
                readonly requestId: Schema.String;
                readonly payloadHash: Schema.String;
                readonly type: Schema.String;
                readonly id: Schema.NonEmptyString;
                readonly checksum: Schema.NullOr<Schema.String>;
                readonly recordedAt: Schema.String;
            }>;
        }>>;
    }>>>;
    changeProposals: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly id: Schema.String;
        readonly rationale: Schema.String;
        readonly createdAt: Schema.String;
        readonly changes: Schema.$Array<Schema.Struct<{
            readonly type: Schema.String;
            readonly id: Schema.NonEmptyString;
            readonly mode: Schema.Literals<readonly ["create", "revise"]>;
            readonly expectedChecksum: Schema.optionalKey<Schema.String>;
            readonly object: Schema.$Record<Schema.String, Schema.Codec<Schema.Json, Schema.Json, never, never>>;
            readonly body: Schema.String;
        }>>;
        readonly impact: Schema.Struct<{
            readonly observedAt: Schema.String;
            readonly roots: Schema.$Array<Schema.Struct<{
                readonly type: Schema.String;
                readonly id: Schema.NonEmptyString;
                readonly checksum: Schema.String;
                readonly path: Schema.String;
            }>>;
            readonly affected: Schema.$Array<Schema.Struct<{
                readonly type: Schema.String;
                readonly id: Schema.NonEmptyString;
                readonly checksum: Schema.String;
                readonly path: Schema.String;
                readonly reasons: Schema.$Array<Schema.String>;
            }>>;
            readonly findings: Schema.$Array<Schema.Struct<{
                readonly code: Schema.String;
                readonly message: Schema.String;
                readonly repairOwner: Schema.Struct<{
                    readonly type: Schema.String;
                    readonly id: Schema.NonEmptyString;
                }>;
                readonly field: Schema.optionalKey<Schema.String>;
                readonly category: Schema.Literals<readonly ["structural", "candidate-semantic"]>;
                readonly severity: Schema.Literals<readonly ["error", "warning", "info"]>;
            }>>;
            readonly depth: Schema.Int;
            readonly maxScan: Schema.Int;
            readonly complete: Schema.Boolean;
            readonly truncated: Schema.Boolean;
            readonly exhaustive: Schema.Literal<false>;
            readonly snapshot: Schema.Literal<false>;
        }>;
        readonly status: Schema.Literals<readonly ["proposed", "rejected", "applying", "partial", "applied"]>;
        readonly receipts: Schema.$Array<Schema.Struct<{
            readonly requestId: Schema.String;
            readonly payloadHash: Schema.String;
            readonly type: Schema.String;
            readonly id: Schema.NonEmptyString;
            readonly checksum: Schema.NullOr<Schema.String>;
            readonly recordedAt: Schema.String;
        }>>;
        readonly reviews: Schema.$Array<Schema.Struct<{
            readonly id: Schema.String;
            readonly candidateId: Schema.String;
            readonly target: Schema.Struct<{
                readonly type: Schema.String;
                readonly id: Schema.NonEmptyString;
            }>;
            readonly sourceChecksum: Schema.optionalKey<Schema.String>;
            readonly outcome: Schema.Literals<readonly ["confirmed", "revise", "dismissed", "deferred"]>;
            readonly note: Schema.String;
            readonly recordedAt: Schema.String;
        }>>;
        readonly rejection: Schema.optionalKey<Schema.String>;
    }>>>;
};
export type DiscoveryEntryInput = typeof DiscoveryEntryInputSchema.Type;
export type DiscoveryEntry = typeof DiscoveryEntrySchema.Type;
export type WorkflowTargetChange = typeof WorkflowTargetChangeSchema.Type;
export type WorkflowSourceRevision = typeof WorkflowSourceRevisionSchema.Type;
export type WorkflowReceipt = typeof WorkflowReceiptSchema.Type;
export type Promotion = typeof PromotionSchema.Type;
export type PlanTask = typeof PlanTaskSchema.Type;
export type PlanContract = typeof PlanContractSchema.Type;
export type Publication = typeof PublicationSchema.Type;
export type WorkflowFinding = typeof WorkflowFindingSchema.Type;
export type ChangeImpact = typeof ChangeImpactSchema.Type;
export type ChangeProposal = typeof ChangeProposalSchema.Type;
export type ImpactCandidate = typeof ImpactCandidateSchema.Type;
