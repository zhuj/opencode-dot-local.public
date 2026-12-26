import { Schema } from "effect";
export declare const WorkItemIDSchema: Schema.NonEmptyString;
export declare const PlanningMilestoneIDSchema: Schema.NonEmptyString;
export declare const PlanningSyncPointIDSchema: Schema.NonEmptyString;
export declare const WorkStatusSchema: Schema.Literals<readonly ["planned", "active", "paused", "blocked", "completed", "cancelled"]>;
export declare const VerificationStateSchema: Schema.Literals<readonly ["pending", "not-run", "passed", "failed"]>;
export declare const progressText: (maximum: number) => Schema.String;
export declare const ProgressVerificationFields: {
    state: Schema.Literals<readonly ["pending", "not-run", "passed", "failed"]>;
    note: Schema.optionalKey<Schema.String>;
    evidence: Schema.optionalKey<Schema.String>;
    testResult: Schema.optionalKey<Schema.String>;
};
export declare const ProgressVerificationSchema: Schema.Struct<{
    readonly state: Schema.Literals<readonly ["pending", "not-run", "passed", "failed"]>;
    readonly note: Schema.optionalKey<Schema.String>;
    readonly evidence: Schema.optionalKey<Schema.String>;
    readonly testResult: Schema.optionalKey<Schema.String>;
    readonly recordedAt: Schema.optionalKey<Schema.String>;
}>;
export declare const ProgressCheckpointSchema: Schema.Struct<{
    readonly id: Schema.optionalKey<Schema.String>;
    readonly note: Schema.String;
    readonly recordedAt: Schema.String;
    readonly verificationState: Schema.Literals<readonly ["pending", "not-run", "passed", "failed"]>;
    readonly verification: Schema.optionalKey<Schema.Struct<{
        readonly state: Schema.Literals<readonly ["pending", "not-run", "passed", "failed"]>;
        readonly note: Schema.optionalKey<Schema.String>;
        readonly evidence: Schema.optionalKey<Schema.String>;
        readonly testResult: Schema.optionalKey<Schema.String>;
        readonly recordedAt: Schema.optionalKey<Schema.String>;
    }>>;
    readonly evidence: Schema.optionalKey<Schema.String>;
    readonly testResult: Schema.optionalKey<Schema.String>;
}>;
export declare const DependencyTargetTypeSchema: Schema.Literals<readonly ["work_item", "planning_milestone", "planning_sync_point"]>;
export type DependencyTargetType = typeof DependencyTargetTypeSchema.Type;
export declare const DependencyTypeSchema: Schema.Literals<readonly ["FS", "SS", "FF", "SF"]>;
export type DependencyType = typeof DependencyTypeSchema.Type;
/**
 * One typed dependency edge owned by a work item, milestone or sync point.
 * The direction is owner (dependent) -> target (prerequisite), matching the
 * `dependencies:dependsOn` vocabulary description ("Connect an item to its
 * prerequisite", src/subsystems/dependencies/vocabulary.ts:28).
 */
