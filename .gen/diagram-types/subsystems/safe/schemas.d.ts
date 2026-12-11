import { Schema } from "effect";
export declare const SafeInputIdSchema: Schema.NonEmptyString;
export declare const SafeCalendarDateSchema: Schema.String;
export declare const SafePortfolioSchema: Schema.Struct<{
    readonly id: Schema.NonEmptyString;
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
    readonly title: Schema.String;
    readonly relations: Schema.Struct<{
        readonly projects: Schema.$Array<Schema.NonEmptyString>;
    }>;
}>;
export declare const SafeValueStreamSchema: Schema.Struct<{
    readonly id: Schema.NonEmptyString;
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
    readonly title: Schema.String;
    readonly kind: Schema.Literals<readonly ["development", "operational"]>;
    readonly relations: Schema.Struct<{
        readonly portfolio: Schema.NonEmptyString;
    }>;
}>;
export declare const SafeArtSchema: Schema.Struct<{
    readonly id: Schema.NonEmptyString;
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
    readonly title: Schema.String;
    readonly relations: Schema.Struct<{
        readonly valueStream: Schema.NonEmptyString;
        readonly project: Schema.NonEmptyString;
    }>;
}>;
export declare const SafeTeamSchema: Schema.Struct<{
    readonly id: Schema.NonEmptyString;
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
    readonly title: Schema.String;
    readonly relations: Schema.Struct<{
        readonly art: Schema.NonEmptyString;
        readonly queues: Schema.optionalKey<Schema.$Array<Schema.NonEmptyString>>;
    }>;
}>;
export declare const SafePiModeSchema: Schema.Literals<readonly ["core", "ai-native", "hybrid"]>;
export declare const SafePiSchema: Schema.Struct<{
    readonly id: Schema.NonEmptyString;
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
    readonly title: Schema.String;
    readonly startsOn: Schema.String;
    readonly endsOn: Schema.String;
    readonly mode: Schema.Literals<readonly ["core", "ai-native", "hybrid"]>;
    readonly relations: Schema.Struct<{
        readonly art: Schema.NonEmptyString;
    }>;
}>;
export declare const SafeIterationSchema: Schema.Struct<{
    readonly id: Schema.NonEmptyString;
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
    readonly title: Schema.String;
    readonly startsOn: Schema.String;
    readonly endsOn: Schema.String;
    readonly relations: Schema.Struct<{
        readonly pi: Schema.NonEmptyString;
    }>;
}>;
export declare const SafeObjectiveSchema: Schema.Struct<{
    readonly id: Schema.NonEmptyString;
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
    readonly title: Schema.String;
    readonly kind: Schema.Literals<readonly ["pi-objective", "outcome", "key-result"]>;
    readonly commitment: Schema.optionalKey<Schema.Literals<readonly ["committed", "uncommitted"]>>;
    readonly plannedBusinessValue: Schema.optionalKey<Schema.Int>;
    readonly actualBusinessValue: Schema.optionalKey<Schema.Int>;
    readonly metric: Schema.optionalKey<Schema.Struct<{
        readonly unit: Schema.String;
        readonly target: Schema.Finite;
        readonly baseline: Schema.optionalKey<Schema.Finite>;
        readonly actual: Schema.optionalKey<Schema.Finite>;
        readonly direction: Schema.optionalKey<Schema.Literals<readonly ["at-least", "at-most", "equal"]>>;
    }>>;
    readonly assessment: Schema.optionalKey<Schema.Struct<{
        readonly by: Schema.String;
        readonly note: Schema.String;
        readonly observedAt: Schema.optionalKey<Schema.String>;
    }>>;
    readonly relations: Schema.Struct<{
        readonly pi: Schema.optionalKey<Schema.NonEmptyString>;
        readonly portfolio: Schema.optionalKey<Schema.NonEmptyString>;
        readonly art: Schema.optionalKey<Schema.NonEmptyString>;
        readonly team: Schema.optionalKey<Schema.NonEmptyString>;
        readonly parent: Schema.optionalKey<Schema.NonEmptyString>;
        readonly goals: Schema.optionalKey<Schema.$Array<Schema.NonEmptyString>>;
        readonly features: Schema.optionalKey<Schema.$Array<Schema.NonEmptyString>>;
        readonly workItems: Schema.optionalKey<Schema.$Array<Schema.NonEmptyString>>;
        readonly decisions: Schema.optionalKey<Schema.$Array<Schema.NonEmptyString>>;
        readonly unitTests: Schema.optionalKey<Schema.$Array<Schema.NonEmptyString>>;
        readonly scenarioTests: Schema.optionalKey<Schema.$Array<Schema.NonEmptyString>>;
        readonly acceptanceTests: Schema.optionalKey<Schema.$Array<Schema.NonEmptyString>>;
    }>;
}>;
export declare const SafeObservationSchema: Schema.Struct<{
    readonly id: Schema.NonEmptyString;
    readonly name: Schema.String;
    readonly description: Schema.String;
    readonly createdAt: Schema.Date;
    readonly updatedAt: Schema.Date;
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
    readonly title: Schema.String;
    readonly measuredValue: Schema.Finite;
    readonly observedAt: Schema.String;
    readonly author: Schema.String;
    readonly note: Schema.optionalKey<Schema.String>;
    readonly evidences: Schema.$Array<Schema.Struct<{
        readonly kind: Schema.Literals<readonly ["source", "test-result", "owner-decision", "documentation"]>;
        readonly recordedAt: Schema.optionalKey<Schema.String>;
        readonly id: Schema.String;
        readonly source: Schema.Struct<{
            readonly root: Schema.Literal<"project">;
            readonly path: Schema.String;
            readonly locator: Schema.optionalKey<Schema.String>;
        }>;
        readonly description: Schema.String;
    }>>;
    readonly retiredAt: Schema.Null;
    readonly objectiveChecksum: Schema.String;
    readonly target: Schema.Struct<{
        readonly unit: Schema.String;
        readonly value: Schema.Finite;
        readonly direction: Schema.optionalKey<Schema.Literals<readonly ["at-least", "at-most", "equal"]>>;
    }>;
    readonly relations: Schema.Struct<{
        readonly objective: Schema.NonEmptyString;
        readonly followUpWorkItems: Schema.optionalKey<Schema.$Array<Schema.NonEmptyString>>;
    }>;
}>;
export declare const SafeRecordObservationRequestSchema: Schema.Struct<{
    readonly measuredValue: Schema.Finite;
    readonly observedAt: Schema.String;
    readonly author: Schema.String;
    readonly note: Schema.optionalKey<Schema.String>;
    readonly evidences: Schema.$Array<Schema.Struct<{
        readonly kind: Schema.Literals<readonly ["source", "test-result", "owner-decision", "documentation"]>;
        readonly recordedAt: Schema.optionalKey<Schema.String>;
        readonly id: Schema.String;
        readonly source: Schema.Struct<{
            readonly root: Schema.Literal<"project">;
            readonly path: Schema.String;
            readonly locator: Schema.optionalKey<Schema.String>;
        }>;
        readonly description: Schema.String;
    }>>;
    readonly requestId: Schema.String;
    readonly objectiveId: Schema.NonEmptyString;
    readonly expectedObjectiveChecksum: Schema.String;
    readonly followUpWorkItemIds: Schema.optionalKey<Schema.$Array<Schema.NonEmptyString>>;
}>;
export declare const SafeRoamSchema: Schema.Literals<readonly ["untriaged", "resolved", "owned", "accepted", "mitigated"]>;
export declare const SafeRiskSchema: Schema.Struct<{
    readonly id: Schema.NonEmptyString;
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
    readonly title: Schema.String;
    readonly roam: Schema.Literals<readonly ["untriaged", "resolved", "owned", "accepted", "mitigated"]>;
    readonly owner: Schema.optionalKey<Schema.String>;
    readonly decision: Schema.optionalKey<Schema.String>;
    readonly mitigation: Schema.optionalKey<Schema.String>;
    readonly relations: Schema.Struct<{
        readonly pi: Schema.NonEmptyString;
        readonly team: Schema.optionalKey<Schema.NonEmptyString>;
        readonly decisions: Schema.optionalKey<Schema.$Array<Schema.NonEmptyString>>;
        readonly mitigationWorkItems: Schema.optionalKey<Schema.$Array<Schema.NonEmptyString>>;
    }>;
}>;
export declare const SafeWsjfCohortSchema: Schema.String;
export declare const SafeWsjfScoreSchema: Schema.Struct<{
    readonly cohort: Schema.String;
    readonly businessValue: Schema.optionalKey<Schema.Finite>;
    readonly timeCriticality: Schema.optionalKey<Schema.Finite>;
    readonly riskReductionOpportunityEnablement: Schema.optionalKey<Schema.Finite>;
    readonly jobSize: Schema.optionalKey<Schema.Finite>;
}>;
export declare const SafeAssignmentSchema: Schema.Struct<{
    readonly id: Schema.NonEmptyString;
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
    readonly title: Schema.String;
    readonly estimate: Schema.optionalKey<Schema.Struct<{
        readonly value: Schema.Finite;
        readonly unit: Schema.String;
    }>>;
    readonly wsjf: Schema.optionalKey<Schema.Struct<{
        readonly cohort: Schema.String;
        readonly businessValue: Schema.optionalKey<Schema.Finite>;
        readonly timeCriticality: Schema.optionalKey<Schema.Finite>;
        readonly riskReductionOpportunityEnablement: Schema.optionalKey<Schema.Finite>;
        readonly jobSize: Schema.optionalKey<Schema.Finite>;
    }>>;
    readonly relations: Schema.Struct<{
        readonly pi: Schema.NonEmptyString;
        readonly team: Schema.optionalKey<Schema.NonEmptyString>;
        readonly iteration: Schema.optionalKey<Schema.NonEmptyString>;
        readonly feature: Schema.optionalKey<Schema.NonEmptyString>;
        readonly workItem: Schema.optionalKey<Schema.NonEmptyString>;
        readonly objectives: Schema.optionalKey<Schema.$Array<Schema.NonEmptyString>>;
    }>;
}>;
export declare const SafeCapabilitySchema: Schema.Struct<{
    readonly id: Schema.NonEmptyString;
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
    readonly title: Schema.String;
    readonly relations: Schema.Struct<{
        readonly valueStream: Schema.NonEmptyString;
        readonly features: Schema.optionalKey<Schema.$Array<Schema.NonEmptyString>>;
        readonly goals: Schema.optionalKey<Schema.$Array<Schema.NonEmptyString>>;
    }>;
}>;
export type SafePortfolio = typeof SafePortfolioSchema.Type;
export type SafeValueStream = typeof SafeValueStreamSchema.Type;
export type SafeArt = typeof SafeArtSchema.Type;
export type SafeTeam = typeof SafeTeamSchema.Type;
export type SafePi = typeof SafePiSchema.Type;
export type SafeIteration = typeof SafeIterationSchema.Type;
export type SafeObjective = typeof SafeObjectiveSchema.Type;
export type SafeObservation = typeof SafeObservationSchema.Type;
export type SafeRecordObservationRequest = typeof SafeRecordObservationRequestSchema.Type;
export type SafeRisk = typeof SafeRiskSchema.Type;
export type SafeAssignment = typeof SafeAssignmentSchema.Type;
export type SafeCapability = typeof SafeCapabilitySchema.Type;
