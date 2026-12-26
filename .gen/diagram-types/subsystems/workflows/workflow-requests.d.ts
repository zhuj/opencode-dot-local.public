import { Schema } from "effect";
export declare const OwnerReadFields: {
    ownerId: Schema.NonEmptyString;
};
export declare const OwnerMutationFields: {
    ownerId: Schema.NonEmptyString;
    requestId: Schema.String;
    expectedChecksum: Schema.optionalKey<Schema.String>;
    claimToken: Schema.optionalKey<Schema.String>;
};
export declare const TargetClaimsSchema: Schema.$Array<Schema.Struct<{
    readonly type: Schema.String;
    readonly id: Schema.NonEmptyString;
    readonly claimToken: Schema.String;
}>>;
export declare const DISCOVERY_CAPTURE_MAX_ENTRIES = 50;
export declare const DISCOVERY_CAPTURE_MAX_BYTES: number;
export declare const DiscoveryCaptureRequestSchema: Schema.Union<readonly [Schema.Struct<{
    readonly ownerId: Schema.NonEmptyString;
    readonly requestId: Schema.String;
    readonly expectedChecksum: Schema.optionalKey<Schema.String>;
    readonly claimToken: Schema.optionalKey<Schema.String>;
    readonly entry: Schema.Struct<{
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
}>, Schema.Struct<{
    readonly ownerId: Schema.NonEmptyString;
    readonly requestId: Schema.String;
    readonly expectedChecksum: Schema.optionalKey<Schema.String>;
    readonly claimToken: Schema.optionalKey<Schema.String>;
    readonly entries: Schema.$Array<Schema.Struct<{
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
    }>>;
}>]>;
export declare const DiscoveryReadRequestSchema: Schema.Struct<{
    readonly ownerId: Schema.NonEmptyString;
    readonly includeHistory: Schema.optionalKey<Schema.Boolean>;
}>;
export declare const PromotionPreviewRequestSchema: Schema.Struct<{
    readonly ownerId: Schema.NonEmptyString;
    readonly id: Schema.String;
    readonly discoveryRevisionIds: Schema.$Array<Schema.String>;
    readonly rationale: Schema.String;
    readonly target: Schema.Struct<{
        readonly type: Schema.String;
        readonly id: Schema.NonEmptyString;
        readonly mode: Schema.Literals<readonly ["create", "revise"]>;
        readonly expectedChecksum: Schema.optionalKey<Schema.String>;
        readonly object: Schema.$Record<Schema.String, Schema.Codec<Schema.Json, Schema.Json, never, never>>;
        readonly body: Schema.String;
    }>;
}>;
export declare const PromotionProposeRequestSchema: Schema.Struct<{
    readonly ownerId: Schema.NonEmptyString;
    readonly requestId: Schema.String;
    readonly expectedChecksum: Schema.optionalKey<Schema.String>;
    readonly claimToken: Schema.optionalKey<Schema.String>;
    readonly id: Schema.String;
    readonly discoveryRevisionIds: Schema.$Array<Schema.String>;
    readonly rationale: Schema.String;
    readonly target: Schema.Struct<{
        readonly type: Schema.String;
        readonly id: Schema.NonEmptyString;
        readonly mode: Schema.Literals<readonly ["create", "revise"]>;
        readonly expectedChecksum: Schema.optionalKey<Schema.String>;
        readonly object: Schema.$Record<Schema.String, Schema.Codec<Schema.Json, Schema.Json, never, never>>;
        readonly body: Schema.String;
    }>;
}>;
export declare const PromotionApplyRequestSchema: Schema.Struct<{
    readonly ownerId: Schema.NonEmptyString;
    readonly requestId: Schema.String;
    readonly expectedChecksum: Schema.optionalKey<Schema.String>;
    readonly claimToken: Schema.optionalKey<Schema.String>;
    readonly id: Schema.String;
}>;
export declare const PromotionRejectRequestSchema: Schema.Struct<{
    readonly ownerId: Schema.NonEmptyString;
    readonly requestId: Schema.String;
    readonly expectedChecksum: Schema.optionalKey<Schema.String>;
    readonly claimToken: Schema.optionalKey<Schema.String>;
    readonly id: Schema.String;
    readonly reason: Schema.String;
}>;
export declare const PlanPreviewRequestSchema: Schema.Struct<{
    readonly ownerId: Schema.NonEmptyString;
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
}>;
export declare const PlanPublishRequestSchema: Schema.Struct<{
    readonly ownerId: Schema.NonEmptyString;
    readonly requestId: Schema.String;
    readonly expectedChecksum: Schema.optionalKey<Schema.String>;
    readonly claimToken: Schema.optionalKey<Schema.String>;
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
    readonly targetClaims: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly type: Schema.String;
        readonly id: Schema.NonEmptyString;
        readonly claimToken: Schema.String;
    }>>>;
}>;
export declare const PlanResumeRequestSchema: Schema.Struct<{
    readonly ownerId: Schema.NonEmptyString;
    readonly requestId: Schema.String;
    readonly expectedChecksum: Schema.optionalKey<Schema.String>;
    readonly claimToken: Schema.optionalKey<Schema.String>;
    readonly id: Schema.String;
    readonly targetClaims: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly type: Schema.String;
        readonly id: Schema.NonEmptyString;
        readonly claimToken: Schema.String;
    }>>>;
}>;
export declare const CandidateContradictionSchema: Schema.Struct<{
    readonly description: Schema.String;
    readonly repairOwner: Schema.Struct<{
        readonly type: Schema.String;
        readonly id: Schema.NonEmptyString;
    }>;
    readonly field: Schema.optionalKey<Schema.String>;
}>;
export declare const PlanAuditRequestSchema: Schema.Struct<{
    readonly ownerId: Schema.NonEmptyString;
    readonly id: Schema.optionalKey<Schema.String>;
    readonly requiredCriteria: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly type: Schema.Literals<readonly ["project", "project_goal", "prr", "feature", "scenario", "scenario_acceptance_criteria", "adr", "contract", "interface", "entity", "unit_test", "scenario_test", "acceptance_test"]>;
        readonly id: Schema.NonEmptyString;
    }>>>;
    readonly maxScan: Schema.optionalKey<Schema.Int>;
    readonly candidateContradictions: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly description: Schema.String;
        readonly repairOwner: Schema.Struct<{
            readonly type: Schema.String;
            readonly id: Schema.NonEmptyString;
        }>;
        readonly field: Schema.optionalKey<Schema.String>;
    }>>>;
}>;
export declare const ChangePreviewRequestSchema: Schema.Struct<{
    readonly ownerId: Schema.NonEmptyString;
    readonly id: Schema.String;
    readonly rationale: Schema.String;
    readonly changes: Schema.$Array<Schema.Struct<{
        readonly type: Schema.String;
        readonly id: Schema.NonEmptyString;
        readonly mode: Schema.Literals<readonly ["create", "revise"]>;
        readonly expectedChecksum: Schema.optionalKey<Schema.String>;
        readonly object: Schema.$Record<Schema.String, Schema.Codec<Schema.Json, Schema.Json, never, never>>;
        readonly body: Schema.String;
    }>>;
    readonly depth: Schema.optionalKey<Schema.Int>;
    readonly maxScan: Schema.optionalKey<Schema.Int>;
}>;
export declare const ChangeProposeRequestSchema: Schema.Struct<{
    readonly ownerId: Schema.NonEmptyString;
    readonly requestId: Schema.String;
    readonly expectedChecksum: Schema.optionalKey<Schema.String>;
    readonly claimToken: Schema.optionalKey<Schema.String>;
    readonly id: Schema.String;
    readonly rationale: Schema.String;
    readonly changes: Schema.$Array<Schema.Struct<{
        readonly type: Schema.String;
        readonly id: Schema.NonEmptyString;
        readonly mode: Schema.Literals<readonly ["create", "revise"]>;
        readonly expectedChecksum: Schema.optionalKey<Schema.String>;
        readonly object: Schema.$Record<Schema.String, Schema.Codec<Schema.Json, Schema.Json, never, never>>;
        readonly body: Schema.String;
    }>>;
    readonly depth: Schema.optionalKey<Schema.Int>;
    readonly maxScan: Schema.optionalKey<Schema.Int>;
}>;
export declare const ChangeApplyRequestSchema: Schema.Struct<{
    readonly ownerId: Schema.NonEmptyString;
    readonly requestId: Schema.String;
    readonly expectedChecksum: Schema.optionalKey<Schema.String>;
    readonly claimToken: Schema.optionalKey<Schema.String>;
    readonly id: Schema.String;
    readonly targetClaims: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly type: Schema.String;
        readonly id: Schema.NonEmptyString;
        readonly claimToken: Schema.String;
    }>>>;
}>;
export declare const ChangeRejectRequestSchema: Schema.Struct<{
    readonly ownerId: Schema.NonEmptyString;
    readonly requestId: Schema.String;
    readonly expectedChecksum: Schema.optionalKey<Schema.String>;
    readonly claimToken: Schema.optionalKey<Schema.String>;
    readonly id: Schema.String;
    readonly reason: Schema.String;
}>;
export declare const ChangeReviewQueueRequestSchema: Schema.Struct<{
    readonly ownerId: Schema.NonEmptyString;
    readonly id: Schema.String;
    readonly asOf: Schema.optionalKey<Schema.String>;
    readonly maxScan: Schema.optionalKey<Schema.Int>;
}>;
export declare const ChangeReviewRecordRequestSchema: Schema.Struct<{
    readonly ownerId: Schema.NonEmptyString;
    readonly requestId: Schema.String;
    readonly expectedChecksum: Schema.optionalKey<Schema.String>;
    readonly claimToken: Schema.optionalKey<Schema.String>;
    readonly id: Schema.String;
    readonly asOf: Schema.optionalKey<Schema.String>;
    readonly maxScan: Schema.optionalKey<Schema.Int>;
    readonly review: Schema.Struct<{
        readonly id: Schema.String;
        readonly candidateId: Schema.String;
        readonly target: Schema.Struct<{
            readonly type: Schema.String;
            readonly id: Schema.NonEmptyString;
        }>;
        readonly sourceChecksum: Schema.optionalKey<Schema.String>;
        readonly outcome: Schema.Literals<readonly ["confirmed", "revise", "dismissed", "deferred"]>;
        readonly note: Schema.String;
    }>;
}>;
export type DiscoveryCaptureRequest = typeof DiscoveryCaptureRequestSchema.Type;
export type PromotionPreviewRequest = typeof PromotionPreviewRequestSchema.Type;
export type PromotionProposeRequest = typeof PromotionProposeRequestSchema.Type;
export type PromotionApplyRequest = typeof PromotionApplyRequestSchema.Type;
export type PlanPreviewRequest = typeof PlanPreviewRequestSchema.Type;
export type PlanPublishRequest = typeof PlanPublishRequestSchema.Type;
export type PlanResumeRequest = typeof PlanResumeRequestSchema.Type;
export type PlanAuditRequest = typeof PlanAuditRequestSchema.Type;
export type ChangePreviewRequest = typeof ChangePreviewRequestSchema.Type;
export type ChangeProposeRequest = typeof ChangeProposeRequestSchema.Type;
export type ChangeApplyRequest = typeof ChangeApplyRequestSchema.Type;
export type TargetClaim = (typeof TargetClaimsSchema.Type)[number];