export declare const DependencySchema: Schema.Struct<{
    readonly targetType: Schema.Literals<readonly ["work_item", "planning_milestone", "planning_sync_point"]>;
    readonly targetId: Schema.Union<readonly [Schema.NonEmptyString, Schema.NonEmptyString, Schema.NonEmptyString]>;
    readonly type: Schema.Literals<readonly ["FS", "SS", "FF", "SF"]>;
    readonly lagDays: Schema.Int;
}>;
export type Dependency = typeof DependencySchema.Type;
export declare const dependencyTriple: (dependency: Dependency) => string;
export declare const DependenciesSchema: Schema.$Array<Schema.Struct<{
    readonly targetType: Schema.Literals<readonly ["work_item", "planning_milestone", "planning_sync_point"]>;
    readonly targetId: Schema.Union<readonly [Schema.NonEmptyString, Schema.NonEmptyString, Schema.NonEmptyString]>;
    readonly type: Schema.Literals<readonly ["FS", "SS", "FF", "SF"]>;
    readonly lagDays: Schema.Int;
}>>;
/** Request-side dependency input: `type` defaults to FS and `lagDays` to 0 at the mutation boundary. */
export declare const DependencyInputSchema: Schema.Struct<{
    readonly targetType: Schema.Literals<readonly ["work_item", "planning_milestone", "planning_sync_point"]>;
    readonly targetId: Schema.Union<readonly [Schema.NonEmptyString, Schema.NonEmptyString, Schema.NonEmptyString]>;
    readonly type: Schema.optionalKey<Schema.Literals<readonly ["FS", "SS", "FF", "SF"]>>;
    readonly lagDays: Schema.optionalKey<Schema.Int>;
}>;
export type DependencyInput = typeof DependencyInputSchema.Type;
export declare function fsWorkItemDependency(targetId: string): Dependency;
export declare const WorkItemRelationsSchema: Schema.Struct<{
    readonly parent: Schema.NullOr<Schema.NonEmptyString>;
    readonly dependencies: Schema.$Array<Schema.Struct<{
        readonly targetType: Schema.Literals<readonly ["work_item", "planning_milestone", "planning_sync_point"]>;
        readonly targetId: Schema.Union<readonly [Schema.NonEmptyString, Schema.NonEmptyString, Schema.NonEmptyString]>;
        readonly type: Schema.Literals<readonly ["FS", "SS", "FF", "SF"]>;
        readonly lagDays: Schema.Int;
    }>>;
}>;
export declare const PlanningDependenciesRelationsSchema: Schema.Struct<{
    readonly dependencies: Schema.$Array<Schema.Struct<{
        readonly targetType: Schema.Literals<readonly ["work_item", "planning_milestone", "planning_sync_point"]>;
        readonly targetId: Schema.Union<readonly [Schema.NonEmptyString, Schema.NonEmptyString, Schema.NonEmptyString]>;
        readonly type: Schema.Literals<readonly ["FS", "SS", "FF", "SF"]>;
        readonly lagDays: Schema.Int;
    }>>;
}>;
export declare const ReadinessTargetTypeSchema: Schema.Literals<readonly ["work_item", "planning_milestone"]>;
export type ReadinessTargetType = typeof ReadinessTargetTypeSchema.Type;
export declare const ReadinessDecisionSchema: Schema.Literals<readonly ["pending", "accepted", "rejected"]>;
export type ReadinessDecision = typeof ReadinessDecisionSchema.Type;
export declare const ReadinessInputSchema: Schema.Struct<{
    readonly targetType: Schema.Literals<readonly ["work_item", "planning_milestone"]>;
    readonly targetId: Schema.Union<readonly [Schema.NonEmptyString, Schema.NonEmptyString]>;
    readonly required: Schema.Boolean;
    readonly decision: Schema.Literals<readonly ["pending", "accepted", "rejected"]>;
    readonly evidence: Schema.optionalKey<Schema.String>;
    readonly pinnedTarget: Schema.optionalKey<Schema.$Record<Schema.String, Schema.Any>>;
    readonly recordedAt: Schema.optionalKey<Schema.String>;
}>;
export type ReadinessInput = typeof ReadinessInputSchema.Type;
export declare const ReadinessInputsSchema: Schema.$Array<Schema.Struct<{
    readonly targetType: Schema.Literals<readonly ["work_item", "planning_milestone"]>;
    readonly targetId: Schema.Union<readonly [Schema.NonEmptyString, Schema.NonEmptyString]>;
    readonly required: Schema.Boolean;
    readonly decision: Schema.Literals<readonly ["pending", "accepted", "rejected"]>;
    readonly evidence: Schema.optionalKey<Schema.String>;
    readonly pinnedTarget: Schema.optionalKey<Schema.$Record<Schema.String, Schema.Any>>;
    readonly recordedAt: Schema.optionalKey<Schema.String>;
}>>;
export declare const WorkAcceptanceSchema: Schema.$Array<Schema.String>;
export declare const WorkBlockersSchema: Schema.$Array<Schema.String>;
export declare const WorkDisplaySchema: Schema.Struct<{
    readonly kind: Schema.Literals<readonly ["waiting", "delegated", "deferred", "clarification", "priority", "added", "na"]>;
    readonly note: Schema.optionalKey<Schema.String>;
    readonly owner: Schema.optionalKey<Schema.String>;
    readonly target: Schema.optionalKey<Schema.String>;
    readonly dependency: Schema.optionalKey<Schema.String>;
    readonly eta: Schema.optionalKey<Schema.String>;
}>;
export declare const ProgressCheckpointsSchema: Schema.$Array<Schema.Struct<{
    readonly id: Schema.optionalKey<Schema.String>;
    readonly note: Schema.String;
    readonly recordedAt: Schema.String;
    readonly verificationState: Schema.Literals<readonly ["pending", "not-run", "passed", "failed"]>;
    readonly verification: Schema.optionalKey<Schema.Struct<{
        readonly state: Schema.Literals<readonly ["pending", "not-run", "passed", "failed"]>;
        readonly note: Schema.optionalKey<Schema.String>;
        readonly evidence: Schema.optionalKey<Schema.String>;
        readonly testResult: Schema.optionalKey<Schema.String>;
        readonly recordedAt: Schema.optionalKey<Schema.String>;
    }>>;
    readonly evidence: Schema.optionalKey<Schema.String>;
    readonly testResult: Schema.optionalKey<Schema.String>;
}>>;
export declare const WorkItemSchema: Schema.Struct<{
    readonly name: Schema.String;
    readonly description: Schema.String;
    readonly createdAt: Schema.Date;
    readonly updatedAt: Schema.Date;
    readonly retiredAt: Schema.NullOr<Schema.Date>;
    readonly archivedAt: Schema.optionalKey<Schema.NullOr<Schema.compose<Schema.DateFromString, Schema.String>>>;
    readonly deletedAt: Schema.optionalKey<Schema.NullOr<Schema.compose<Schema.DateFromString, Schema.String>>>;
    readonly tags: Schema.$Record<Schema.String, Schema.String>;
    readonly metadata: Schema.$Record<Schema.String, Schema.Any>;
    readonly fileBindings: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly root: Schema.Literal<"project">;
        readonly path: Schema.String;
        readonly role: Schema.Literals<readonly ["implementation", "test", "documentation"]>;
        readonly symbol: Schema.optionalKey<Schema.String>;
    }>>>;
    readonly evidences: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly id: Schema.String;
        readonly kind: Schema.Literals<readonly ["source", "test-result", "owner-decision", "documentation"]>;
        readonly source: Schema.Struct<{
            readonly root: Schema.Literal<"project">;
            readonly path: Schema.String;
            readonly locator: Schema.optionalKey<Schema.String>;
        }>;
        readonly description: Schema.String;
        readonly recordedAt: Schema.optionalKey<Schema.String>;
    }>>>;
    readonly reviews: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly id: Schema.String;
        readonly reviewedAt: Schema.String;
        readonly scope: Schema.$Array<Schema.String>;
        readonly limitations: Schema.$Array<Schema.String>;
        readonly workingTree: Schema.Literals<readonly ["clean", "dirty", "unknown"]>;
        readonly commit: Schema.optionalKey<Schema.String>;
    }>>>;
    readonly knowledgeGraph: Schema.optionalKey<Schema.Struct<{
        readonly observations: Schema.optionalKey<Schema.$Array<Schema.String>>;
        readonly relations: Schema.optionalKey<Schema.$Array<Schema.Struct<{
            readonly target: Schema.Struct<{
                readonly type: Schema.String;
                readonly id: Schema.NonEmptyString;
                readonly instance: Schema.optionalKey<Schema.String>;
            }>;
            readonly relationType: Schema.String;
        }>>>;
        readonly entity: Schema.optionalKey<Schema.Struct<{
            readonly name: Schema.String;
            readonly entityType: Schema.String;
            readonly instance: Schema.String;
        }>>;
    }>>;
    readonly flex: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly type: Schema.String;
        readonly schemaVersion: Schema.optionalKey<Schema.Int>;
        readonly card: Schema.$Record<Schema.String, Schema.Any>;
        readonly updatedAt: Schema.optionalKey<Schema.String>;
    }>>>;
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
    readonly acceptanceItems: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly id: Schema.String;
        readonly text: Schema.String;
        readonly revision: Schema.String;
    }>>>;
    readonly verificationObservations: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly id: Schema.String;
        readonly recordedAt: Schema.String;
        readonly kind: Schema.Literals<readonly ["observed", "asserted"]>;
        readonly state: Schema.Literals<readonly ["passed", "failed", "not-run"]>;
        readonly criteria: Schema.$Array<Schema.Union<readonly [Schema.Struct<{
            readonly type: Schema.Literal<"work_acceptance">;
            readonly id: Schema.String;
            readonly revision: Schema.String;
        }>, Schema.Struct<{
            readonly type: Schema.Literal<"scenario_acceptance_criteria">;
            readonly id: Schema.NonEmptyString;
            readonly revision: Schema.String;
        }>]>>;
        readonly provenance: Schema.Struct<{
            readonly command: Schema.optionalKey<Schema.String>;
            readonly probe: Schema.optionalKey<Schema.String>;
            readonly workingTree: Schema.Literals<readonly ["clean", "dirty", "unknown"]>;
            readonly commit: Schema.optionalKey<Schema.String>;
            readonly inputsComplete: Schema.Boolean;
            readonly inputs: Schema.$Array<Schema.Struct<{
                readonly root: Schema.Literal<"project">;
                readonly path: Schema.String;
                readonly checksum: Schema.String;
            }>>;
        }>;
        readonly artifacts: Schema.$Array<Schema.Struct<{
            readonly root: Schema.Literal<"project">;
            readonly path: Schema.String;
            readonly checksum: Schema.optionalKey<Schema.String>;
            readonly locator: Schema.optionalKey<Schema.String>;
        }>>;
        readonly note: Schema.optionalKey<Schema.String>;
    }>>>;
    readonly outcomeKey: Schema.optionalKey<Schema.String>;
    readonly discoveryEntries: Schema.optionalKey<Schema.$Array<Schema.Struct<{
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
    readonly promotions: Schema.optionalKey<Schema.$Array<Schema.Struct<{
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
    readonly publications: Schema.optionalKey<Schema.$Array<Schema.Struct<{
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
    readonly changeProposals: Schema.optionalKey<Schema.$Array<Schema.Struct<{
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
    readonly id: Schema.NonEmptyString;
    readonly title: Schema.String;
    readonly outcome: Schema.String;
    readonly acceptance: Schema.$Array<Schema.String>;
    readonly status: Schema.Literals<readonly ["planned", "active", "paused", "blocked", "completed", "cancelled"]>;
    readonly owner: Schema.optionalKey<Schema.String>;
    readonly nextAction: Schema.String;
    readonly blockers: Schema.$Array<Schema.String>;
    readonly verification: Schema.Struct<{
        readonly state: Schema.Literals<readonly ["pending", "not-run", "passed", "failed"]>;
        readonly note: Schema.optionalKey<Schema.String>;
        readonly evidence: Schema.optionalKey<Schema.String>;
        readonly testResult: Schema.optionalKey<Schema.String>;
        readonly recordedAt: Schema.optionalKey<Schema.String>;
    }>;
    readonly checkpoints: Schema.$Array<Schema.Struct<{
        readonly id: Schema.optionalKey<Schema.String>;
        readonly note: Schema.String;
        readonly recordedAt: Schema.String;
        readonly verificationState: Schema.Literals<readonly ["pending", "not-run", "passed", "failed"]>;
        readonly verification: Schema.optionalKey<Schema.Struct<{
            readonly state: Schema.Literals<readonly ["pending", "not-run", "passed", "failed"]>;
            readonly note: Schema.optionalKey<Schema.String>;
            readonly evidence: Schema.optionalKey<Schema.String>;
            readonly testResult: Schema.optionalKey<Schema.String>;
            readonly recordedAt: Schema.optionalKey<Schema.String>;
        }>>;
        readonly evidence: Schema.optionalKey<Schema.String>;
        readonly testResult: Schema.optionalKey<Schema.String>;
    }>>;
    readonly relations: Schema.Struct<{
        readonly parent: Schema.NullOr<Schema.NonEmptyString>;
        readonly dependencies: Schema.$Array<Schema.Struct<{
            readonly targetType: Schema.Literals<readonly ["work_item", "planning_milestone", "planning_sync_point"]>;
            readonly targetId: Schema.Union<readonly [Schema.NonEmptyString, Schema.NonEmptyString, Schema.NonEmptyString]>;
            readonly type: Schema.Literals<readonly ["FS", "SS", "FF", "SF"]>;
            readonly lagDays: Schema.Int;
        }>>;
    }>;
    readonly claim: Schema.optionalKey<Schema.Struct<{
        readonly token: Schema.String;
        readonly owner: Schema.String;
        readonly fence: Schema.Int;
        readonly expiresAt: Schema.String;
    }>>;
    readonly claimFence: Schema.optionalKey<Schema.Int>;
    readonly display: Schema.optionalKey<Schema.Struct<{
        readonly kind: Schema.Literals<readonly ["waiting", "delegated", "deferred", "clarification", "priority", "added", "na"]>;
        readonly note: Schema.optionalKey<Schema.String>;
        readonly owner: Schema.optionalKey<Schema.String>;
        readonly target: Schema.optionalKey<Schema.String>;
        readonly dependency: Schema.optionalKey<Schema.String>;
        readonly eta: Schema.optionalKey<Schema.String>;
    }>>;
    readonly task: Schema.optionalKey<Schema.Struct<{
        readonly version: Schema.Literal<1>;
        readonly queueId: Schema.NonEmptyString;
        readonly kind: Schema.Literals<readonly ["task", "epic", "feature", "story", "bug", "issue", "improvement", "chore", "spike"]>;
        readonly deadline: Schema.NullOr<Schema.String>;
        readonly scheduledAt: Schema.NullOr<Schema.String>;
        readonly startedAt: Schema.NullOr<Schema.String>;
        readonly completedAt: Schema.NullOr<Schema.String>;
        readonly stages: Schema.$Array<Schema.Struct<{
            readonly id: Schema.String;
            readonly text: Schema.String;
            readonly revision: Schema.String;
            readonly status: Schema.Literals<readonly ["pending", "active", "blocked", "review", "done", "skipped"]>;
            readonly required: Schema.Boolean;
            readonly note: Schema.optionalKey<Schema.String>;
            readonly evidence: Schema.optionalKey<Schema.String>;
        }>>;
        readonly requiresToFinish: Schema.$Array<Schema.NonEmptyString>;
        readonly relatesTo: Schema.$Array<Schema.NonEmptyString>;
    }>>;
}>;
export type WorkItem = typeof WorkItemSchema.Type;
export type WorkStatus = typeof WorkStatusSchema.Type;
export type ProgressVerification = typeof ProgressVerificationSchema.Type;
export type ProgressCheckpoint = typeof ProgressCheckpointSchema.Type;
/**
 * Real-calendar YYYY-MM-DD validation, copied from the planning domain logic
 * (`isPlanningDate` in subsystems/progress/planning/model.ts) so this subsystem never
 * imports the diagrams layer. Blank/omitted dates are handled by optionalKey.
 */
export declare function isPlanningCalendarDate(value: unknown): value is string;
export declare const PlanningDateSchema: Schema.String;
export type PlanningDate = typeof PlanningDateSchema.Type;
export declare const PlanningScopeIDSchema: Schema.NonEmptyString;
export declare const PlanningPhaseIDSchema: Schema.NonEmptyString;
export declare const PlanningGatePolicySchema: Schema.Literals<readonly ["all", "any", "quorum"]>;
export type PlanningGatePolicy = typeof PlanningGatePolicySchema.Type;
export declare const PlanningScopeSchema: Schema.Struct<{
    readonly name: Schema.String;
    readonly description: Schema.String;
    readonly createdAt: Schema.Date;
    readonly updatedAt: Schema.Date;
    readonly retiredAt: Schema.NullOr<Schema.Date>;
    readonly archivedAt: Schema.optionalKey<Schema.NullOr<Schema.compose<Schema.DateFromString, Schema.String>>>;
    readonly deletedAt: Schema.optionalKey<Schema.NullOr<Schema.compose<Schema.DateFromString, Schema.String>>>;
    readonly tags: Schema.$Record<Schema.String, Schema.String>;
    readonly metadata: Schema.$Record<Schema.String, Schema.Any>;
    readonly fileBindings: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly root: Schema.Literal<"project">;
        readonly path: Schema.String;
        readonly role: Schema.Literals<readonly ["implementation", "test", "documentation"]>;
        readonly symbol: Schema.optionalKey<Schema.String>;
    }>>>;
    readonly evidences: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly id: Schema.String;
        readonly kind: Schema.Literals<readonly ["source", "test-result", "owner-decision", "documentation"]>;
        readonly source: Schema.Struct<{
            readonly root: Schema.Literal<"project">;
            readonly path: Schema.String;
            readonly locator: Schema.optionalKey<Schema.String>;
        }>;
        readonly description: Schema.String;
        readonly recordedAt: Schema.optionalKey<Schema.String>;
    }>>>;
    readonly reviews: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly id: Schema.String;
        readonly reviewedAt: Schema.String;
        readonly scope: Schema.$Array<Schema.String>;
        readonly limitations: Schema.$Array<Schema.String>;
        readonly workingTree: Schema.Literals<readonly ["clean", "dirty", "unknown"]>;
        readonly commit: Schema.optionalKey<Schema.String>;
    }>>>;
    readonly knowledgeGraph: Schema.optionalKey<Schema.Struct<{
        readonly observations: Schema.optionalKey<Schema.$Array<Schema.String>>;
        readonly relations: Schema.optionalKey<Schema.$Array<Schema.Struct<{
            readonly target: Schema.Struct<{
                readonly type: Schema.String;
                readonly id: Schema.NonEmptyString;
                readonly instance: Schema.optionalKey<Schema.String>;
            }>;
            readonly relationType: Schema.String;
        }>>>;
        readonly entity: Schema.optionalKey<Schema.Struct<{
            readonly name: Schema.String;
            readonly entityType: Schema.String;
            readonly instance: Schema.String;
        }>>;
    }>>;
    readonly flex: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly type: Schema.String;
        readonly schemaVersion: Schema.optionalKey<Schema.Int>;
        readonly card: Schema.$Record<Schema.String, Schema.Any>;
        readonly updatedAt: Schema.optionalKey<Schema.String>;
    }>>>;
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
    readonly acceptanceItems: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly id: Schema.String;
        readonly text: Schema.String;
        readonly revision: Schema.String;
    }>>>;
    readonly verificationObservations: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly id: Schema.String;
        readonly recordedAt: Schema.String;
        readonly kind: Schema.Literals<readonly ["observed", "asserted"]>;
        readonly state: Schema.Literals<readonly ["passed", "failed", "not-run"]>;
        readonly criteria: Schema.$Array<Schema.Union<readonly [Schema.Struct<{
            readonly type: Schema.Literal<"work_acceptance">;
            readonly id: Schema.String;
            readonly revision: Schema.String;
        }>, Schema.Struct<{
            readonly type: Schema.Literal<"scenario_acceptance_criteria">;
            readonly id: Schema.NonEmptyString;
            readonly revision: Schema.String;
        }>]>>;
        readonly provenance: Schema.Struct<{
            readonly command: Schema.optionalKey<Schema.String>;
            readonly probe: Schema.optionalKey<Schema.String>;
            readonly workingTree: Schema.Literals<readonly ["clean", "dirty", "unknown"]>;
            readonly commit: Schema.optionalKey<Schema.String>;
            readonly inputsComplete: Schema.Boolean;
            readonly inputs: Schema.$Array<Schema.Struct<{
                readonly root: Schema.Literal<"project">;
                readonly path: Schema.String;
                readonly checksum: Schema.String;
            }>>;
        }>;
        readonly artifacts: Schema.$Array<Schema.Struct<{
            readonly root: Schema.Literal<"project">;
            readonly path: Schema.String;
            readonly checksum: Schema.optionalKey<Schema.String>;
            readonly locator: Schema.optionalKey<Schema.String>;
        }>>;
        readonly note: Schema.optionalKey<Schema.String>;
    }>>>;
    readonly outcomeKey: Schema.optionalKey<Schema.String>;
    readonly discoveryEntries: Schema.optionalKey<Schema.$Array<Schema.Struct<{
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
    readonly promotions: Schema.optionalKey<Schema.$Array<Schema.Struct<{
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
    readonly publications: Schema.optionalKey<Schema.$Array<Schema.Struct<{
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
    readonly changeProposals: Schema.optionalKey<Schema.$Array<Schema.Struct<{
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
    readonly id: Schema.NonEmptyString;
    readonly title: Schema.String;
    readonly outcome: Schema.String;
    readonly acceptance: Schema.$Array<Schema.String>;
    readonly status: Schema.Literals<readonly ["planned", "active", "paused", "blocked", "completed", "cancelled"]>;
    readonly owner: Schema.optionalKey<Schema.String>;
    readonly nextAction: Schema.String;
    readonly blockers: Schema.$Array<Schema.String>;
    readonly verification: Schema.Struct<{
        readonly state: Schema.Literals<readonly ["pending", "not-run", "passed", "failed"]>;
        readonly note: Schema.optionalKey<Schema.String>;
        readonly evidence: Schema.optionalKey<Schema.String>;
        readonly testResult: Schema.optionalKey<Schema.String>;
        readonly recordedAt: Schema.optionalKey<Schema.String>;
    }>;
    readonly checkpoints: Schema.$Array<Schema.Struct<{
        readonly id: Schema.optionalKey<Schema.String>;
        readonly note: Schema.String;
        readonly recordedAt: Schema.String;
        readonly verificationState: Schema.Literals<readonly ["pending", "not-run", "passed", "failed"]>;
        readonly verification: Schema.optionalKey<Schema.Struct<{
            readonly state: Schema.Literals<readonly ["pending", "not-run", "passed", "failed"]>;
            readonly note: Schema.optionalKey<Schema.String>;
            readonly evidence: Schema.optionalKey<Schema.String>;
            readonly testResult: Schema.optionalKey<Schema.String>;
            readonly recordedAt: Schema.optionalKey<Schema.String>;
        }>>;
        readonly evidence: Schema.optionalKey<Schema.String>;
        readonly testResult: Schema.optionalKey<Schema.String>;
    }>>;
    readonly horizonStart: Schema.optionalKey<Schema.String>;
    readonly horizonFinish: Schema.optionalKey<Schema.String>;
    readonly statusDate: Schema.optionalKey<Schema.String>;
}>;
export declare const PlanningPhaseSchema: Schema.Struct<{
    readonly name: Schema.String;
    readonly description: Schema.String;
    readonly createdAt: Schema.Date;
    readonly updatedAt: Schema.Date;
    readonly retiredAt: Schema.NullOr<Schema.Date>;
    readonly archivedAt: Schema.optionalKey<Schema.NullOr<Schema.compose<Schema.DateFromString, Schema.String>>>;
    readonly deletedAt: Schema.optionalKey<Schema.NullOr<Schema.compose<Schema.DateFromString, Schema.String>>>;
    readonly tags: Schema.$Record<Schema.String, Schema.String>;
    readonly metadata: Schema.$Record<Schema.String, Schema.Any>;
    readonly fileBindings: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly root: Schema.Literal<"project">;
        readonly path: Schema.String;
        readonly role: Schema.Literals<readonly ["implementation", "test", "documentation"]>;
        readonly symbol: Schema.optionalKey<Schema.String>;
    }>>>;
    readonly evidences: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly id: Schema.String;
        readonly kind: Schema.Literals<readonly ["source", "test-result", "owner-decision", "documentation"]>;
        readonly source: Schema.Struct<{
            readonly root: Schema.Literal<"project">;
            readonly path: Schema.String;
            readonly locator: Schema.optionalKey<Schema.String>;
        }>;
        readonly description: Schema.String;
        readonly recordedAt: Schema.optionalKey<Schema.String>;
    }>>>;
    readonly reviews: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly id: Schema.String;
        readonly reviewedAt: Schema.String;
        readonly scope: Schema.$Array<Schema.String>;
        readonly limitations: Schema.$Array<Schema.String>;
        readonly workingTree: Schema.Literals<readonly ["clean", "dirty", "unknown"]>;
        readonly commit: Schema.optionalKey<Schema.String>;
    }>>>;
    readonly knowledgeGraph: Schema.optionalKey<Schema.Struct<{
        readonly observations: Schema.optionalKey<Schema.$Array<Schema.String>>;
        readonly relations: Schema.optionalKey<Schema.$Array<Schema.Struct<{
            readonly target: Schema.Struct<{
                readonly type: Schema.String;
                readonly id: Schema.NonEmptyString;
                readonly instance: Schema.optionalKey<Schema.String>;
            }>;
            readonly relationType: Schema.String;
        }>>>;
        readonly entity: Schema.optionalKey<Schema.Struct<{
            readonly name: Schema.String;
            readonly entityType: Schema.String;
            readonly instance: Schema.String;
        }>>;
    }>>;
    readonly flex: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly type: Schema.String;
        readonly schemaVersion: Schema.optionalKey<Schema.Int>;
        readonly card: Schema.$Record<Schema.String, Schema.Any>;
        readonly updatedAt: Schema.optionalKey<Schema.String>;
    }>>>;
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
    readonly acceptanceItems: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly id: Schema.String;
        readonly text: Schema.String;
        readonly revision: Schema.String;
    }>>>;
    readonly verificationObservations: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly id: Schema.String;
        readonly recordedAt: Schema.String;
        readonly kind: Schema.Literals<readonly ["observed", "asserted"]>;
        readonly state: Schema.Literals<readonly ["passed", "failed", "not-run"]>;
        readonly criteria: Schema.$Array<Schema.Union<readonly [Schema.Struct<{
            readonly type: Schema.Literal<"work_acceptance">;
            readonly id: Schema.String;
            readonly revision: Schema.String;
        }>, Schema.Struct<{
            readonly type: Schema.Literal<"scenario_acceptance_criteria">;
            readonly id: Schema.NonEmptyString;
            readonly revision: Schema.String;
        }>]>>;
        readonly provenance: Schema.Struct<{
            readonly command: Schema.optionalKey<Schema.String>;
            readonly probe: Schema.optionalKey<Schema.String>;
            readonly workingTree: Schema.Literals<readonly ["clean", "dirty", "unknown"]>;
            readonly commit: Schema.optionalKey<Schema.String>;
            readonly inputsComplete: Schema.Boolean;
            readonly inputs: Schema.$Array<Schema.Struct<{
                readonly root: Schema.Literal<"project">;
                readonly path: Schema.String;
                readonly checksum: Schema.String;
            }>>;
        }>;
        readonly artifacts: Schema.$Array<Schema.Struct<{
            readonly root: Schema.Literal<"project">;
            readonly path: Schema.String;
            readonly checksum: Schema.optionalKey<Schema.String>;
            readonly locator: Schema.optionalKey<Schema.String>;
        }>>;
        readonly note: Schema.optionalKey<Schema.String>;
    }>>>;
    readonly outcomeKey: Schema.optionalKey<Schema.String>;
    readonly discoveryEntries: Schema.optionalKey<Schema.$Array<Schema.Struct<{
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
    readonly promotions: Schema.optionalKey<Schema.$Array<Schema.Struct<{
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
    readonly publications: Schema.optionalKey<Schema.$Array<Schema.Struct<{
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
    readonly changeProposals: Schema.optionalKey<Schema.$Array<Schema.Struct<{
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
    readonly id: Schema.NonEmptyString;
    readonly title: Schema.String;
    readonly outcome: Schema.String;
    readonly acceptance: Schema.$Array<Schema.String>;
    readonly status: Schema.Literals<readonly ["planned", "active", "paused", "blocked", "completed", "cancelled"]>;
    readonly owner: Schema.optionalKey<Schema.String>;
    readonly nextAction: Schema.String;
    readonly blockers: Schema.$Array<Schema.String>;
    readonly verification: Schema.Struct<{
        readonly state: Schema.Literals<readonly ["pending", "not-run", "passed", "failed"]>;
        readonly note: Schema.optionalKey<Schema.String>;
        readonly evidence: Schema.optionalKey<Schema.String>;
        readonly testResult: Schema.optionalKey<Schema.String>;
        readonly recordedAt: Schema.optionalKey<Schema.String>;
    }>;
    readonly checkpoints: Schema.$Array<Schema.Struct<{
        readonly id: Schema.optionalKey<Schema.String>;
        readonly note: Schema.String;
        readonly recordedAt: Schema.String;
        readonly verificationState: Schema.Literals<readonly ["pending", "not-run", "passed", "failed"]>;
        readonly verification: Schema.optionalKey<Schema.Struct<{
            readonly state: Schema.Literals<readonly ["pending", "not-run", "passed", "failed"]>;
            readonly note: Schema.optionalKey<Schema.String>;
            readonly evidence: Schema.optionalKey<Schema.String>;
            readonly testResult: Schema.optionalKey<Schema.String>;
            readonly recordedAt: Schema.optionalKey<Schema.String>;
        }>>;
        readonly evidence: Schema.optionalKey<Schema.String>;
        readonly testResult: Schema.optionalKey<Schema.String>;
    }>>;
}>;
export declare const PlanningMilestoneSchema: Schema.Struct<{
    readonly name: Schema.String;
    readonly description: Schema.String;
    readonly createdAt: Schema.Date;
    readonly updatedAt: Schema.Date;
    readonly retiredAt: Schema.NullOr<Schema.Date>;
    readonly archivedAt: Schema.optionalKey<Schema.NullOr<Schema.compose<Schema.DateFromString, Schema.String>>>;
    readonly deletedAt: Schema.optionalKey<Schema.NullOr<Schema.compose<Schema.DateFromString, Schema.String>>>;
    readonly tags: Schema.$Record<Schema.String, Schema.String>;
    readonly metadata: Schema.$Record<Schema.String, Schema.Any>;
    readonly fileBindings: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly root: Schema.Literal<"project">;
        readonly path: Schema.String;
        readonly role: Schema.Literals<readonly ["implementation", "test", "documentation"]>;
        readonly symbol: Schema.optionalKey<Schema.String>;
    }>>>;
    readonly evidences: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly id: Schema.String;
        readonly kind: Schema.Literals<readonly ["source", "test-result", "owner-decision", "documentation"]>;
        readonly source: Schema.Struct<{
            readonly root: Schema.Literal<"project">;
            readonly path: Schema.String;
            readonly locator: Schema.optionalKey<Schema.String>;
        }>;
        readonly description: Schema.String;
        readonly recordedAt: Schema.optionalKey<Schema.String>;
    }>>>;
    readonly reviews: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly id: Schema.String;
        readonly reviewedAt: Schema.String;
        readonly scope: Schema.$Array<Schema.String>;
        readonly limitations: Schema.$Array<Schema.String>;
        readonly workingTree: Schema.Literals<readonly ["clean", "dirty", "unknown"]>;
        readonly commit: Schema.optionalKey<Schema.String>;
    }>>>;
    readonly knowledgeGraph: Schema.optionalKey<Schema.Struct<{
        readonly observations: Schema.optionalKey<Schema.$Array<Schema.String>>;
        readonly relations: Schema.optionalKey<Schema.$Array<Schema.Struct<{
            readonly target: Schema.Struct<{
                readonly type: Schema.String;
                readonly id: Schema.NonEmptyString;
                readonly instance: Schema.optionalKey<Schema.String>;
            }>;
            readonly relationType: Schema.String;
        }>>>;
        readonly entity: Schema.optionalKey<Schema.Struct<{
            readonly name: Schema.String;
            readonly entityType: Schema.String;
            readonly instance: Schema.String;
        }>>;
    }>>;
    readonly flex: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly type: Schema.String;
        readonly schemaVersion: Schema.optionalKey<Schema.Int>;
        readonly card: Schema.$Record<Schema.String, Schema.Any>;
        readonly updatedAt: Schema.optionalKey<Schema.String>;
    }>>>;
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
    readonly acceptanceItems: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly id: Schema.String;
        readonly text: Schema.String;
        readonly revision: Schema.String;
    }>>>;
    readonly verificationObservations: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly id: Schema.String;
        readonly recordedAt: Schema.String;
        readonly kind: Schema.Literals<readonly ["observed", "asserted"]>;
        readonly state: Schema.Literals<readonly ["passed", "failed", "not-run"]>;
        readonly criteria: Schema.$Array<Schema.Union<readonly [Schema.Struct<{
            readonly type: Schema.Literal<"work_acceptance">;
            readonly id: Schema.String;
            readonly revision: Schema.String;
        }>, Schema.Struct<{
            readonly type: Schema.Literal<"scenario_acceptance_criteria">;
            readonly id: Schema.NonEmptyString;
            readonly revision: Schema.String;
        }>]>>;
        readonly provenance: Schema.Struct<{
            readonly command: Schema.optionalKey<Schema.String>;
            readonly probe: Schema.optionalKey<Schema.String>;
            readonly workingTree: Schema.Literals<readonly ["clean", "dirty", "unknown"]>;
            readonly commit: Schema.optionalKey<Schema.String>;
            readonly inputsComplete: Schema.Boolean;
            readonly inputs: Schema.$Array<Schema.Struct<{
                readonly root: Schema.Literal<"project">;
                readonly path: Schema.String;
                readonly checksum: Schema.String;
            }>>;
        }>;
        readonly artifacts: Schema.$Array<Schema.Struct<{
            readonly root: Schema.Literal<"project">;
            readonly path: Schema.String;
            readonly checksum: Schema.optionalKey<Schema.String>;
            readonly locator: Schema.optionalKey<Schema.String>;
        }>>;
        readonly note: Schema.optionalKey<Schema.String>;
    }>>>;
    readonly outcomeKey: Schema.optionalKey<Schema.String>;
    readonly discoveryEntries: Schema.optionalKey<Schema.$Array<Schema.Struct<{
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
    readonly promotions: Schema.optionalKey<Schema.$Array<Schema.Struct<{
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
    readonly publications: Schema.optionalKey<Schema.$Array<Schema.Struct<{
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
    readonly changeProposals: Schema.optionalKey<Schema.$Array<Schema.Struct<{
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
    readonly id: Schema.NonEmptyString;
    readonly title: Schema.String;
    readonly outcome: Schema.String;
    readonly acceptance: Schema.$Array<Schema.String>;
    readonly status: Schema.Literals<readonly ["planned", "active", "paused", "blocked", "completed", "cancelled"]>;
    readonly owner: Schema.optionalKey<Schema.String>;
    readonly nextAction: Schema.String;
    readonly blockers: Schema.$Array<Schema.String>;
    readonly verification: Schema.Struct<{
        readonly state: Schema.Literals<readonly ["pending", "not-run", "passed", "failed"]>;
        readonly note: Schema.optionalKey<Schema.String>;
        readonly evidence: Schema.optionalKey<Schema.String>;
        readonly testResult: Schema.optionalKey<Schema.String>;
        readonly recordedAt: Schema.optionalKey<Schema.String>;
    }>;
    readonly checkpoints: Schema.$Array<Schema.Struct<{
        readonly id: Schema.optionalKey<Schema.String>;
        readonly note: Schema.String;
        readonly recordedAt: Schema.String;
        readonly verificationState: Schema.Literals<readonly ["pending", "not-run", "passed", "failed"]>;
        readonly verification: Schema.optionalKey<Schema.Struct<{
            readonly state: Schema.Literals<readonly ["pending", "not-run", "passed", "failed"]>;
            readonly note: Schema.optionalKey<Schema.String>;
            readonly evidence: Schema.optionalKey<Schema.String>;
            readonly testResult: Schema.optionalKey<Schema.String>;
            readonly recordedAt: Schema.optionalKey<Schema.String>;
        }>>;
        readonly evidence: Schema.optionalKey<Schema.String>;
        readonly testResult: Schema.optionalKey<Schema.String>;
    }>>;
    readonly date: Schema.optionalKey<Schema.String>;
    readonly evidence: Schema.optionalKey<Schema.String>;
    readonly relations: Schema.Struct<{
        readonly dependencies: Schema.$Array<Schema.Struct<{
            readonly targetType: Schema.Literals<readonly ["work_item", "planning_milestone", "planning_sync_point"]>;
            readonly targetId: Schema.Union<readonly [Schema.NonEmptyString, Schema.NonEmptyString, Schema.NonEmptyString]>;
            readonly type: Schema.Literals<readonly ["FS", "SS", "FF", "SF"]>;
            readonly lagDays: Schema.Int;
        }>>;
    }>;
}>;
export declare const PlanningSyncPointSchema: Schema.Struct<{
    readonly name: Schema.String;
    readonly description: Schema.String;
    readonly createdAt: Schema.Date;
    readonly updatedAt: Schema.Date;
    readonly retiredAt: Schema.NullOr<Schema.Date>;
    readonly archivedAt: Schema.optionalKey<Schema.NullOr<Schema.compose<Schema.DateFromString, Schema.String>>>;
    readonly deletedAt: Schema.optionalKey<Schema.NullOr<Schema.compose<Schema.DateFromString, Schema.String>>>;
    readonly tags: Schema.$Record<Schema.String, Schema.String>;
    readonly metadata: Schema.$Record<Schema.String, Schema.Any>;
    readonly fileBindings: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly root: Schema.Literal<"project">;
        readonly path: Schema.String;
        readonly role: Schema.Literals<readonly ["implementation", "test", "documentation"]>;
        readonly symbol: Schema.optionalKey<Schema.String>;
    }>>>;
    readonly evidences: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly id: Schema.String;
        readonly kind: Schema.Literals<readonly ["source", "test-result", "owner-decision", "documentation"]>;
        readonly source: Schema.Struct<{
            readonly root: Schema.Literal<"project">;
            readonly path: Schema.String;
            readonly locator: Schema.optionalKey<Schema.String>;
        }>;
        readonly description: Schema.String;
        readonly recordedAt: Schema.optionalKey<Schema.String>;
    }>>>;
    readonly reviews: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly id: Schema.String;
        readonly reviewedAt: Schema.String;
        readonly scope: Schema.$Array<Schema.String>;
        readonly limitations: Schema.$Array<Schema.String>;
        readonly workingTree: Schema.Literals<readonly ["clean", "dirty", "unknown"]>;
        readonly commit: Schema.optionalKey<Schema.String>;
    }>>>;
    readonly knowledgeGraph: Schema.optionalKey<Schema.Struct<{
        readonly observations: Schema.optionalKey<Schema.$Array<Schema.String>>;
        readonly relations: Schema.optionalKey<Schema.$Array<Schema.Struct<{
            readonly target: Schema.Struct<{
                readonly type: Schema.String;
                readonly id: Schema.NonEmptyString;
                readonly instance: Schema.optionalKey<Schema.String>;
            }>;
            readonly relationType: Schema.String;
        }>>>;
        readonly entity: Schema.optionalKey<Schema.Struct<{
            readonly name: Schema.String;
            readonly entityType: Schema.String;
            readonly instance: Schema.String;
        }>>;
    }>>;
    readonly flex: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly type: Schema.String;
        readonly schemaVersion: Schema.optionalKey<Schema.Int>;
        readonly card: Schema.$Record<Schema.String, Schema.Any>;
        readonly updatedAt: Schema.optionalKey<Schema.String>;
    }>>>;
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
    readonly acceptanceItems: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly id: Schema.String;
        readonly text: Schema.String;
        readonly revision: Schema.String;
    }>>>;
    readonly verificationObservations: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly id: Schema.String;
        readonly recordedAt: Schema.String;
        readonly kind: Schema.Literals<readonly ["observed", "asserted"]>;
        readonly state: Schema.Literals<readonly ["passed", "failed", "not-run"]>;
        readonly criteria: Schema.$Array<Schema.Union<readonly [Schema.Struct<{
            readonly type: Schema.Literal<"work_acceptance">;
            readonly id: Schema.String;
            readonly revision: Schema.String;
        }>, Schema.Struct<{
            readonly type: Schema.Literal<"scenario_acceptance_criteria">;
            readonly id: Schema.NonEmptyString;
            readonly revision: Schema.String;
        }>]>>;
        readonly provenance: Schema.Struct<{
            readonly command: Schema.optionalKey<Schema.String>;
            readonly probe: Schema.optionalKey<Schema.String>;
            readonly workingTree: Schema.Literals<readonly ["clean", "dirty", "unknown"]>;
            readonly commit: Schema.optionalKey<Schema.String>;
            readonly inputsComplete: Schema.Boolean;
            readonly inputs: Schema.$Array<Schema.Struct<{
                readonly root: Schema.Literal<"project">;
                readonly path: Schema.String;
                readonly checksum: Schema.String;
            }>>;
        }>;
        readonly artifacts: Schema.$Array<Schema.Struct<{
            readonly root: Schema.Literal<"project">;
            readonly path: Schema.String;
            readonly checksum: Schema.optionalKey<Schema.String>;
            readonly locator: Schema.optionalKey<Schema.String>;
        }>>;
        readonly note: Schema.optionalKey<Schema.String>;
    }>>>;
    readonly outcomeKey: Schema.optionalKey<Schema.String>;
    readonly discoveryEntries: Schema.optionalKey<Schema.$Array<Schema.Struct<{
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
    readonly promotions: Schema.optionalKey<Schema.$Array<Schema.Struct<{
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
    readonly publications: Schema.optionalKey<Schema.$Array<Schema.Struct<{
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
    readonly changeProposals: Schema.optionalKey<Schema.$Array<Schema.Struct<{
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
    readonly id: Schema.NonEmptyString;
    readonly title: Schema.String;
    readonly outcome: Schema.String;
    readonly acceptance: Schema.$Array<Schema.String>;
    readonly status: Schema.Literals<readonly ["planned", "active", "paused", "blocked", "completed", "cancelled"]>;
    readonly owner: Schema.optionalKey<Schema.String>;
    readonly nextAction: Schema.String;
    readonly blockers: Schema.$Array<Schema.String>;
    readonly verification: Schema.Struct<{
        readonly state: Schema.Literals<readonly ["pending", "not-run", "passed", "failed"]>;
        readonly note: Schema.optionalKey<Schema.String>;
        readonly evidence: Schema.optionalKey<Schema.String>;
        readonly testResult: Schema.optionalKey<Schema.String>;
        readonly recordedAt: Schema.optionalKey<Schema.String>;
    }>;
    readonly checkpoints: Schema.$Array<Schema.Struct<{
        readonly id: Schema.optionalKey<Schema.String>;
        readonly note: Schema.String;
        readonly recordedAt: Schema.String;
        readonly verificationState: Schema.Literals<readonly ["pending", "not-run", "passed", "failed"]>;
        readonly verification: Schema.optionalKey<Schema.Struct<{
            readonly state: Schema.Literals<readonly ["pending", "not-run", "passed", "failed"]>;
            readonly note: Schema.optionalKey<Schema.String>;
            readonly evidence: Schema.optionalKey<Schema.String>;
            readonly testResult: Schema.optionalKey<Schema.String>;
            readonly recordedAt: Schema.optionalKey<Schema.String>;
        }>>;
        readonly evidence: Schema.optionalKey<Schema.String>;
        readonly testResult: Schema.optionalKey<Schema.String>;
    }>>;
    readonly date: Schema.optionalKey<Schema.String>;
    readonly policy: Schema.Literals<readonly ["all", "any", "quorum"]>;
    readonly quorum: Schema.optionalKey<Schema.Int>;
    readonly relations: Schema.Struct<{
        readonly dependencies: Schema.$Array<Schema.Struct<{
            readonly targetType: Schema.Literals<readonly ["work_item", "planning_milestone", "planning_sync_point"]>;
            readonly targetId: Schema.Union<readonly [Schema.NonEmptyString, Schema.NonEmptyString, Schema.NonEmptyString]>;
            readonly type: Schema.Literals<readonly ["FS", "SS", "FF", "SF"]>;
            readonly lagDays: Schema.Int;
        }>>;
    }>;
    readonly readinessInputs: Schema.$Array<Schema.Struct<{
        readonly targetType: Schema.Literals<readonly ["work_item", "planning_milestone"]>;
        readonly targetId: Schema.Union<readonly [Schema.NonEmptyString, Schema.NonEmptyString]>;
        readonly required: Schema.Boolean;
        readonly decision: Schema.Literals<readonly ["pending", "accepted", "rejected"]>;
        readonly evidence: Schema.optionalKey<Schema.String>;
        readonly pinnedTarget: Schema.optionalKey<Schema.$Record<Schema.String, Schema.Any>>;
        readonly recordedAt: Schema.optionalKey<Schema.String>;
    }>>;
}>;
export type PlanningScope = typeof PlanningScopeSchema.Type;
export type PlanningPhase = typeof PlanningPhaseSchema.Type;
export type PlanningMilestone = typeof PlanningMilestoneSchema.Type;
export type PlanningSyncPoint = typeof PlanningSyncPointSchema.Type;
export declare const TaskQueueIDSchema: Schema.NonEmptyString;
export declare const TaskQueueSchema: Schema.Struct<{
    readonly name: Schema.String;
    readonly description: Schema.String;
    readonly createdAt: Schema.Date;
    readonly updatedAt: Schema.Date;
    readonly retiredAt: Schema.NullOr<Schema.Date>;
    readonly archivedAt: Schema.optionalKey<Schema.NullOr<Schema.compose<Schema.DateFromString, Schema.String>>>;
    readonly deletedAt: Schema.optionalKey<Schema.NullOr<Schema.compose<Schema.DateFromString, Schema.String>>>;
    readonly tags: Schema.$Record<Schema.String, Schema.String>;
    readonly metadata: Schema.$Record<Schema.String, Schema.Any>;
    readonly fileBindings: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly root: Schema.Literal<"project">;
        readonly path: Schema.String;
        readonly role: Schema.Literals<readonly ["implementation", "test", "documentation"]>;
        readonly symbol: Schema.optionalKey<Schema.String>;
    }>>>;
    readonly evidences: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly id: Schema.String;
        readonly kind: Schema.Literals<readonly ["source", "test-result", "owner-decision", "documentation"]>;
        readonly source: Schema.Struct<{
            readonly root: Schema.Literal<"project">;
            readonly path: Schema.String;
            readonly locator: Schema.optionalKey<Schema.String>;
        }>;
        readonly description: Schema.String;
        readonly recordedAt: Schema.optionalKey<Schema.String>;
    }>>>;
    readonly reviews: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly id: Schema.String;
        readonly reviewedAt: Schema.String;
        readonly scope: Schema.$Array<Schema.String>;
        readonly limitations: Schema.$Array<Schema.String>;
        readonly workingTree: Schema.Literals<readonly ["clean", "dirty", "unknown"]>;
        readonly commit: Schema.optionalKey<Schema.String>;
    }>>>;
    readonly knowledgeGraph: Schema.optionalKey<Schema.Struct<{
        readonly observations: Schema.optionalKey<Schema.$Array<Schema.String>>;
        readonly relations: Schema.optionalKey<Schema.$Array<Schema.Struct<{
            readonly target: Schema.Struct<{
                readonly type: Schema.String;
                readonly id: Schema.NonEmptyString;
                readonly instance: Schema.optionalKey<Schema.String>;
            }>;
            readonly relationType: Schema.String;
        }>>>;
        readonly entity: Schema.optionalKey<Schema.Struct<{
            readonly name: Schema.String;
            readonly entityType: Schema.String;
            readonly instance: Schema.String;
        }>>;
    }>>;
    readonly flex: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly type: Schema.String;
        readonly schemaVersion: Schema.optionalKey<Schema.Int>;
        readonly card: Schema.$Record<Schema.String, Schema.Any>;
        readonly updatedAt: Schema.optionalKey<Schema.String>;
    }>>>;
    readonly id: Schema.NonEmptyString;
    readonly title: Schema.String;
    readonly status: Schema.Literals<readonly ["active", "archived"]>;
    readonly relations: Schema.Struct<{
        readonly project: Schema.NonEmptyString;
    }>;
}>;
export type TaskQueue = typeof TaskQueueSchema.Type;
