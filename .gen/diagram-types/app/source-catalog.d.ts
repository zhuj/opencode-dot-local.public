import { Schema } from "effect";
import type { ObjectDefinition, RelationDescriptor } from "../lib/types.ts";
declare const coreOwners: readonly [readonly ["structree", readonly import("../subsystems/structree/types.ts").StructreeDefinition[]], readonly ["memory", readonly import("../object-fields/types.ts").ObjectFieldsDefinition<"common">[]], readonly ["progress", readonly import("../object-fields/types.ts").ObjectFieldsDefinition<"common">[]], readonly ["safe", readonly (Readonly<{
    name: "safe_art";
    directory: string;
    schema: Schema.Struct<{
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
    description: string;
    fieldsProfile: "common";
    relations: readonly RelationDescriptor[];
}> | Readonly<{
    name: "safe_assignment";
    directory: string;
    schema: Schema.Struct<{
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
    description: string;
    fieldsProfile: "common";
    relations: readonly RelationDescriptor[];
}> | Readonly<{
    name: "safe_capability";
    directory: string;
    schema: Schema.Struct<{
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
    description: string;
    fieldsProfile: "common";
    relations: readonly RelationDescriptor[];
}> | Readonly<{
    name: "safe_iteration";
    directory: string;
    schema: Schema.Struct<{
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
    description: string;
    fieldsProfile: "common";
    relations: readonly RelationDescriptor[];
}> | Readonly<{
    name: "safe_objective";
    directory: string;
    schema: Schema.Struct<{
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
    description: string;
    fieldsProfile: "common";
    relations: readonly RelationDescriptor[];
}> | Readonly<{
    name: "safe_observation";
    directory: string;
    schema: Schema.Struct<{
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
    description: string;
    fieldsProfile: "common";
    relations: readonly RelationDescriptor[];
}> | Readonly<{
    name: "safe_pi";
    directory: string;
    schema: Schema.Struct<{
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
    description: string;
    fieldsProfile: "common";
    relations: readonly RelationDescriptor[];
}> | Readonly<{
    name: "safe_portfolio";
    directory: string;
    schema: Schema.Struct<{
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
    description: string;
    fieldsProfile: "common";
    relations: readonly RelationDescriptor[];
}> | Readonly<{
    name: "safe_risk";
    directory: string;
    schema: Schema.Struct<{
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
    description: string;
    fieldsProfile: "common";
    relations: readonly RelationDescriptor[];
}> | Readonly<{
    name: "safe_team";
    directory: string;
    schema: Schema.Struct<{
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
    description: string;
    fieldsProfile: "common";
    relations: readonly RelationDescriptor[];
}> | Readonly<{
    name: "safe_value_stream";
    directory: string;
    schema: Schema.Struct<{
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
    description: string;
    fieldsProfile: "common";
    relations: readonly RelationDescriptor[];
}>)[]]];
/** `"tasks"` survives only as the frozen archive's group literal for task_queue. */
export type NativeSourceGroup = (typeof coreOwners)[number][0] | "project" | "tasks";
export interface NativeSourceRelation extends RelationDescriptor {
    readonly sourceType: string;
    readonly edgeId: string;
    readonly portId: string;
}
export interface NativeSourceDefinition {
    readonly name: string;
    readonly directory: string;
    readonly description: string;
    readonly group: NativeSourceGroup;
    readonly fieldsProfile?: string;
    readonly schema: Readonly<Record<string, unknown>>;
    readonly relations: readonly NativeSourceRelation[];
}
export interface NativeSourceCatalog {
    readonly definitions: readonly NativeSourceDefinition[];
}
export declare function sourceGroup(definition: ObjectDefinition): NativeSourceGroup;
/** Project a closed set of mounted definitions in registration order, without exporting codecs. */
export declare function createNativeSourceCatalog(definitions: readonly ObjectDefinition[]): NativeSourceCatalog;
export {};
