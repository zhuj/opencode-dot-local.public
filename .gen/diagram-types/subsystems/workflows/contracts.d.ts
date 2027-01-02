import { Schema } from "effect";
export declare const workflowText: (maximum: number) => Schema.String;
export declare const WorkflowIDSchema: Schema.NonEmptyString;
export declare const WorkflowEntryIDSchema: Schema.String;
export declare const ContentChecksumSchema: Schema.String;
export declare const WorkIntentRoleSchema: Schema.Literals<readonly ["implements", "investigates", "verifies", "constrains"]>;
export declare const NativeIntentTargetTypeSchema: Schema.Literals<readonly ["project", "project_goal", "prr", "feature", "scenario", "scenario_acceptance_criteria", "adr", "contract", "interface", "entity", "unit_test", "scenario_test", "acceptance_test"]>;
export declare const ModeledIntentTargetTypeSchema: Schema.String;
/** Native plan criteria keep their existing guarded source-revision protocol. */
export declare const NativeIntentTargetSchema: Schema.Struct<{
    readonly type: Schema.Literals<readonly ["project", "project_goal", "prr", "feature", "scenario", "scenario_acceptance_criteria", "adr", "contract", "interface", "entity", "unit_test", "scenario_test", "acceptance_test"]>;
    readonly id: Schema.NonEmptyString;
}>;
export declare const IntentTargetTypeSchema: Schema.Union<readonly [Schema.Literals<readonly ["project", "project_goal", "prr", "feature", "scenario", "scenario_acceptance_criteria", "adr", "contract", "interface", "entity", "unit_test", "scenario_test", "acceptance_test"]>, Schema.String, Schema.Literal<"view">]>;
export declare const IntentTargetSchema: Schema.Struct<{
    readonly type: Schema.Union<readonly [Schema.Literals<readonly ["project", "project_goal", "prr", "feature", "scenario", "scenario_acceptance_criteria", "adr", "contract", "interface", "entity", "unit_test", "scenario_test", "acceptance_test"]>, Schema.String, Schema.Literal<"view">]>;
    readonly id: Schema.String;
    /** Required for qualified modeled objects and views; never interpreted as a filesystem path. */
    readonly modelId: Schema.optionalKey<Schema.String>;
}>;
export declare function isModeledIntentTarget(type: string): boolean;
export declare function intentTargetId(target: {
    readonly type: string;
    readonly id: string;
}): string;
export declare function intentTargetKey(target: {
    readonly type: string;
    readonly id: string;
    readonly modelId?: string;
}): string;
export declare const WorkViewBindingSchema: Schema.Struct<{
    readonly mode: Schema.Literals<readonly ["live", "pinned"]>;
    readonly expectedViewTypeId: Schema.optionalKey<Schema.String>;
    readonly expectedRenderer: Schema.optionalKey<Schema.Literals<readonly ["graph", "estimation", "planning", "use-case", "data-type", "class", "sequence", "er", "table", "matrix", "kanban", "swimlanes"]>>;
    readonly selectedReferences: Schema.optionalKey<Schema.$Array<Schema.String>>;
    readonly membershipFingerprint: Schema.optionalKey<Schema.String>;
}>;
/** Roles describe an author's purpose. Neither a relation nor a successful read proves coverage. */
export declare const INTENT_ROLE_TARGETS: Readonly<Record<WorkIntentRole, readonly IntentTargetType[]>>;
export declare function permitsIntentTarget(role: WorkIntentRole, type: string): boolean;
export declare const WorkIntentReferenceSchema: Schema.Struct<{
    readonly id: Schema.String;
    readonly role: Schema.Literals<readonly ["implements", "investigates", "verifies", "constrains"]>;
    readonly target: Schema.Struct<{
        readonly type: Schema.Union<readonly [Schema.Literals<readonly ["project", "project_goal", "prr", "feature", "scenario", "scenario_acceptance_criteria", "adr", "contract", "interface", "entity", "unit_test", "scenario_test", "acceptance_test"]>, Schema.String, Schema.Literal<"view">]>;
        readonly id: Schema.String;
        /** Required for qualified modeled objects and views; never interpreted as a filesystem path. */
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
}>;
export declare function uniqueEntryIds(values: readonly {
    readonly id: string;
}[]): boolean;
export declare const WorkIntentReferencesSchema: Schema.$Array<Schema.Struct<{
    readonly id: Schema.String;
    readonly role: Schema.Literals<readonly ["implements", "investigates", "verifies", "constrains"]>;
    readonly target: Schema.Struct<{
        readonly type: Schema.Union<readonly [Schema.Literals<readonly ["project", "project_goal", "prr", "feature", "scenario", "scenario_acceptance_criteria", "adr", "contract", "interface", "entity", "unit_test", "scenario_test", "acceptance_test"]>, Schema.String, Schema.Literal<"view">]>;
        readonly id: Schema.String;
        /** Required for qualified modeled objects and views; never interpreted as a filesystem path. */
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
}>>;
export declare function acceptanceRevision(text: string): string;
export declare const AcceptanceItemInputSchema: Schema.Struct<{
    readonly id: Schema.String;
    readonly text: Schema.String;
}>;
export declare const AcceptanceItemSchema: Schema.Struct<{
    readonly id: Schema.String;
    readonly text: Schema.String;
    readonly revision: Schema.String;
}>;
export declare const AcceptanceItemsSchema: Schema.$Array<Schema.Struct<{
    readonly id: Schema.String;
    readonly text: Schema.String;
    readonly revision: Schema.String;
}>>;
export declare const VerificationCriterionSchema: Schema.Union<readonly [Schema.Struct<{
    readonly type: Schema.Literal<"work_acceptance">;
    readonly id: Schema.String;
    readonly revision: Schema.String;
}>, Schema.Struct<{
    readonly type: Schema.Literal<"scenario_acceptance_criteria">;
    readonly id: Schema.NonEmptyString;
    readonly revision: Schema.String;
}>]>;
export declare const VerificationInputSchema: Schema.Struct<{
    readonly root: Schema.Literal<"project">;
    readonly path: Schema.String;
    readonly checksum: Schema.String;
}>;
export declare const VerificationArtifactSchema: Schema.Struct<{
    readonly root: Schema.Literal<"project">;
    readonly path: Schema.String;
    readonly checksum: Schema.optionalKey<Schema.String>;
    readonly locator: Schema.optionalKey<Schema.String>;
}>;
export declare const VerificationProvenanceSchema: Schema.Struct<{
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
export declare const VerificationObservationSchema: Schema.Struct<{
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
}>;
export declare const VerificationObservationsSchema: Schema.$Array<Schema.Struct<{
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
}>>;
export declare const WorkTraceabilityFields: {
    intentRefs: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly id: Schema.String;
        readonly role: Schema.Literals<readonly ["implements", "investigates", "verifies", "constrains"]>;
        readonly target: Schema.Struct<{
            readonly type: Schema.Union<readonly [Schema.Literals<readonly ["project", "project_goal", "prr", "feature", "scenario", "scenario_acceptance_criteria", "adr", "contract", "interface", "entity", "unit_test", "scenario_test", "acceptance_test"]>, Schema.String, Schema.Literal<"view">]>;
            readonly id: Schema.String;
            /** Required for qualified modeled objects and views; never interpreted as a filesystem path. */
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
    acceptanceItems: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly id: Schema.String;
        readonly text: Schema.String;
        readonly revision: Schema.String;
    }>>>;
    verificationObservations: Schema.optionalKey<Schema.$Array<Schema.Struct<{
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
};
export declare const IntentRefsUpdateRequestSchema: Schema.Struct<{
    readonly requestId: Schema.String;
    readonly id: Schema.NonEmptyString;
    readonly claimToken: Schema.optionalKey<Schema.String>;
    readonly expectedChecksum: Schema.String;
    readonly refs: Schema.$Array<Schema.Struct<{
        readonly id: Schema.String;
        readonly role: Schema.Literals<readonly ["implements", "investigates", "verifies", "constrains"]>;
        readonly target: Schema.Struct<{
            readonly type: Schema.Union<readonly [Schema.Literals<readonly ["project", "project_goal", "prr", "feature", "scenario", "scenario_acceptance_criteria", "adr", "contract", "interface", "entity", "unit_test", "scenario_test", "acceptance_test"]>, Schema.String, Schema.Literal<"view">]>;
            readonly id: Schema.String;
            /** Required for qualified modeled objects and views; never interpreted as a filesystem path. */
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
    }>>;
}>;
export declare const AcceptanceItemsUpdateRequestSchema: Schema.Struct<{
    readonly requestId: Schema.String;
    readonly id: Schema.NonEmptyString;
    readonly claimToken: Schema.optionalKey<Schema.String>;
    readonly expectedChecksum: Schema.String;
    readonly mode: Schema.Literals<readonly ["convert", "revise"]>;
    readonly items: Schema.$Array<Schema.Struct<{
        readonly id: Schema.String;
        readonly text: Schema.String;
    }>>;
    readonly note: Schema.String;
}>;
export declare const VerificationRecordRequestSchema: Schema.Struct<{
    readonly requestId: Schema.String;
    readonly id: Schema.NonEmptyString;
    readonly expectedChecksum: Schema.optionalKey<Schema.String>;
    readonly claimToken: Schema.optionalKey<Schema.String>;
    readonly observation: Schema.Struct<{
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
    }>;
}>;
export type WorkIntentRole = typeof WorkIntentRoleSchema.Type;
export type IntentTargetType = typeof IntentTargetTypeSchema.Type;
export type IntentTarget = typeof IntentTargetSchema.Type;
export type WorkIntentReference = typeof WorkIntentReferenceSchema.Type;
export type AcceptanceItem = typeof AcceptanceItemSchema.Type;
export type AcceptanceItemInput = typeof AcceptanceItemInputSchema.Type;
export type VerificationCriterion = typeof VerificationCriterionSchema.Type;
export type VerificationObservation = typeof VerificationObservationSchema.Type;
export type VerificationInput = typeof VerificationInputSchema.Type;
export type VerificationArtifact = typeof VerificationArtifactSchema.Type;
