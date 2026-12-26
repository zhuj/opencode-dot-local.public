import { ObjectRegistry } from "../../lib/registry.ts";
import type { ObjectDefinition, ObjectFacade, RelationDescriptor } from "../../lib/types.ts";
export declare const safeDefinitions: readonly (Readonly<{
    name: "safe_art";
    directory: string;
    schema: import("effect/Schema").Struct<{
        readonly id: import("effect/Schema").NonEmptyString;
        readonly name: import("effect/Schema").String;
        readonly description: import("effect/Schema").String;
        readonly createdAt: import("effect/Schema").Date;
        readonly updatedAt: import("effect/Schema").Date;
        readonly retiredAt: import("effect/Schema").NullOr<import("effect/Schema").Date>;
        readonly archivedAt: import("effect/Schema").optionalKey<import("effect/Schema").NullOr<import("effect/Schema").compose<import("effect/Schema").DateFromString, import("effect/Schema").String>>>;
        readonly deletedAt: import("effect/Schema").optionalKey<import("effect/Schema").NullOr<import("effect/Schema").compose<import("effect/Schema").DateFromString, import("effect/Schema").String>>>;
        readonly tags: import("effect/Schema").$Record<import("effect/Schema").String, import("effect/Schema").String>;
        readonly metadata: import("effect/Schema").$Record<import("effect/Schema").String, import("effect/Schema").Any>;
        readonly fileBindings: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly root: import("effect/Schema").Literal<"project">;
            readonly path: import("effect/Schema").String;
            readonly role: import("effect/Schema").Literals<readonly ["implementation", "test", "documentation"]>;
            readonly symbol: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>>;
        readonly evidences: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly id: import("effect/Schema").String;
            readonly kind: import("effect/Schema").Literals<readonly ["source", "test-result", "owner-decision", "documentation"]>;
            readonly source: import("effect/Schema").Struct<{
                readonly root: import("effect/Schema").Literal<"project">;
                readonly path: import("effect/Schema").String;
                readonly locator: import("effect/Schema").optionalKey<import("effect/Schema").String>;
            }>;
            readonly description: import("effect/Schema").String;
            readonly recordedAt: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>>;
        readonly reviews: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly id: import("effect/Schema").String;
            readonly reviewedAt: import("effect/Schema").String;
            readonly scope: import("effect/Schema").$Array<import("effect/Schema").String>;
            readonly limitations: import("effect/Schema").$Array<import("effect/Schema").String>;
            readonly workingTree: import("effect/Schema").Literals<readonly ["clean", "dirty", "unknown"]>;
            readonly commit: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>>;
        readonly knowledgeGraph: import("effect/Schema").optionalKey<import("effect/Schema").Struct<{
            readonly observations: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").String>>;
            readonly relations: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
                readonly target: import("effect/Schema").Struct<{
                    readonly type: import("effect/Schema").String;
                    readonly id: import("effect/Schema").NonEmptyString;
                    readonly instance: import("effect/Schema").optionalKey<import("effect/Schema").String>;
                }>;
                readonly relationType: import("effect/Schema").String;
            }>>>;
            readonly entity: import("effect/Schema").optionalKey<import("effect/Schema").Struct<{
                readonly name: import("effect/Schema").String;
                readonly entityType: import("effect/Schema").String;
                readonly instance: import("effect/Schema").String;
            }>>;
        }>>;
        readonly flex: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly type: import("effect/Schema").String;
            readonly schemaVersion: import("effect/Schema").optionalKey<import("effect/Schema").Int>;
            readonly card: import("effect/Schema").$Record<import("effect/Schema").String, import("effect/Schema").Any>;
            readonly updatedAt: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>>;
        readonly title: import("effect/Schema").String;
        readonly relations: import("effect/Schema").Struct<{
            readonly valueStream: import("effect/Schema").NonEmptyString;
            readonly project: import("effect/Schema").NonEmptyString;
        }>;
    }>;
    description: string;
    fieldsProfile: "common";
    relations: readonly RelationDescriptor[];
}> | Readonly<{
    name: "safe_assignment";
    directory: string;
    schema: import("effect/Schema").Struct<{
        readonly id: import("effect/Schema").NonEmptyString;
        readonly name: import("effect/Schema").String;
        readonly description: import("effect/Schema").String;
        readonly createdAt: import("effect/Schema").Date;
        readonly updatedAt: import("effect/Schema").Date;
        readonly retiredAt: import("effect/Schema").NullOr<import("effect/Schema").Date>;
        readonly archivedAt: import("effect/Schema").optionalKey<import("effect/Schema").NullOr<import("effect/Schema").compose<import("effect/Schema").DateFromString, import("effect/Schema").String>>>;
        readonly deletedAt: import("effect/Schema").optionalKey<import("effect/Schema").NullOr<import("effect/Schema").compose<import("effect/Schema").DateFromString, import("effect/Schema").String>>>;
        readonly tags: import("effect/Schema").$Record<import("effect/Schema").String, import("effect/Schema").String>;
        readonly metadata: import("effect/Schema").$Record<import("effect/Schema").String, import("effect/Schema").Any>;
        readonly fileBindings: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly root: import("effect/Schema").Literal<"project">;
            readonly path: import("effect/Schema").String;
            readonly role: import("effect/Schema").Literals<readonly ["implementation", "test", "documentation"]>;
            readonly symbol: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>>;
        readonly evidences: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly id: import("effect/Schema").String;
            readonly kind: import("effect/Schema").Literals<readonly ["source", "test-result", "owner-decision", "documentation"]>;
            readonly source: import("effect/Schema").Struct<{
                readonly root: import("effect/Schema").Literal<"project">;
                readonly path: import("effect/Schema").String;
                readonly locator: import("effect/Schema").optionalKey<import("effect/Schema").String>;
            }>;
            readonly description: import("effect/Schema").String;
            readonly recordedAt: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>>;
        readonly reviews: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly id: import("effect/Schema").String;
            readonly reviewedAt: import("effect/Schema").String;
            readonly scope: import("effect/Schema").$Array<import("effect/Schema").String>;
            readonly limitations: import("effect/Schema").$Array<import("effect/Schema").String>;
            readonly workingTree: import("effect/Schema").Literals<readonly ["clean", "dirty", "unknown"]>;
            readonly commit: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>>;
        readonly knowledgeGraph: import("effect/Schema").optionalKey<import("effect/Schema").Struct<{
            readonly observations: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").String>>;
            readonly relations: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
                readonly target: import("effect/Schema").Struct<{
                    readonly type: import("effect/Schema").String;
                    readonly id: import("effect/Schema").NonEmptyString;
                    readonly instance: import("effect/Schema").optionalKey<import("effect/Schema").String>;
                }>;
                readonly relationType: import("effect/Schema").String;
            }>>>;
            readonly entity: import("effect/Schema").optionalKey<import("effect/Schema").Struct<{
                readonly name: import("effect/Schema").String;
                readonly entityType: import("effect/Schema").String;
                readonly instance: import("effect/Schema").String;
            }>>;
        }>>;
        readonly flex: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly type: import("effect/Schema").String;
            readonly schemaVersion: import("effect/Schema").optionalKey<import("effect/Schema").Int>;
            readonly card: import("effect/Schema").$Record<import("effect/Schema").String, import("effect/Schema").Any>;
            readonly updatedAt: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>>;
        readonly title: import("effect/Schema").String;
        readonly estimate: import("effect/Schema").optionalKey<import("effect/Schema").Struct<{
            readonly value: import("effect/Schema").Finite;
            readonly unit: import("effect/Schema").String;
        }>>;
        readonly wsjf: import("effect/Schema").optionalKey<import("effect/Schema").Struct<{
            readonly cohort: import("effect/Schema").String;
            readonly businessValue: import("effect/Schema").optionalKey<import("effect/Schema").Finite>;
            readonly timeCriticality: import("effect/Schema").optionalKey<import("effect/Schema").Finite>;
            readonly riskReductionOpportunityEnablement: import("effect/Schema").optionalKey<import("effect/Schema").Finite>;
            readonly jobSize: import("effect/Schema").optionalKey<import("effect/Schema").Finite>;
        }>>;
        readonly relations: import("effect/Schema").Struct<{
            readonly pi: import("effect/Schema").NonEmptyString;
            readonly team: import("effect/Schema").optionalKey<import("effect/Schema").NonEmptyString>;
            readonly iteration: import("effect/Schema").optionalKey<import("effect/Schema").NonEmptyString>;
            readonly feature: import("effect/Schema").optionalKey<import("effect/Schema").NonEmptyString>;
            readonly workItem: import("effect/Schema").optionalKey<import("effect/Schema").NonEmptyString>;
            readonly objectives: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").NonEmptyString>>;
        }>;
    }>;
    description: string;
    fieldsProfile: "common";
    relations: readonly RelationDescriptor[];
}> | Readonly<{
    name: "safe_capability";
    directory: string;
    schema: import("effect/Schema").Struct<{
        readonly id: import("effect/Schema").NonEmptyString;
        readonly name: import("effect/Schema").String;
        readonly description: import("effect/Schema").String;
        readonly createdAt: import("effect/Schema").Date;
        readonly updatedAt: import("effect/Schema").Date;
        readonly retiredAt: import("effect/Schema").NullOr<import("effect/Schema").Date>;
        readonly archivedAt: import("effect/Schema").optionalKey<import("effect/Schema").NullOr<import("effect/Schema").compose<import("effect/Schema").DateFromString, import("effect/Schema").String>>>;
        readonly deletedAt: import("effect/Schema").optionalKey<import("effect/Schema").NullOr<import("effect/Schema").compose<import("effect/Schema").DateFromString, import("effect/Schema").String>>>;
        readonly tags: import("effect/Schema").$Record<import("effect/Schema").String, import("effect/Schema").String>;
        readonly metadata: import("effect/Schema").$Record<import("effect/Schema").String, import("effect/Schema").Any>;
        readonly fileBindings: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly root: import("effect/Schema").Literal<"project">;
            readonly path: import("effect/Schema").String;
            readonly role: import("effect/Schema").Literals<readonly ["implementation", "test", "documentation"]>;
            readonly symbol: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>>;
        readonly evidences: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly id: import("effect/Schema").String;
            readonly kind: import("effect/Schema").Literals<readonly ["source", "test-result", "owner-decision", "documentation"]>;
            readonly source: import("effect/Schema").Struct<{
                readonly root: import("effect/Schema").Literal<"project">;
                readonly path: import("effect/Schema").String;
                readonly locator: import("effect/Schema").optionalKey<import("effect/Schema").String>;
            }>;
            readonly description: import("effect/Schema").String;
            readonly recordedAt: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>>;
        readonly reviews: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly id: import("effect/Schema").String;
            readonly reviewedAt: import("effect/Schema").String;
            readonly scope: import("effect/Schema").$Array<import("effect/Schema").String>;
            readonly limitations: import("effect/Schema").$Array<import("effect/Schema").String>;
            readonly workingTree: import("effect/Schema").Literals<readonly ["clean", "dirty", "unknown"]>;
            readonly commit: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>>;
        readonly knowledgeGraph: import("effect/Schema").optionalKey<import("effect/Schema").Struct<{
            readonly observations: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").String>>;
            readonly relations: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
                readonly target: import("effect/Schema").Struct<{
                    readonly type: import("effect/Schema").String;
                    readonly id: import("effect/Schema").NonEmptyString;
                    readonly instance: import("effect/Schema").optionalKey<import("effect/Schema").String>;
                }>;
                readonly relationType: import("effect/Schema").String;
            }>>>;
            readonly entity: import("effect/Schema").optionalKey<import("effect/Schema").Struct<{
                readonly name: import("effect/Schema").String;
                readonly entityType: import("effect/Schema").String;
                readonly instance: import("effect/Schema").String;
            }>>;
        }>>;
        readonly flex: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly type: import("effect/Schema").String;
            readonly schemaVersion: import("effect/Schema").optionalKey<import("effect/Schema").Int>;
            readonly card: import("effect/Schema").$Record<import("effect/Schema").String, import("effect/Schema").Any>;
            readonly updatedAt: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>>;
        readonly title: import("effect/Schema").String;
        readonly relations: import("effect/Schema").Struct<{
            readonly valueStream: import("effect/Schema").NonEmptyString;
            readonly features: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").NonEmptyString>>;
            readonly goals: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").NonEmptyString>>;
        }>;
    }>;
    description: string;
    fieldsProfile: "common";
    relations: readonly RelationDescriptor[];
}> | Readonly<{
    name: "safe_iteration";
    directory: string;
    schema: import("effect/Schema").Struct<{
        readonly id: import("effect/Schema").NonEmptyString;
        readonly name: import("effect/Schema").String;
        readonly description: import("effect/Schema").String;
        readonly createdAt: import("effect/Schema").Date;
        readonly updatedAt: import("effect/Schema").Date;
        readonly retiredAt: import("effect/Schema").NullOr<import("effect/Schema").Date>;
        readonly archivedAt: import("effect/Schema").optionalKey<import("effect/Schema").NullOr<import("effect/Schema").compose<import("effect/Schema").DateFromString, import("effect/Schema").String>>>;
        readonly deletedAt: import("effect/Schema").optionalKey<import("effect/Schema").NullOr<import("effect/Schema").compose<import("effect/Schema").DateFromString, import("effect/Schema").String>>>;
        readonly tags: import("effect/Schema").$Record<import("effect/Schema").String, import("effect/Schema").String>;
        readonly metadata: import("effect/Schema").$Record<import("effect/Schema").String, import("effect/Schema").Any>;
        readonly fileBindings: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly root: import("effect/Schema").Literal<"project">;
            readonly path: import("effect/Schema").String;
            readonly role: import("effect/Schema").Literals<readonly ["implementation", "test", "documentation"]>;
            readonly symbol: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>>;
        readonly evidences: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly id: import("effect/Schema").String;
            readonly kind: import("effect/Schema").Literals<readonly ["source", "test-result", "owner-decision", "documentation"]>;
            readonly source: import("effect/Schema").Struct<{
                readonly root: import("effect/Schema").Literal<"project">;
                readonly path: import("effect/Schema").String;
                readonly locator: import("effect/Schema").optionalKey<import("effect/Schema").String>;
            }>;
            readonly description: import("effect/Schema").String;
            readonly recordedAt: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>>;
        readonly reviews: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly id: import("effect/Schema").String;
            readonly reviewedAt: import("effect/Schema").String;
            readonly scope: import("effect/Schema").$Array<import("effect/Schema").String>;
            readonly limitations: import("effect/Schema").$Array<import("effect/Schema").String>;
            readonly workingTree: import("effect/Schema").Literals<readonly ["clean", "dirty", "unknown"]>;
            readonly commit: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>>;
        readonly knowledgeGraph: import("effect/Schema").optionalKey<import("effect/Schema").Struct<{
            readonly observations: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").String>>;
            readonly relations: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
                readonly target: import("effect/Schema").Struct<{
                    readonly type: import("effect/Schema").String;
                    readonly id: import("effect/Schema").NonEmptyString;
                    readonly instance: import("effect/Schema").optionalKey<import("effect/Schema").String>;
                }>;
                readonly relationType: import("effect/Schema").String;
            }>>>;
            readonly entity: import("effect/Schema").optionalKey<import("effect/Schema").Struct<{
                readonly name: import("effect/Schema").String;
                readonly entityType: import("effect/Schema").String;
                readonly instance: import("effect/Schema").String;
            }>>;
        }>>;
        readonly flex: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly type: import("effect/Schema").String;
            readonly schemaVersion: import("effect/Schema").optionalKey<import("effect/Schema").Int>;
            readonly card: import("effect/Schema").$Record<import("effect/Schema").String, import("effect/Schema").Any>;
            readonly updatedAt: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>>;
        readonly title: import("effect/Schema").String;
        readonly startsOn: import("effect/Schema").String;
        readonly endsOn: import("effect/Schema").String;
        readonly relations: import("effect/Schema").Struct<{
            readonly pi: import("effect/Schema").NonEmptyString;
        }>;
    }>;
    description: string;
    fieldsProfile: "common";
    relations: readonly RelationDescriptor[];
}> | Readonly<{
    name: "safe_objective";
    directory: string;
    schema: import("effect/Schema").Struct<{
        readonly id: import("effect/Schema").NonEmptyString;
        readonly name: import("effect/Schema").String;
        readonly description: import("effect/Schema").String;
        readonly createdAt: import("effect/Schema").Date;
        readonly updatedAt: import("effect/Schema").Date;
        readonly retiredAt: import("effect/Schema").NullOr<import("effect/Schema").Date>;
        readonly archivedAt: import("effect/Schema").optionalKey<import("effect/Schema").NullOr<import("effect/Schema").compose<import("effect/Schema").DateFromString, import("effect/Schema").String>>>;
        readonly deletedAt: import("effect/Schema").optionalKey<import("effect/Schema").NullOr<import("effect/Schema").compose<import("effect/Schema").DateFromString, import("effect/Schema").String>>>;
        readonly tags: import("effect/Schema").$Record<import("effect/Schema").String, import("effect/Schema").String>;
        readonly metadata: import("effect/Schema").$Record<import("effect/Schema").String, import("effect/Schema").Any>;
        readonly fileBindings: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly root: import("effect/Schema").Literal<"project">;
            readonly path: import("effect/Schema").String;
            readonly role: import("effect/Schema").Literals<readonly ["implementation", "test", "documentation"]>;
            readonly symbol: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>>;
        readonly evidences: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly id: import("effect/Schema").String;
            readonly kind: import("effect/Schema").Literals<readonly ["source", "test-result", "owner-decision", "documentation"]>;
            readonly source: import("effect/Schema").Struct<{
                readonly root: import("effect/Schema").Literal<"project">;
                readonly path: import("effect/Schema").String;
                readonly locator: import("effect/Schema").optionalKey<import("effect/Schema").String>;
            }>;
            readonly description: import("effect/Schema").String;
            readonly recordedAt: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>>;
        readonly reviews: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly id: import("effect/Schema").String;
            readonly reviewedAt: import("effect/Schema").String;
            readonly scope: import("effect/Schema").$Array<import("effect/Schema").String>;
            readonly limitations: import("effect/Schema").$Array<import("effect/Schema").String>;
            readonly workingTree: import("effect/Schema").Literals<readonly ["clean", "dirty", "unknown"]>;
            readonly commit: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>>;
        readonly knowledgeGraph: import("effect/Schema").optionalKey<import("effect/Schema").Struct<{
            readonly observations: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").String>>;
            readonly relations: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
                readonly target: import("effect/Schema").Struct<{
                    readonly type: import("effect/Schema").String;
                    readonly id: import("effect/Schema").NonEmptyString;
                    readonly instance: import("effect/Schema").optionalKey<import("effect/Schema").String>;
                }>;
                readonly relationType: import("effect/Schema").String;
            }>>>;
            readonly entity: import("effect/Schema").optionalKey<import("effect/Schema").Struct<{
                readonly name: import("effect/Schema").String;
                readonly entityType: import("effect/Schema").String;
                readonly instance: import("effect/Schema").String;
            }>>;
        }>>;
        readonly flex: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly type: import("effect/Schema").String;
            readonly schemaVersion: import("effect/Schema").optionalKey<import("effect/Schema").Int>;
            readonly card: import("effect/Schema").$Record<import("effect/Schema").String, import("effect/Schema").Any>;
            readonly updatedAt: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>>;
        readonly title: import("effect/Schema").String;
        readonly kind: import("effect/Schema").Literals<readonly ["pi-objective", "outcome", "key-result"]>;
        readonly commitment: import("effect/Schema").optionalKey<import("effect/Schema").Literals<readonly ["committed", "uncommitted"]>>;
        readonly plannedBusinessValue: import("effect/Schema").optionalKey<import("effect/Schema").Int>;
        readonly actualBusinessValue: import("effect/Schema").optionalKey<import("effect/Schema").Int>;
        readonly metric: import("effect/Schema").optionalKey<import("effect/Schema").Struct<{
            readonly unit: import("effect/Schema").String;
            readonly target: import("effect/Schema").Finite;
            readonly baseline: import("effect/Schema").optionalKey<import("effect/Schema").Finite>;
            readonly actual: import("effect/Schema").optionalKey<import("effect/Schema").Finite>;
            readonly direction: import("effect/Schema").optionalKey<import("effect/Schema").Literals<readonly ["at-least", "at-most", "equal"]>>;
        }>>;
        readonly assessment: import("effect/Schema").optionalKey<import("effect/Schema").Struct<{
            readonly by: import("effect/Schema").String;
            readonly note: import("effect/Schema").String;
            readonly observedAt: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>;
        readonly relations: import("effect/Schema").Struct<{
            readonly pi: import("effect/Schema").optionalKey<import("effect/Schema").NonEmptyString>;
            readonly portfolio: import("effect/Schema").optionalKey<import("effect/Schema").NonEmptyString>;
            readonly art: import("effect/Schema").optionalKey<import("effect/Schema").NonEmptyString>;
            readonly team: import("effect/Schema").optionalKey<import("effect/Schema").NonEmptyString>;
            readonly parent: import("effect/Schema").optionalKey<import("effect/Schema").NonEmptyString>;
            readonly goals: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").NonEmptyString>>;
            readonly features: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").NonEmptyString>>;
            readonly workItems: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").NonEmptyString>>;
            readonly decisions: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").NonEmptyString>>;
            readonly unitTests: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").NonEmptyString>>;
            readonly scenarioTests: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").NonEmptyString>>;
            readonly acceptanceTests: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").NonEmptyString>>;
        }>;
    }>;
    description: string;
    fieldsProfile: "common";
    relations: readonly RelationDescriptor[];
}> | Readonly<{
    name: "safe_observation";
    directory: string;
    schema: import("effect/Schema").Struct<{
        readonly id: import("effect/Schema").NonEmptyString;
        readonly name: import("effect/Schema").String;
        readonly description: import("effect/Schema").String;
        readonly createdAt: import("effect/Schema").Date;
        readonly updatedAt: import("effect/Schema").Date;
        readonly archivedAt: import("effect/Schema").optionalKey<import("effect/Schema").NullOr<import("effect/Schema").compose<import("effect/Schema").DateFromString, import("effect/Schema").String>>>;
        readonly deletedAt: import("effect/Schema").optionalKey<import("effect/Schema").NullOr<import("effect/Schema").compose<import("effect/Schema").DateFromString, import("effect/Schema").String>>>;
        readonly tags: import("effect/Schema").$Record<import("effect/Schema").String, import("effect/Schema").String>;
        readonly metadata: import("effect/Schema").$Record<import("effect/Schema").String, import("effect/Schema").Any>;
        readonly fileBindings: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly root: import("effect/Schema").Literal<"project">;
            readonly path: import("effect/Schema").String;
            readonly role: import("effect/Schema").Literals<readonly ["implementation", "test", "documentation"]>;
            readonly symbol: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>>;
        readonly reviews: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly id: import("effect/Schema").String;
            readonly reviewedAt: import("effect/Schema").String;
            readonly scope: import("effect/Schema").$Array<import("effect/Schema").String>;
            readonly limitations: import("effect/Schema").$Array<import("effect/Schema").String>;
            readonly workingTree: import("effect/Schema").Literals<readonly ["clean", "dirty", "unknown"]>;
            readonly commit: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>>;
        readonly knowledgeGraph: import("effect/Schema").optionalKey<import("effect/Schema").Struct<{
            readonly observations: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").String>>;
            readonly relations: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
                readonly target: import("effect/Schema").Struct<{
                    readonly type: import("effect/Schema").String;
                    readonly id: import("effect/Schema").NonEmptyString;
                    readonly instance: import("effect/Schema").optionalKey<import("effect/Schema").String>;
                }>;
                readonly relationType: import("effect/Schema").String;
            }>>>;
            readonly entity: import("effect/Schema").optionalKey<import("effect/Schema").Struct<{
                readonly name: import("effect/Schema").String;
                readonly entityType: import("effect/Schema").String;
                readonly instance: import("effect/Schema").String;
            }>>;
        }>>;
        readonly flex: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly type: import("effect/Schema").String;
            readonly schemaVersion: import("effect/Schema").optionalKey<import("effect/Schema").Int>;
            readonly card: import("effect/Schema").$Record<import("effect/Schema").String, import("effect/Schema").Any>;
            readonly updatedAt: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>>;
        readonly title: import("effect/Schema").String;
        readonly measuredValue: import("effect/Schema").Finite;
        readonly observedAt: import("effect/Schema").String;
        readonly author: import("effect/Schema").String;
        readonly note: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        readonly evidences: import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly kind: import("effect/Schema").Literals<readonly ["source", "test-result", "owner-decision", "documentation"]>;
            readonly recordedAt: import("effect/Schema").optionalKey<import("effect/Schema").String>;
            readonly id: import("effect/Schema").String;
            readonly source: import("effect/Schema").Struct<{
                readonly root: import("effect/Schema").Literal<"project">;
                readonly path: import("effect/Schema").String;
                readonly locator: import("effect/Schema").optionalKey<import("effect/Schema").String>;
            }>;
            readonly description: import("effect/Schema").String;
        }>>;
        readonly retiredAt: import("effect/Schema").Null;
        readonly objectiveChecksum: import("effect/Schema").String;
        readonly target: import("effect/Schema").Struct<{
            readonly unit: import("effect/Schema").String;
            readonly value: import("effect/Schema").Finite;
            readonly direction: import("effect/Schema").optionalKey<import("effect/Schema").Literals<readonly ["at-least", "at-most", "equal"]>>;
        }>;
        readonly relations: import("effect/Schema").Struct<{
            readonly objective: import("effect/Schema").NonEmptyString;
            readonly followUpWorkItems: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").NonEmptyString>>;
        }>;
    }>;
    description: string;
    fieldsProfile: "common";
    relations: readonly RelationDescriptor[];
}> | Readonly<{
    name: "safe_pi";
    directory: string;
    schema: import("effect/Schema").Struct<{
        readonly id: import("effect/Schema").NonEmptyString;
        readonly name: import("effect/Schema").String;
        readonly description: import("effect/Schema").String;
        readonly createdAt: import("effect/Schema").Date;
        readonly updatedAt: import("effect/Schema").Date;
        readonly retiredAt: import("effect/Schema").NullOr<import("effect/Schema").Date>;
        readonly archivedAt: import("effect/Schema").optionalKey<import("effect/Schema").NullOr<import("effect/Schema").compose<import("effect/Schema").DateFromString, import("effect/Schema").String>>>;
        readonly deletedAt: import("effect/Schema").optionalKey<import("effect/Schema").NullOr<import("effect/Schema").compose<import("effect/Schema").DateFromString, import("effect/Schema").String>>>;
        readonly tags: import("effect/Schema").$Record<import("effect/Schema").String, import("effect/Schema").String>;
        readonly metadata: import("effect/Schema").$Record<import("effect/Schema").String, import("effect/Schema").Any>;
        readonly fileBindings: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly root: import("effect/Schema").Literal<"project">;
            readonly path: import("effect/Schema").String;
            readonly role: import("effect/Schema").Literals<readonly ["implementation", "test", "documentation"]>;
            readonly symbol: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>>;
        readonly evidences: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly id: import("effect/Schema").String;
            readonly kind: import("effect/Schema").Literals<readonly ["source", "test-result", "owner-decision", "documentation"]>;
            readonly source: import("effect/Schema").Struct<{
                readonly root: import("effect/Schema").Literal<"project">;
                readonly path: import("effect/Schema").String;
                readonly locator: import("effect/Schema").optionalKey<import("effect/Schema").String>;
            }>;
            readonly description: import("effect/Schema").String;
            readonly recordedAt: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>>;
        readonly reviews: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly id: import("effect/Schema").String;
            readonly reviewedAt: import("effect/Schema").String;
            readonly scope: import("effect/Schema").$Array<import("effect/Schema").String>;
            readonly limitations: import("effect/Schema").$Array<import("effect/Schema").String>;
            readonly workingTree: import("effect/Schema").Literals<readonly ["clean", "dirty", "unknown"]>;
            readonly commit: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>>;
        readonly knowledgeGraph: import("effect/Schema").optionalKey<import("effect/Schema").Struct<{
            readonly observations: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").String>>;
            readonly relations: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
                readonly target: import("effect/Schema").Struct<{
                    readonly type: import("effect/Schema").String;
                    readonly id: import("effect/Schema").NonEmptyString;
                    readonly instance: import("effect/Schema").optionalKey<import("effect/Schema").String>;
                }>;
                readonly relationType: import("effect/Schema").String;
            }>>>;
            readonly entity: import("effect/Schema").optionalKey<import("effect/Schema").Struct<{
                readonly name: import("effect/Schema").String;
                readonly entityType: import("effect/Schema").String;
                readonly instance: import("effect/Schema").String;
            }>>;
        }>>;
        readonly flex: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly type: import("effect/Schema").String;
            readonly schemaVersion: import("effect/Schema").optionalKey<import("effect/Schema").Int>;
            readonly card: import("effect/Schema").$Record<import("effect/Schema").String, import("effect/Schema").Any>;
            readonly updatedAt: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>>;
        readonly title: import("effect/Schema").String;
        readonly startsOn: import("effect/Schema").String;
        readonly endsOn: import("effect/Schema").String;
        readonly mode: import("effect/Schema").Literals<readonly ["core", "ai-native", "hybrid"]>;
        readonly relations: import("effect/Schema").Struct<{
            readonly art: import("effect/Schema").NonEmptyString;
        }>;
    }>;
    description: string;
    fieldsProfile: "common";
    relations: readonly RelationDescriptor[];
}> | Readonly<{
    name: "safe_portfolio";
    directory: string;
    schema: import("effect/Schema").Struct<{
        readonly id: import("effect/Schema").NonEmptyString;
        readonly name: import("effect/Schema").String;
        readonly description: import("effect/Schema").String;
        readonly createdAt: import("effect/Schema").Date;
        readonly updatedAt: import("effect/Schema").Date;
        readonly retiredAt: import("effect/Schema").NullOr<import("effect/Schema").Date>;
        readonly archivedAt: import("effect/Schema").optionalKey<import("effect/Schema").NullOr<import("effect/Schema").compose<import("effect/Schema").DateFromString, import("effect/Schema").String>>>;
        readonly deletedAt: import("effect/Schema").optionalKey<import("effect/Schema").NullOr<import("effect/Schema").compose<import("effect/Schema").DateFromString, import("effect/Schema").String>>>;
        readonly tags: import("effect/Schema").$Record<import("effect/Schema").String, import("effect/Schema").String>;
        readonly metadata: import("effect/Schema").$Record<import("effect/Schema").String, import("effect/Schema").Any>;
        readonly fileBindings: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly root: import("effect/Schema").Literal<"project">;
            readonly path: import("effect/Schema").String;
            readonly role: import("effect/Schema").Literals<readonly ["implementation", "test", "documentation"]>;
            readonly symbol: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>>;
        readonly evidences: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly id: import("effect/Schema").String;
            readonly kind: import("effect/Schema").Literals<readonly ["source", "test-result", "owner-decision", "documentation"]>;
            readonly source: import("effect/Schema").Struct<{
                readonly root: import("effect/Schema").Literal<"project">;
                readonly path: import("effect/Schema").String;
                readonly locator: import("effect/Schema").optionalKey<import("effect/Schema").String>;
            }>;
            readonly description: import("effect/Schema").String;
            readonly recordedAt: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>>;
        readonly reviews: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly id: import("effect/Schema").String;
            readonly reviewedAt: import("effect/Schema").String;
            readonly scope: import("effect/Schema").$Array<import("effect/Schema").String>;
            readonly limitations: import("effect/Schema").$Array<import("effect/Schema").String>;
            readonly workingTree: import("effect/Schema").Literals<readonly ["clean", "dirty", "unknown"]>;
            readonly commit: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>>;
        readonly knowledgeGraph: import("effect/Schema").optionalKey<import("effect/Schema").Struct<{
            readonly observations: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").String>>;
            readonly relations: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
                readonly target: import("effect/Schema").Struct<{
                    readonly type: import("effect/Schema").String;
                    readonly id: import("effect/Schema").NonEmptyString;
                    readonly instance: import("effect/Schema").optionalKey<import("effect/Schema").String>;
                }>;
                readonly relationType: import("effect/Schema").String;
            }>>>;
            readonly entity: import("effect/Schema").optionalKey<import("effect/Schema").Struct<{
                readonly name: import("effect/Schema").String;
                readonly entityType: import("effect/Schema").String;
                readonly instance: import("effect/Schema").String;
            }>>;
        }>>;
        readonly flex: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly type: import("effect/Schema").String;
            readonly schemaVersion: import("effect/Schema").optionalKey<import("effect/Schema").Int>;
            readonly card: import("effect/Schema").$Record<import("effect/Schema").String, import("effect/Schema").Any>;
            readonly updatedAt: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>>;
        readonly title: import("effect/Schema").String;
        readonly relations: import("effect/Schema").Struct<{
            readonly projects: import("effect/Schema").$Array<import("effect/Schema").NonEmptyString>;
        }>;
    }>;
    description: string;
    fieldsProfile: "common";
    relations: readonly RelationDescriptor[];
}> | Readonly<{
    name: "safe_risk";
    directory: string;
    schema: import("effect/Schema").Struct<{
        readonly id: import("effect/Schema").NonEmptyString;
        readonly name: import("effect/Schema").String;
        readonly description: import("effect/Schema").String;
        readonly createdAt: import("effect/Schema").Date;
        readonly updatedAt: import("effect/Schema").Date;
        readonly retiredAt: import("effect/Schema").NullOr<import("effect/Schema").Date>;
        readonly archivedAt: import("effect/Schema").optionalKey<import("effect/Schema").NullOr<import("effect/Schema").compose<import("effect/Schema").DateFromString, import("effect/Schema").String>>>;
        readonly deletedAt: import("effect/Schema").optionalKey<import("effect/Schema").NullOr<import("effect/Schema").compose<import("effect/Schema").DateFromString, import("effect/Schema").String>>>;
        readonly tags: import("effect/Schema").$Record<import("effect/Schema").String, import("effect/Schema").String>;
        readonly metadata: import("effect/Schema").$Record<import("effect/Schema").String, import("effect/Schema").Any>;
        readonly fileBindings: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly root: import("effect/Schema").Literal<"project">;
            readonly path: import("effect/Schema").String;
            readonly role: import("effect/Schema").Literals<readonly ["implementation", "test", "documentation"]>;
            readonly symbol: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>>;
        readonly evidences: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly id: import("effect/Schema").String;
            readonly kind: import("effect/Schema").Literals<readonly ["source", "test-result", "owner-decision", "documentation"]>;
            readonly source: import("effect/Schema").Struct<{
                readonly root: import("effect/Schema").Literal<"project">;
                readonly path: import("effect/Schema").String;
                readonly locator: import("effect/Schema").optionalKey<import("effect/Schema").String>;
            }>;
            readonly description: import("effect/Schema").String;
            readonly recordedAt: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>>;
        readonly reviews: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly id: import("effect/Schema").String;
            readonly reviewedAt: import("effect/Schema").String;
            readonly scope: import("effect/Schema").$Array<import("effect/Schema").String>;
            readonly limitations: import("effect/Schema").$Array<import("effect/Schema").String>;
            readonly workingTree: import("effect/Schema").Literals<readonly ["clean", "dirty", "unknown"]>;
            readonly commit: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>>;
        readonly knowledgeGraph: import("effect/Schema").optionalKey<import("effect/Schema").Struct<{
            readonly observations: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").String>>;
            readonly relations: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
                readonly target: import("effect/Schema").Struct<{
                    readonly type: import("effect/Schema").String;
                    readonly id: import("effect/Schema").NonEmptyString;
                    readonly instance: import("effect/Schema").optionalKey<import("effect/Schema").String>;
                }>;
                readonly relationType: import("effect/Schema").String;
            }>>>;
            readonly entity: import("effect/Schema").optionalKey<import("effect/Schema").Struct<{
                readonly name: import("effect/Schema").String;
                readonly entityType: import("effect/Schema").String;
                readonly instance: import("effect/Schema").String;
            }>>;
        }>>;
        readonly flex: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly type: import("effect/Schema").String;
            readonly schemaVersion: import("effect/Schema").optionalKey<import("effect/Schema").Int>;
            readonly card: import("effect/Schema").$Record<import("effect/Schema").String, import("effect/Schema").Any>;
            readonly updatedAt: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>>;
        readonly title: import("effect/Schema").String;
        readonly roam: import("effect/Schema").Literals<readonly ["untriaged", "resolved", "owned", "accepted", "mitigated"]>;
        readonly owner: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        readonly decision: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        readonly mitigation: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        readonly relations: import("effect/Schema").Struct<{
            readonly pi: import("effect/Schema").NonEmptyString;
            readonly team: import("effect/Schema").optionalKey<import("effect/Schema").NonEmptyString>;
            readonly decisions: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").NonEmptyString>>;
            readonly mitigationWorkItems: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").NonEmptyString>>;
        }>;
    }>;
    description: string;
    fieldsProfile: "common";
    relations: readonly RelationDescriptor[];
}> | Readonly<{
    name: "safe_team";
    directory: string;
    schema: import("effect/Schema").Struct<{
        readonly id: import("effect/Schema").NonEmptyString;
        readonly name: import("effect/Schema").String;
        readonly description: import("effect/Schema").String;
        readonly createdAt: import("effect/Schema").Date;
        readonly updatedAt: import("effect/Schema").Date;
        readonly retiredAt: import("effect/Schema").NullOr<import("effect/Schema").Date>;
        readonly archivedAt: import("effect/Schema").optionalKey<import("effect/Schema").NullOr<import("effect/Schema").compose<import("effect/Schema").DateFromString, import("effect/Schema").String>>>;
        readonly deletedAt: import("effect/Schema").optionalKey<import("effect/Schema").NullOr<import("effect/Schema").compose<import("effect/Schema").DateFromString, import("effect/Schema").String>>>;
        readonly tags: import("effect/Schema").$Record<import("effect/Schema").String, import("effect/Schema").String>;
        readonly metadata: import("effect/Schema").$Record<import("effect/Schema").String, import("effect/Schema").Any>;
        readonly fileBindings: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly root: import("effect/Schema").Literal<"project">;
            readonly path: import("effect/Schema").String;
            readonly role: import("effect/Schema").Literals<readonly ["implementation", "test", "documentation"]>;
            readonly symbol: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>>;
        readonly evidences: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly id: import("effect/Schema").String;
            readonly kind: import("effect/Schema").Literals<readonly ["source", "test-result", "owner-decision", "documentation"]>;
            readonly source: import("effect/Schema").Struct<{
                readonly root: import("effect/Schema").Literal<"project">;
                readonly path: import("effect/Schema").String;
                readonly locator: import("effect/Schema").optionalKey<import("effect/Schema").String>;
            }>;
            readonly description: import("effect/Schema").String;
            readonly recordedAt: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>>;
        readonly reviews: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly id: import("effect/Schema").String;
            readonly reviewedAt: import("effect/Schema").String;
            readonly scope: import("effect/Schema").$Array<import("effect/Schema").String>;
            readonly limitations: import("effect/Schema").$Array<import("effect/Schema").String>;
            readonly workingTree: import("effect/Schema").Literals<readonly ["clean", "dirty", "unknown"]>;
            readonly commit: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>>;
        readonly knowledgeGraph: import("effect/Schema").optionalKey<import("effect/Schema").Struct<{
            readonly observations: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").String>>;
            readonly relations: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
                readonly target: import("effect/Schema").Struct<{
                    readonly type: import("effect/Schema").String;
                    readonly id: import("effect/Schema").NonEmptyString;
                    readonly instance: import("effect/Schema").optionalKey<import("effect/Schema").String>;
                }>;
                readonly relationType: import("effect/Schema").String;
            }>>>;
            readonly entity: import("effect/Schema").optionalKey<import("effect/Schema").Struct<{
                readonly name: import("effect/Schema").String;
                readonly entityType: import("effect/Schema").String;
                readonly instance: import("effect/Schema").String;
            }>>;
        }>>;
        readonly flex: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly type: import("effect/Schema").String;
            readonly schemaVersion: import("effect/Schema").optionalKey<import("effect/Schema").Int>;
            readonly card: import("effect/Schema").$Record<import("effect/Schema").String, import("effect/Schema").Any>;
            readonly updatedAt: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>>;
        readonly title: import("effect/Schema").String;
        readonly relations: import("effect/Schema").Struct<{
            readonly art: import("effect/Schema").NonEmptyString;
            readonly queues: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").NonEmptyString>>;
        }>;
    }>;
    description: string;
    fieldsProfile: "common";
    relations: readonly RelationDescriptor[];
}> | Readonly<{
    name: "safe_value_stream";
    directory: string;
    schema: import("effect/Schema").Struct<{
        readonly id: import("effect/Schema").NonEmptyString;
        readonly name: import("effect/Schema").String;
        readonly description: import("effect/Schema").String;
        readonly createdAt: import("effect/Schema").Date;
        readonly updatedAt: import("effect/Schema").Date;
        readonly retiredAt: import("effect/Schema").NullOr<import("effect/Schema").Date>;
        readonly archivedAt: import("effect/Schema").optionalKey<import("effect/Schema").NullOr<import("effect/Schema").compose<import("effect/Schema").DateFromString, import("effect/Schema").String>>>;
        readonly deletedAt: import("effect/Schema").optionalKey<import("effect/Schema").NullOr<import("effect/Schema").compose<import("effect/Schema").DateFromString, import("effect/Schema").String>>>;
        readonly tags: import("effect/Schema").$Record<import("effect/Schema").String, import("effect/Schema").String>;
        readonly metadata: import("effect/Schema").$Record<import("effect/Schema").String, import("effect/Schema").Any>;
        readonly fileBindings: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly root: import("effect/Schema").Literal<"project">;
            readonly path: import("effect/Schema").String;
            readonly role: import("effect/Schema").Literals<readonly ["implementation", "test", "documentation"]>;
            readonly symbol: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>>;
        readonly evidences: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly id: import("effect/Schema").String;
            readonly kind: import("effect/Schema").Literals<readonly ["source", "test-result", "owner-decision", "documentation"]>;
            readonly source: import("effect/Schema").Struct<{
                readonly root: import("effect/Schema").Literal<"project">;
                readonly path: import("effect/Schema").String;
                readonly locator: import("effect/Schema").optionalKey<import("effect/Schema").String>;
            }>;
            readonly description: import("effect/Schema").String;
            readonly recordedAt: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>>;
        readonly reviews: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly id: import("effect/Schema").String;
            readonly reviewedAt: import("effect/Schema").String;
            readonly scope: import("effect/Schema").$Array<import("effect/Schema").String>;
            readonly limitations: import("effect/Schema").$Array<import("effect/Schema").String>;
            readonly workingTree: import("effect/Schema").Literals<readonly ["clean", "dirty", "unknown"]>;
            readonly commit: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>>;
        readonly knowledgeGraph: import("effect/Schema").optionalKey<import("effect/Schema").Struct<{
            readonly observations: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").String>>;
            readonly relations: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
                readonly target: import("effect/Schema").Struct<{
                    readonly type: import("effect/Schema").String;
                    readonly id: import("effect/Schema").NonEmptyString;
                    readonly instance: import("effect/Schema").optionalKey<import("effect/Schema").String>;
                }>;
                readonly relationType: import("effect/Schema").String;
            }>>>;
            readonly entity: import("effect/Schema").optionalKey<import("effect/Schema").Struct<{
                readonly name: import("effect/Schema").String;
                readonly entityType: import("effect/Schema").String;
                readonly instance: import("effect/Schema").String;
            }>>;
        }>>;
        readonly flex: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly type: import("effect/Schema").String;
            readonly schemaVersion: import("effect/Schema").optionalKey<import("effect/Schema").Int>;
            readonly card: import("effect/Schema").$Record<import("effect/Schema").String, import("effect/Schema").Any>;
            readonly updatedAt: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>>;
        readonly title: import("effect/Schema").String;
        readonly kind: import("effect/Schema").Literals<readonly ["development", "operational"]>;
        readonly relations: import("effect/Schema").Struct<{
            readonly portfolio: import("effect/Schema").NonEmptyString;
        }>;
    }>;
    description: string;
    fieldsProfile: "common";
    relations: readonly RelationDescriptor[];
}>)[];
export type SafeType = (typeof safeDefinitions)[number]["name"];
export declare const safeSourceDefinitions: readonly (Readonly<{
    name: "safe_art";
    directory: string;
    schema: import("effect/Schema").Struct<{
        readonly id: import("effect/Schema").NonEmptyString;
        readonly name: import("effect/Schema").String;
        readonly description: import("effect/Schema").String;
        readonly createdAt: import("effect/Schema").Date;
        readonly updatedAt: import("effect/Schema").Date;
        readonly retiredAt: import("effect/Schema").NullOr<import("effect/Schema").Date>;
        readonly archivedAt: import("effect/Schema").optionalKey<import("effect/Schema").NullOr<import("effect/Schema").compose<import("effect/Schema").DateFromString, import("effect/Schema").String>>>;
        readonly deletedAt: import("effect/Schema").optionalKey<import("effect/Schema").NullOr<import("effect/Schema").compose<import("effect/Schema").DateFromString, import("effect/Schema").String>>>;
        readonly tags: import("effect/Schema").$Record<import("effect/Schema").String, import("effect/Schema").String>;
        readonly metadata: import("effect/Schema").$Record<import("effect/Schema").String, import("effect/Schema").Any>;
        readonly fileBindings: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly root: import("effect/Schema").Literal<"project">;
            readonly path: import("effect/Schema").String;
            readonly role: import("effect/Schema").Literals<readonly ["implementation", "test", "documentation"]>;
            readonly symbol: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>>;
        readonly evidences: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly id: import("effect/Schema").String;
            readonly kind: import("effect/Schema").Literals<readonly ["source", "test-result", "owner-decision", "documentation"]>;
            readonly source: import("effect/Schema").Struct<{
                readonly root: import("effect/Schema").Literal<"project">;
                readonly path: import("effect/Schema").String;
                readonly locator: import("effect/Schema").optionalKey<import("effect/Schema").String>;
            }>;
            readonly description: import("effect/Schema").String;
            readonly recordedAt: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>>;
        readonly reviews: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly id: import("effect/Schema").String;
            readonly reviewedAt: import("effect/Schema").String;
            readonly scope: import("effect/Schema").$Array<import("effect/Schema").String>;
            readonly limitations: import("effect/Schema").$Array<import("effect/Schema").String>;
            readonly workingTree: import("effect/Schema").Literals<readonly ["clean", "dirty", "unknown"]>;
            readonly commit: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>>;
        readonly knowledgeGraph: import("effect/Schema").optionalKey<import("effect/Schema").Struct<{
            readonly observations: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").String>>;
            readonly relations: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
                readonly target: import("effect/Schema").Struct<{
                    readonly type: import("effect/Schema").String;
                    readonly id: import("effect/Schema").NonEmptyString;
                    readonly instance: import("effect/Schema").optionalKey<import("effect/Schema").String>;
                }>;
                readonly relationType: import("effect/Schema").String;
            }>>>;
            readonly entity: import("effect/Schema").optionalKey<import("effect/Schema").Struct<{
                readonly name: import("effect/Schema").String;
                readonly entityType: import("effect/Schema").String;
                readonly instance: import("effect/Schema").String;
            }>>;
        }>>;
        readonly flex: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly type: import("effect/Schema").String;
            readonly schemaVersion: import("effect/Schema").optionalKey<import("effect/Schema").Int>;
            readonly card: import("effect/Schema").$Record<import("effect/Schema").String, import("effect/Schema").Any>;
            readonly updatedAt: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>>;
        readonly title: import("effect/Schema").String;
        readonly relations: import("effect/Schema").Struct<{
            readonly valueStream: import("effect/Schema").NonEmptyString;
            readonly project: import("effect/Schema").NonEmptyString;
        }>;
    }>;
    description: string;
    fieldsProfile: "common";
    relations: readonly RelationDescriptor[];
}> | Readonly<{
    name: "safe_assignment";
    directory: string;
    schema: import("effect/Schema").Struct<{
        readonly id: import("effect/Schema").NonEmptyString;
        readonly name: import("effect/Schema").String;
        readonly description: import("effect/Schema").String;
        readonly createdAt: import("effect/Schema").Date;
        readonly updatedAt: import("effect/Schema").Date;
        readonly retiredAt: import("effect/Schema").NullOr<import("effect/Schema").Date>;
        readonly archivedAt: import("effect/Schema").optionalKey<import("effect/Schema").NullOr<import("effect/Schema").compose<import("effect/Schema").DateFromString, import("effect/Schema").String>>>;
        readonly deletedAt: import("effect/Schema").optionalKey<import("effect/Schema").NullOr<import("effect/Schema").compose<import("effect/Schema").DateFromString, import("effect/Schema").String>>>;
        readonly tags: import("effect/Schema").$Record<import("effect/Schema").String, import("effect/Schema").String>;
        readonly metadata: import("effect/Schema").$Record<import("effect/Schema").String, import("effect/Schema").Any>;
        readonly fileBindings: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly root: import("effect/Schema").Literal<"project">;
            readonly path: import("effect/Schema").String;
            readonly role: import("effect/Schema").Literals<readonly ["implementation", "test", "documentation"]>;
            readonly symbol: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>>;
        readonly evidences: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly id: import("effect/Schema").String;
            readonly kind: import("effect/Schema").Literals<readonly ["source", "test-result", "owner-decision", "documentation"]>;
            readonly source: import("effect/Schema").Struct<{
                readonly root: import("effect/Schema").Literal<"project">;
                readonly path: import("effect/Schema").String;
                readonly locator: import("effect/Schema").optionalKey<import("effect/Schema").String>;
            }>;
            readonly description: import("effect/Schema").String;
            readonly recordedAt: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>>;
        readonly reviews: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly id: import("effect/Schema").String;
            readonly reviewedAt: import("effect/Schema").String;
            readonly scope: import("effect/Schema").$Array<import("effect/Schema").String>;
            readonly limitations: import("effect/Schema").$Array<import("effect/Schema").String>;
            readonly workingTree: import("effect/Schema").Literals<readonly ["clean", "dirty", "unknown"]>;
            readonly commit: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>>;
        readonly knowledgeGraph: import("effect/Schema").optionalKey<import("effect/Schema").Struct<{
            readonly observations: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").String>>;
            readonly relations: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
                readonly target: import("effect/Schema").Struct<{
                    readonly type: import("effect/Schema").String;
                    readonly id: import("effect/Schema").NonEmptyString;
                    readonly instance: import("effect/Schema").optionalKey<import("effect/Schema").String>;
                }>;
                readonly relationType: import("effect/Schema").String;
            }>>>;
            readonly entity: import("effect/Schema").optionalKey<import("effect/Schema").Struct<{
                readonly name: import("effect/Schema").String;
                readonly entityType: import("effect/Schema").String;
                readonly instance: import("effect/Schema").String;
            }>>;
        }>>;
        readonly flex: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly type: import("effect/Schema").String;
            readonly schemaVersion: import("effect/Schema").optionalKey<import("effect/Schema").Int>;
            readonly card: import("effect/Schema").$Record<import("effect/Schema").String, import("effect/Schema").Any>;
            readonly updatedAt: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>>;
        readonly title: import("effect/Schema").String;
        readonly estimate: import("effect/Schema").optionalKey<import("effect/Schema").Struct<{
            readonly value: import("effect/Schema").Finite;
            readonly unit: import("effect/Schema").String;
        }>>;
        readonly wsjf: import("effect/Schema").optionalKey<import("effect/Schema").Struct<{
            readonly cohort: import("effect/Schema").String;
            readonly businessValue: import("effect/Schema").optionalKey<import("effect/Schema").Finite>;
            readonly timeCriticality: import("effect/Schema").optionalKey<import("effect/Schema").Finite>;
            readonly riskReductionOpportunityEnablement: import("effect/Schema").optionalKey<import("effect/Schema").Finite>;
            readonly jobSize: import("effect/Schema").optionalKey<import("effect/Schema").Finite>;
        }>>;
        readonly relations: import("effect/Schema").Struct<{
            readonly pi: import("effect/Schema").NonEmptyString;
            readonly team: import("effect/Schema").optionalKey<import("effect/Schema").NonEmptyString>;
            readonly iteration: import("effect/Schema").optionalKey<import("effect/Schema").NonEmptyString>;
            readonly feature: import("effect/Schema").optionalKey<import("effect/Schema").NonEmptyString>;
            readonly workItem: import("effect/Schema").optionalKey<import("effect/Schema").NonEmptyString>;
            readonly objectives: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").NonEmptyString>>;
        }>;
    }>;
    description: string;
    fieldsProfile: "common";
    relations: readonly RelationDescriptor[];
}> | Readonly<{
    name: "safe_capability";
    directory: string;
    schema: import("effect/Schema").Struct<{
        readonly id: import("effect/Schema").NonEmptyString;
        readonly name: import("effect/Schema").String;
        readonly description: import("effect/Schema").String;
        readonly createdAt: import("effect/Schema").Date;
        readonly updatedAt: import("effect/Schema").Date;
        readonly retiredAt: import("effect/Schema").NullOr<import("effect/Schema").Date>;
        readonly archivedAt: import("effect/Schema").optionalKey<import("effect/Schema").NullOr<import("effect/Schema").compose<import("effect/Schema").DateFromString, import("effect/Schema").String>>>;
        readonly deletedAt: import("effect/Schema").optionalKey<import("effect/Schema").NullOr<import("effect/Schema").compose<import("effect/Schema").DateFromString, import("effect/Schema").String>>>;
        readonly tags: import("effect/Schema").$Record<import("effect/Schema").String, import("effect/Schema").String>;
        readonly metadata: import("effect/Schema").$Record<import("effect/Schema").String, import("effect/Schema").Any>;
        readonly fileBindings: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly root: import("effect/Schema").Literal<"project">;
            readonly path: import("effect/Schema").String;
            readonly role: import("effect/Schema").Literals<readonly ["implementation", "test", "documentation"]>;
            readonly symbol: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>>;
        readonly evidences: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly id: import("effect/Schema").String;
            readonly kind: import("effect/Schema").Literals<readonly ["source", "test-result", "owner-decision", "documentation"]>;
            readonly source: import("effect/Schema").Struct<{
                readonly root: import("effect/Schema").Literal<"project">;
                readonly path: import("effect/Schema").String;
                readonly locator: import("effect/Schema").optionalKey<import("effect/Schema").String>;
            }>;
            readonly description: import("effect/Schema").String;
            readonly recordedAt: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>>;
        readonly reviews: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly id: import("effect/Schema").String;
            readonly reviewedAt: import("effect/Schema").String;
            readonly scope: import("effect/Schema").$Array<import("effect/Schema").String>;
            readonly limitations: import("effect/Schema").$Array<import("effect/Schema").String>;
            readonly workingTree: import("effect/Schema").Literals<readonly ["clean", "dirty", "unknown"]>;
            readonly commit: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>>;
        readonly knowledgeGraph: import("effect/Schema").optionalKey<import("effect/Schema").Struct<{
            readonly observations: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").String>>;
            readonly relations: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
                readonly target: import("effect/Schema").Struct<{
                    readonly type: import("effect/Schema").String;
                    readonly id: import("effect/Schema").NonEmptyString;
                    readonly instance: import("effect/Schema").optionalKey<import("effect/Schema").String>;
                }>;
                readonly relationType: import("effect/Schema").String;
            }>>>;
            readonly entity: import("effect/Schema").optionalKey<import("effect/Schema").Struct<{
                readonly name: import("effect/Schema").String;
                readonly entityType: import("effect/Schema").String;
                readonly instance: import("effect/Schema").String;
            }>>;
        }>>;
        readonly flex: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly type: import("effect/Schema").String;
            readonly schemaVersion: import("effect/Schema").optionalKey<import("effect/Schema").Int>;
            readonly card: import("effect/Schema").$Record<import("effect/Schema").String, import("effect/Schema").Any>;
            readonly updatedAt: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>>;
        readonly title: import("effect/Schema").String;
        readonly relations: import("effect/Schema").Struct<{
            readonly valueStream: import("effect/Schema").NonEmptyString;
            readonly features: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").NonEmptyString>>;
            readonly goals: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").NonEmptyString>>;
        }>;
    }>;
    description: string;
    fieldsProfile: "common";
    relations: readonly RelationDescriptor[];
}> | Readonly<{
    name: "safe_iteration";
    directory: string;
    schema: import("effect/Schema").Struct<{
        readonly id: import("effect/Schema").NonEmptyString;
        readonly name: import("effect/Schema").String;
        readonly description: import("effect/Schema").String;
        readonly createdAt: import("effect/Schema").Date;
        readonly updatedAt: import("effect/Schema").Date;
        readonly retiredAt: import("effect/Schema").NullOr<import("effect/Schema").Date>;
        readonly archivedAt: import("effect/Schema").optionalKey<import("effect/Schema").NullOr<import("effect/Schema").compose<import("effect/Schema").DateFromString, import("effect/Schema").String>>>;
        readonly deletedAt: import("effect/Schema").optionalKey<import("effect/Schema").NullOr<import("effect/Schema").compose<import("effect/Schema").DateFromString, import("effect/Schema").String>>>;
        readonly tags: import("effect/Schema").$Record<import("effect/Schema").String, import("effect/Schema").String>;
        readonly metadata: import("effect/Schema").$Record<import("effect/Schema").String, import("effect/Schema").Any>;
        readonly fileBindings: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly root: import("effect/Schema").Literal<"project">;
            readonly path: import("effect/Schema").String;
            readonly role: import("effect/Schema").Literals<readonly ["implementation", "test", "documentation"]>;
            readonly symbol: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>>;
        readonly evidences: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly id: import("effect/Schema").String;
            readonly kind: import("effect/Schema").Literals<readonly ["source", "test-result", "owner-decision", "documentation"]>;
            readonly source: import("effect/Schema").Struct<{
                readonly root: import("effect/Schema").Literal<"project">;
                readonly path: import("effect/Schema").String;
                readonly locator: import("effect/Schema").optionalKey<import("effect/Schema").String>;
            }>;
            readonly description: import("effect/Schema").String;
            readonly recordedAt: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>>;
        readonly reviews: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly id: import("effect/Schema").String;
            readonly reviewedAt: import("effect/Schema").String;
            readonly scope: import("effect/Schema").$Array<import("effect/Schema").String>;
            readonly limitations: import("effect/Schema").$Array<import("effect/Schema").String>;
            readonly workingTree: import("effect/Schema").Literals<readonly ["clean", "dirty", "unknown"]>;
            readonly commit: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>>;
        readonly knowledgeGraph: import("effect/Schema").optionalKey<import("effect/Schema").Struct<{
            readonly observations: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").String>>;
            readonly relations: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
                readonly target: import("effect/Schema").Struct<{
                    readonly type: import("effect/Schema").String;
                    readonly id: import("effect/Schema").NonEmptyString;
                    readonly instance: import("effect/Schema").optionalKey<import("effect/Schema").String>;
                }>;
                readonly relationType: import("effect/Schema").String;
            }>>>;
            readonly entity: import("effect/Schema").optionalKey<import("effect/Schema").Struct<{
                readonly name: import("effect/Schema").String;
                readonly entityType: import("effect/Schema").String;
                readonly instance: import("effect/Schema").String;
            }>>;
        }>>;
        readonly flex: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly type: import("effect/Schema").String;
            readonly schemaVersion: import("effect/Schema").optionalKey<import("effect/Schema").Int>;
            readonly card: import("effect/Schema").$Record<import("effect/Schema").String, import("effect/Schema").Any>;
            readonly updatedAt: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>>;
        readonly title: import("effect/Schema").String;
        readonly startsOn: import("effect/Schema").String;
        readonly endsOn: import("effect/Schema").String;
        readonly relations: import("effect/Schema").Struct<{
            readonly pi: import("effect/Schema").NonEmptyString;
        }>;
    }>;
    description: string;
    fieldsProfile: "common";
    relations: readonly RelationDescriptor[];
}> | Readonly<{
    name: "safe_objective";
    directory: string;
    schema: import("effect/Schema").Struct<{
        readonly id: import("effect/Schema").NonEmptyString;
        readonly name: import("effect/Schema").String;
        readonly description: import("effect/Schema").String;
        readonly createdAt: import("effect/Schema").Date;
        readonly updatedAt: import("effect/Schema").Date;
        readonly retiredAt: import("effect/Schema").NullOr<import("effect/Schema").Date>;
        readonly archivedAt: import("effect/Schema").optionalKey<import("effect/Schema").NullOr<import("effect/Schema").compose<import("effect/Schema").DateFromString, import("effect/Schema").String>>>;
        readonly deletedAt: import("effect/Schema").optionalKey<import("effect/Schema").NullOr<import("effect/Schema").compose<import("effect/Schema").DateFromString, import("effect/Schema").String>>>;
        readonly tags: import("effect/Schema").$Record<import("effect/Schema").String, import("effect/Schema").String>;
        readonly metadata: import("effect/Schema").$Record<import("effect/Schema").String, import("effect/Schema").Any>;
        readonly fileBindings: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly root: import("effect/Schema").Literal<"project">;
            readonly path: import("effect/Schema").String;
            readonly role: import("effect/Schema").Literals<readonly ["implementation", "test", "documentation"]>;
            readonly symbol: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>>;
        readonly evidences: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly id: import("effect/Schema").String;
            readonly kind: import("effect/Schema").Literals<readonly ["source", "test-result", "owner-decision", "documentation"]>;
            readonly source: import("effect/Schema").Struct<{
                readonly root: import("effect/Schema").Literal<"project">;
                readonly path: import("effect/Schema").String;
                readonly locator: import("effect/Schema").optionalKey<import("effect/Schema").String>;
            }>;
            readonly description: import("effect/Schema").String;
            readonly recordedAt: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>>;
        readonly reviews: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly id: import("effect/Schema").String;
            readonly reviewedAt: import("effect/Schema").String;
            readonly scope: import("effect/Schema").$Array<import("effect/Schema").String>;
            readonly limitations: import("effect/Schema").$Array<import("effect/Schema").String>;
            readonly workingTree: import("effect/Schema").Literals<readonly ["clean", "dirty", "unknown"]>;
            readonly commit: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>>;
        readonly knowledgeGraph: import("effect/Schema").optionalKey<import("effect/Schema").Struct<{
            readonly observations: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").String>>;
            readonly relations: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
                readonly target: import("effect/Schema").Struct<{
                    readonly type: import("effect/Schema").String;
                    readonly id: import("effect/Schema").NonEmptyString;
                    readonly instance: import("effect/Schema").optionalKey<import("effect/Schema").String>;
                }>;
                readonly relationType: import("effect/Schema").String;
            }>>>;
            readonly entity: import("effect/Schema").optionalKey<import("effect/Schema").Struct<{
                readonly name: import("effect/Schema").String;
                readonly entityType: import("effect/Schema").String;
                readonly instance: import("effect/Schema").String;
            }>>;
        }>>;
        readonly flex: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly type: import("effect/Schema").String;
            readonly schemaVersion: import("effect/Schema").optionalKey<import("effect/Schema").Int>;
            readonly card: import("effect/Schema").$Record<import("effect/Schema").String, import("effect/Schema").Any>;
            readonly updatedAt: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>>;
        readonly title: import("effect/Schema").String;
        readonly kind: import("effect/Schema").Literals<readonly ["pi-objective", "outcome", "key-result"]>;
        readonly commitment: import("effect/Schema").optionalKey<import("effect/Schema").Literals<readonly ["committed", "uncommitted"]>>;
        readonly plannedBusinessValue: import("effect/Schema").optionalKey<import("effect/Schema").Int>;
        readonly actualBusinessValue: import("effect/Schema").optionalKey<import("effect/Schema").Int>;
        readonly metric: import("effect/Schema").optionalKey<import("effect/Schema").Struct<{
            readonly unit: import("effect/Schema").String;
            readonly target: import("effect/Schema").Finite;
            readonly baseline: import("effect/Schema").optionalKey<import("effect/Schema").Finite>;
            readonly actual: import("effect/Schema").optionalKey<import("effect/Schema").Finite>;
            readonly direction: import("effect/Schema").optionalKey<import("effect/Schema").Literals<readonly ["at-least", "at-most", "equal"]>>;
        }>>;
        readonly assessment: import("effect/Schema").optionalKey<import("effect/Schema").Struct<{
            readonly by: import("effect/Schema").String;
            readonly note: import("effect/Schema").String;
            readonly observedAt: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>;
        readonly relations: import("effect/Schema").Struct<{
            readonly pi: import("effect/Schema").optionalKey<import("effect/Schema").NonEmptyString>;
            readonly portfolio: import("effect/Schema").optionalKey<import("effect/Schema").NonEmptyString>;
            readonly art: import("effect/Schema").optionalKey<import("effect/Schema").NonEmptyString>;
            readonly team: import("effect/Schema").optionalKey<import("effect/Schema").NonEmptyString>;
            readonly parent: import("effect/Schema").optionalKey<import("effect/Schema").NonEmptyString>;
            readonly goals: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").NonEmptyString>>;
            readonly features: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").NonEmptyString>>;
            readonly workItems: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").NonEmptyString>>;
            readonly decisions: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").NonEmptyString>>;
            readonly unitTests: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").NonEmptyString>>;
            readonly scenarioTests: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").NonEmptyString>>;
            readonly acceptanceTests: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").NonEmptyString>>;
        }>;
    }>;
    description: string;
    fieldsProfile: "common";
    relations: readonly RelationDescriptor[];
}> | Readonly<{
    name: "safe_observation";
    directory: string;
    schema: import("effect/Schema").Struct<{
        readonly id: import("effect/Schema").NonEmptyString;
        readonly name: import("effect/Schema").String;
        readonly description: import("effect/Schema").String;
        readonly createdAt: import("effect/Schema").Date;
        readonly updatedAt: import("effect/Schema").Date;
        readonly archivedAt: import("effect/Schema").optionalKey<import("effect/Schema").NullOr<import("effect/Schema").compose<import("effect/Schema").DateFromString, import("effect/Schema").String>>>;
        readonly deletedAt: import("effect/Schema").optionalKey<import("effect/Schema").NullOr<import("effect/Schema").compose<import("effect/Schema").DateFromString, import("effect/Schema").String>>>;
        readonly tags: import("effect/Schema").$Record<import("effect/Schema").String, import("effect/Schema").String>;
        readonly metadata: import("effect/Schema").$Record<import("effect/Schema").String, import("effect/Schema").Any>;
        readonly fileBindings: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly root: import("effect/Schema").Literal<"project">;
            readonly path: import("effect/Schema").String;
            readonly role: import("effect/Schema").Literals<readonly ["implementation", "test", "documentation"]>;
            readonly symbol: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>>;
        readonly reviews: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly id: import("effect/Schema").String;
            readonly reviewedAt: import("effect/Schema").String;
            readonly scope: import("effect/Schema").$Array<import("effect/Schema").String>;
            readonly limitations: import("effect/Schema").$Array<import("effect/Schema").String>;
            readonly workingTree: import("effect/Schema").Literals<readonly ["clean", "dirty", "unknown"]>;
            readonly commit: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>>;
        readonly knowledgeGraph: import("effect/Schema").optionalKey<import("effect/Schema").Struct<{
            readonly observations: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").String>>;
            readonly relations: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
                readonly target: import("effect/Schema").Struct<{
                    readonly type: import("effect/Schema").String;
                    readonly id: import("effect/Schema").NonEmptyString;
                    readonly instance: import("effect/Schema").optionalKey<import("effect/Schema").String>;
                }>;
                readonly relationType: import("effect/Schema").String;
            }>>>;
            readonly entity: import("effect/Schema").optionalKey<import("effect/Schema").Struct<{
                readonly name: import("effect/Schema").String;
                readonly entityType: import("effect/Schema").String;
                readonly instance: import("effect/Schema").String;
            }>>;
        }>>;
        readonly flex: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly type: import("effect/Schema").String;
            readonly schemaVersion: import("effect/Schema").optionalKey<import("effect/Schema").Int>;
            readonly card: import("effect/Schema").$Record<import("effect/Schema").String, import("effect/Schema").Any>;
            readonly updatedAt: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>>;
        readonly title: import("effect/Schema").String;
        readonly measuredValue: import("effect/Schema").Finite;
        readonly observedAt: import("effect/Schema").String;
        readonly author: import("effect/Schema").String;
        readonly note: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        readonly evidences: import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly kind: import("effect/Schema").Literals<readonly ["source", "test-result", "owner-decision", "documentation"]>;
            readonly recordedAt: import("effect/Schema").optionalKey<import("effect/Schema").String>;
            readonly id: import("effect/Schema").String;
            readonly source: import("effect/Schema").Struct<{
                readonly root: import("effect/Schema").Literal<"project">;
                readonly path: import("effect/Schema").String;
                readonly locator: import("effect/Schema").optionalKey<import("effect/Schema").String>;
            }>;
            readonly description: import("effect/Schema").String;
        }>>;
        readonly retiredAt: import("effect/Schema").Null;
        readonly objectiveChecksum: import("effect/Schema").String;
        readonly target: import("effect/Schema").Struct<{
            readonly unit: import("effect/Schema").String;
            readonly value: import("effect/Schema").Finite;
            readonly direction: import("effect/Schema").optionalKey<import("effect/Schema").Literals<readonly ["at-least", "at-most", "equal"]>>;
        }>;
        readonly relations: import("effect/Schema").Struct<{
            readonly objective: import("effect/Schema").NonEmptyString;
            readonly followUpWorkItems: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").NonEmptyString>>;
        }>;
    }>;
    description: string;
    fieldsProfile: "common";
    relations: readonly RelationDescriptor[];
}> | Readonly<{
    name: "safe_pi";
    directory: string;
    schema: import("effect/Schema").Struct<{
        readonly id: import("effect/Schema").NonEmptyString;
        readonly name: import("effect/Schema").String;
        readonly description: import("effect/Schema").String;
        readonly createdAt: import("effect/Schema").Date;
        readonly updatedAt: import("effect/Schema").Date;
        readonly retiredAt: import("effect/Schema").NullOr<import("effect/Schema").Date>;
        readonly archivedAt: import("effect/Schema").optionalKey<import("effect/Schema").NullOr<import("effect/Schema").compose<import("effect/Schema").DateFromString, import("effect/Schema").String>>>;
        readonly deletedAt: import("effect/Schema").optionalKey<import("effect/Schema").NullOr<import("effect/Schema").compose<import("effect/Schema").DateFromString, import("effect/Schema").String>>>;
        readonly tags: import("effect/Schema").$Record<import("effect/Schema").String, import("effect/Schema").String>;
        readonly metadata: import("effect/Schema").$Record<import("effect/Schema").String, import("effect/Schema").Any>;
        readonly fileBindings: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly root: import("effect/Schema").Literal<"project">;
            readonly path: import("effect/Schema").String;
            readonly role: import("effect/Schema").Literals<readonly ["implementation", "test", "documentation"]>;
            readonly symbol: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>>;
        readonly evidences: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly id: import("effect/Schema").String;
            readonly kind: import("effect/Schema").Literals<readonly ["source", "test-result", "owner-decision", "documentation"]>;
            readonly source: import("effect/Schema").Struct<{
                readonly root: import("effect/Schema").Literal<"project">;
                readonly path: import("effect/Schema").String;
                readonly locator: import("effect/Schema").optionalKey<import("effect/Schema").String>;
            }>;
            readonly description: import("effect/Schema").String;
            readonly recordedAt: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>>;
        readonly reviews: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly id: import("effect/Schema").String;
            readonly reviewedAt: import("effect/Schema").String;
            readonly scope: import("effect/Schema").$Array<import("effect/Schema").String>;
            readonly limitations: import("effect/Schema").$Array<import("effect/Schema").String>;
            readonly workingTree: import("effect/Schema").Literals<readonly ["clean", "dirty", "unknown"]>;
            readonly commit: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>>;
        readonly knowledgeGraph: import("effect/Schema").optionalKey<import("effect/Schema").Struct<{
            readonly observations: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").String>>;
            readonly relations: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
                readonly target: import("effect/Schema").Struct<{
                    readonly type: import("effect/Schema").String;
                    readonly id: import("effect/Schema").NonEmptyString;
                    readonly instance: import("effect/Schema").optionalKey<import("effect/Schema").String>;
                }>;
                readonly relationType: import("effect/Schema").String;
            }>>>;
            readonly entity: import("effect/Schema").optionalKey<import("effect/Schema").Struct<{
                readonly name: import("effect/Schema").String;
                readonly entityType: import("effect/Schema").String;
                readonly instance: import("effect/Schema").String;
            }>>;
        }>>;
        readonly flex: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly type: import("effect/Schema").String;
            readonly schemaVersion: import("effect/Schema").optionalKey<import("effect/Schema").Int>;
            readonly card: import("effect/Schema").$Record<import("effect/Schema").String, import("effect/Schema").Any>;
            readonly updatedAt: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>>;
        readonly title: import("effect/Schema").String;
        readonly startsOn: import("effect/Schema").String;
        readonly endsOn: import("effect/Schema").String;
        readonly mode: import("effect/Schema").Literals<readonly ["core", "ai-native", "hybrid"]>;
        readonly relations: import("effect/Schema").Struct<{
            readonly art: import("effect/Schema").NonEmptyString;
        }>;
    }>;
    description: string;
    fieldsProfile: "common";
    relations: readonly RelationDescriptor[];
}> | Readonly<{
    name: "safe_portfolio";
    directory: string;
    schema: import("effect/Schema").Struct<{
        readonly id: import("effect/Schema").NonEmptyString;
        readonly name: import("effect/Schema").String;
        readonly description: import("effect/Schema").String;
        readonly createdAt: import("effect/Schema").Date;
        readonly updatedAt: import("effect/Schema").Date;
        readonly retiredAt: import("effect/Schema").NullOr<import("effect/Schema").Date>;
        readonly archivedAt: import("effect/Schema").optionalKey<import("effect/Schema").NullOr<import("effect/Schema").compose<import("effect/Schema").DateFromString, import("effect/Schema").String>>>;
        readonly deletedAt: import("effect/Schema").optionalKey<import("effect/Schema").NullOr<import("effect/Schema").compose<import("effect/Schema").DateFromString, import("effect/Schema").String>>>;
        readonly tags: import("effect/Schema").$Record<import("effect/Schema").String, import("effect/Schema").String>;
        readonly metadata: import("effect/Schema").$Record<import("effect/Schema").String, import("effect/Schema").Any>;
        readonly fileBindings: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly root: import("effect/Schema").Literal<"project">;
            readonly path: import("effect/Schema").String;
            readonly role: import("effect/Schema").Literals<readonly ["implementation", "test", "documentation"]>;
            readonly symbol: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>>;
        readonly evidences: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly id: import("effect/Schema").String;
            readonly kind: import("effect/Schema").Literals<readonly ["source", "test-result", "owner-decision", "documentation"]>;
            readonly source: import("effect/Schema").Struct<{
                readonly root: import("effect/Schema").Literal<"project">;
                readonly path: import("effect/Schema").String;
                readonly locator: import("effect/Schema").optionalKey<import("effect/Schema").String>;
            }>;
            readonly description: import("effect/Schema").String;
            readonly recordedAt: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>>;
        readonly reviews: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly id: import("effect/Schema").String;
            readonly reviewedAt: import("effect/Schema").String;
            readonly scope: import("effect/Schema").$Array<import("effect/Schema").String>;
            readonly limitations: import("effect/Schema").$Array<import("effect/Schema").String>;
            readonly workingTree: import("effect/Schema").Literals<readonly ["clean", "dirty", "unknown"]>;
            readonly commit: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>>;
        readonly knowledgeGraph: import("effect/Schema").optionalKey<import("effect/Schema").Struct<{
            readonly observations: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").String>>;
            readonly relations: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
                readonly target: import("effect/Schema").Struct<{
                    readonly type: import("effect/Schema").String;
                    readonly id: import("effect/Schema").NonEmptyString;
                    readonly instance: import("effect/Schema").optionalKey<import("effect/Schema").String>;
                }>;
                readonly relationType: import("effect/Schema").String;
            }>>>;
            readonly entity: import("effect/Schema").optionalKey<import("effect/Schema").Struct<{
                readonly name: import("effect/Schema").String;
                readonly entityType: import("effect/Schema").String;
                readonly instance: import("effect/Schema").String;
            }>>;
        }>>;
        readonly flex: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly type: import("effect/Schema").String;
            readonly schemaVersion: import("effect/Schema").optionalKey<import("effect/Schema").Int>;
            readonly card: import("effect/Schema").$Record<import("effect/Schema").String, import("effect/Schema").Any>;
            readonly updatedAt: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>>;
        readonly title: import("effect/Schema").String;
        readonly relations: import("effect/Schema").Struct<{
            readonly projects: import("effect/Schema").$Array<import("effect/Schema").NonEmptyString>;
        }>;
    }>;
    description: string;
    fieldsProfile: "common";
    relations: readonly RelationDescriptor[];
}> | Readonly<{
    name: "safe_risk";
    directory: string;
    schema: import("effect/Schema").Struct<{
        readonly id: import("effect/Schema").NonEmptyString;
        readonly name: import("effect/Schema").String;
        readonly description: import("effect/Schema").String;
        readonly createdAt: import("effect/Schema").Date;
        readonly updatedAt: import("effect/Schema").Date;
        readonly retiredAt: import("effect/Schema").NullOr<import("effect/Schema").Date>;
        readonly archivedAt: import("effect/Schema").optionalKey<import("effect/Schema").NullOr<import("effect/Schema").compose<import("effect/Schema").DateFromString, import("effect/Schema").String>>>;
        readonly deletedAt: import("effect/Schema").optionalKey<import("effect/Schema").NullOr<import("effect/Schema").compose<import("effect/Schema").DateFromString, import("effect/Schema").String>>>;
        readonly tags: import("effect/Schema").$Record<import("effect/Schema").String, import("effect/Schema").String>;
        readonly metadata: import("effect/Schema").$Record<import("effect/Schema").String, import("effect/Schema").Any>;
        readonly fileBindings: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly root: import("effect/Schema").Literal<"project">;
            readonly path: import("effect/Schema").String;
            readonly role: import("effect/Schema").Literals<readonly ["implementation", "test", "documentation"]>;
            readonly symbol: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>>;
        readonly evidences: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly id: import("effect/Schema").String;
            readonly kind: import("effect/Schema").Literals<readonly ["source", "test-result", "owner-decision", "documentation"]>;
            readonly source: import("effect/Schema").Struct<{
                readonly root: import("effect/Schema").Literal<"project">;
                readonly path: import("effect/Schema").String;
                readonly locator: import("effect/Schema").optionalKey<import("effect/Schema").String>;
            }>;
            readonly description: import("effect/Schema").String;
            readonly recordedAt: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>>;
        readonly reviews: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly id: import("effect/Schema").String;
            readonly reviewedAt: import("effect/Schema").String;
            readonly scope: import("effect/Schema").$Array<import("effect/Schema").String>;
            readonly limitations: import("effect/Schema").$Array<import("effect/Schema").String>;
            readonly workingTree: import("effect/Schema").Literals<readonly ["clean", "dirty", "unknown"]>;
            readonly commit: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>>;
        readonly knowledgeGraph: import("effect/Schema").optionalKey<import("effect/Schema").Struct<{
            readonly observations: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").String>>;
            readonly relations: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
                readonly target: import("effect/Schema").Struct<{
                    readonly type: import("effect/Schema").String;
                    readonly id: import("effect/Schema").NonEmptyString;
                    readonly instance: import("effect/Schema").optionalKey<import("effect/Schema").String>;
                }>;
                readonly relationType: import("effect/Schema").String;
            }>>>;
            readonly entity: import("effect/Schema").optionalKey<import("effect/Schema").Struct<{
                readonly name: import("effect/Schema").String;
                readonly entityType: import("effect/Schema").String;
                readonly instance: import("effect/Schema").String;
            }>>;
        }>>;
        readonly flex: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly type: import("effect/Schema").String;
            readonly schemaVersion: import("effect/Schema").optionalKey<import("effect/Schema").Int>;
            readonly card: import("effect/Schema").$Record<import("effect/Schema").String, import("effect/Schema").Any>;
            readonly updatedAt: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>>;
        readonly title: import("effect/Schema").String;
        readonly roam: import("effect/Schema").Literals<readonly ["untriaged", "resolved", "owned", "accepted", "mitigated"]>;
        readonly owner: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        readonly decision: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        readonly mitigation: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        readonly relations: import("effect/Schema").Struct<{
            readonly pi: import("effect/Schema").NonEmptyString;
            readonly team: import("effect/Schema").optionalKey<import("effect/Schema").NonEmptyString>;
            readonly decisions: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").NonEmptyString>>;
            readonly mitigationWorkItems: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").NonEmptyString>>;
        }>;
    }>;
    description: string;
    fieldsProfile: "common";
    relations: readonly RelationDescriptor[];
}> | Readonly<{
    name: "safe_team";
    directory: string;
    schema: import("effect/Schema").Struct<{
        readonly id: import("effect/Schema").NonEmptyString;
        readonly name: import("effect/Schema").String;
        readonly description: import("effect/Schema").String;
        readonly createdAt: import("effect/Schema").Date;
        readonly updatedAt: import("effect/Schema").Date;
        readonly retiredAt: import("effect/Schema").NullOr<import("effect/Schema").Date>;
        readonly archivedAt: import("effect/Schema").optionalKey<import("effect/Schema").NullOr<import("effect/Schema").compose<import("effect/Schema").DateFromString, import("effect/Schema").String>>>;
        readonly deletedAt: import("effect/Schema").optionalKey<import("effect/Schema").NullOr<import("effect/Schema").compose<import("effect/Schema").DateFromString, import("effect/Schema").String>>>;
        readonly tags: import("effect/Schema").$Record<import("effect/Schema").String, import("effect/Schema").String>;
        readonly metadata: import("effect/Schema").$Record<import("effect/Schema").String, import("effect/Schema").Any>;
        readonly fileBindings: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly root: import("effect/Schema").Literal<"project">;
            readonly path: import("effect/Schema").String;
            readonly role: import("effect/Schema").Literals<readonly ["implementation", "test", "documentation"]>;
            readonly symbol: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>>;
        readonly evidences: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly id: import("effect/Schema").String;
            readonly kind: import("effect/Schema").Literals<readonly ["source", "test-result", "owner-decision", "documentation"]>;
            readonly source: import("effect/Schema").Struct<{
                readonly root: import("effect/Schema").Literal<"project">;
                readonly path: import("effect/Schema").String;
                readonly locator: import("effect/Schema").optionalKey<import("effect/Schema").String>;
            }>;
            readonly description: import("effect/Schema").String;
            readonly recordedAt: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>>;
        readonly reviews: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly id: import("effect/Schema").String;
            readonly reviewedAt: import("effect/Schema").String;
            readonly scope: import("effect/Schema").$Array<import("effect/Schema").String>;
            readonly limitations: import("effect/Schema").$Array<import("effect/Schema").String>;
            readonly workingTree: import("effect/Schema").Literals<readonly ["clean", "dirty", "unknown"]>;
            readonly commit: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>>;
        readonly knowledgeGraph: import("effect/Schema").optionalKey<import("effect/Schema").Struct<{
            readonly observations: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").String>>;
            readonly relations: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
                readonly target: import("effect/Schema").Struct<{
                    readonly type: import("effect/Schema").String;
                    readonly id: import("effect/Schema").NonEmptyString;
                    readonly instance: import("effect/Schema").optionalKey<import("effect/Schema").String>;
                }>;
                readonly relationType: import("effect/Schema").String;
            }>>>;
            readonly entity: import("effect/Schema").optionalKey<import("effect/Schema").Struct<{
                readonly name: import("effect/Schema").String;
                readonly entityType: import("effect/Schema").String;
                readonly instance: import("effect/Schema").String;
            }>>;
        }>>;
        readonly flex: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly type: import("effect/Schema").String;
            readonly schemaVersion: import("effect/Schema").optionalKey<import("effect/Schema").Int>;
            readonly card: import("effect/Schema").$Record<import("effect/Schema").String, import("effect/Schema").Any>;
            readonly updatedAt: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>>;
        readonly title: import("effect/Schema").String;
        readonly relations: import("effect/Schema").Struct<{
            readonly art: import("effect/Schema").NonEmptyString;
            readonly queues: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").NonEmptyString>>;
        }>;
    }>;
    description: string;
    fieldsProfile: "common";
    relations: readonly RelationDescriptor[];
}> | Readonly<{
    name: "safe_value_stream";
    directory: string;
    schema: import("effect/Schema").Struct<{
        readonly id: import("effect/Schema").NonEmptyString;
        readonly name: import("effect/Schema").String;
        readonly description: import("effect/Schema").String;
        readonly createdAt: import("effect/Schema").Date;
        readonly updatedAt: import("effect/Schema").Date;
        readonly retiredAt: import("effect/Schema").NullOr<import("effect/Schema").Date>;
        readonly archivedAt: import("effect/Schema").optionalKey<import("effect/Schema").NullOr<import("effect/Schema").compose<import("effect/Schema").DateFromString, import("effect/Schema").String>>>;
        readonly deletedAt: import("effect/Schema").optionalKey<import("effect/Schema").NullOr<import("effect/Schema").compose<import("effect/Schema").DateFromString, import("effect/Schema").String>>>;
        readonly tags: import("effect/Schema").$Record<import("effect/Schema").String, import("effect/Schema").String>;
        readonly metadata: import("effect/Schema").$Record<import("effect/Schema").String, import("effect/Schema").Any>;
        readonly fileBindings: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly root: import("effect/Schema").Literal<"project">;
            readonly path: import("effect/Schema").String;
            readonly role: import("effect/Schema").Literals<readonly ["implementation", "test", "documentation"]>;
            readonly symbol: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>>;
        readonly evidences: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly id: import("effect/Schema").String;
            readonly kind: import("effect/Schema").Literals<readonly ["source", "test-result", "owner-decision", "documentation"]>;
            readonly source: import("effect/Schema").Struct<{
                readonly root: import("effect/Schema").Literal<"project">;
                readonly path: import("effect/Schema").String;
                readonly locator: import("effect/Schema").optionalKey<import("effect/Schema").String>;
            }>;
            readonly description: import("effect/Schema").String;
            readonly recordedAt: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>>;
        readonly reviews: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly id: import("effect/Schema").String;
            readonly reviewedAt: import("effect/Schema").String;
            readonly scope: import("effect/Schema").$Array<import("effect/Schema").String>;
            readonly limitations: import("effect/Schema").$Array<import("effect/Schema").String>;
            readonly workingTree: import("effect/Schema").Literals<readonly ["clean", "dirty", "unknown"]>;
            readonly commit: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>>;
        readonly knowledgeGraph: import("effect/Schema").optionalKey<import("effect/Schema").Struct<{
            readonly observations: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").String>>;
            readonly relations: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
                readonly target: import("effect/Schema").Struct<{
                    readonly type: import("effect/Schema").String;
                    readonly id: import("effect/Schema").NonEmptyString;
                    readonly instance: import("effect/Schema").optionalKey<import("effect/Schema").String>;
                }>;
                readonly relationType: import("effect/Schema").String;
            }>>>;
            readonly entity: import("effect/Schema").optionalKey<import("effect/Schema").Struct<{
                readonly name: import("effect/Schema").String;
                readonly entityType: import("effect/Schema").String;
                readonly instance: import("effect/Schema").String;
            }>>;
        }>>;
        readonly flex: import("effect/Schema").optionalKey<import("effect/Schema").$Array<import("effect/Schema").Struct<{
            readonly type: import("effect/Schema").String;
            readonly schemaVersion: import("effect/Schema").optionalKey<import("effect/Schema").Int>;
            readonly card: import("effect/Schema").$Record<import("effect/Schema").String, import("effect/Schema").Any>;
            readonly updatedAt: import("effect/Schema").optionalKey<import("effect/Schema").String>;
        }>>>;
        readonly title: import("effect/Schema").String;
        readonly kind: import("effect/Schema").Literals<readonly ["development", "operational"]>;
        readonly relations: import("effect/Schema").Struct<{
            readonly portfolio: import("effect/Schema").NonEmptyString;
        }>;
    }>;
    description: string;
    fieldsProfile: "common";
    relations: readonly RelationDescriptor[];
}> | import("../structree/types.ts").StructreeDefinition)[];
export declare const createSafeRegistry: () => ObjectRegistry;
export declare function isSafeAvailable(facade: Pick<ObjectFacade, "definitions">): boolean;
export declare function isSafeObservationDefinition(definition: ObjectDefinition): boolean;
