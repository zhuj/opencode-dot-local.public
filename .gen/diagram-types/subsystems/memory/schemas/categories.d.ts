import { Schema } from "effect";
export declare const MemoryLessonSchema: Schema.Struct<{
    readonly name: Schema.String;
    readonly title: Schema.String;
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
    readonly status: Schema.Literals<readonly ["draft", "active", "superseded", "obsolete"]>;
    readonly scope: Schema.$Array<Schema.String>;
    readonly labels: Schema.$Array<Schema.String>;
    readonly confidence: Schema.Literals<readonly ["low", "medium", "high", "verified"]>;
    readonly assertions: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly id: Schema.String;
        readonly subject: Schema.String;
        readonly predicate: Schema.String;
        readonly object: Schema.Union<readonly [Schema.Struct<{
            readonly kind: Schema.Literal<"reference">;
            readonly reference: Schema.String;
        }>, Schema.Struct<{
            readonly kind: Schema.Literal<"literal">;
            readonly value: Schema.Union<readonly [Schema.String, Schema.Number, Schema.Boolean]>;
            readonly datatype: Schema.optionalKey<Schema.String>;
            readonly language: Schema.optionalKey<Schema.String>;
            readonly unit: Schema.optionalKey<Schema.String>;
        }>, Schema.Struct<{
            readonly kind: Schema.Literal<"unknown">;
        }>, Schema.Struct<{
            readonly kind: Schema.Literal<"none">;
        }>]>;
        readonly annotation: Schema.optionalKey<Schema.Struct<{
            readonly origin: Schema.optionalKey<Schema.Literals<readonly ["authored", "imported", "inferred"]>>;
            readonly reviewState: Schema.optionalKey<Schema.Literals<readonly ["proposed", "accepted", "disputed", "superseded", "retracted"]>>;
            readonly qualifiers: Schema.optionalKey<Schema.$Array<Schema.Struct<{
                readonly predicate: Schema.String;
                readonly value: Schema.Union<readonly [Schema.Struct<{
                    readonly kind: Schema.Literal<"reference">;
                    readonly reference: Schema.String;
                }>, Schema.Struct<{
                    readonly kind: Schema.Literal<"literal">;
                    readonly value: Schema.Union<readonly [Schema.String, Schema.Number, Schema.Boolean]>;
                    readonly datatype: Schema.optionalKey<Schema.String>;
                    readonly language: Schema.optionalKey<Schema.String>;
                    readonly unit: Schema.optionalKey<Schema.String>;
                }>, Schema.Struct<{
                    readonly kind: Schema.Literal<"unknown">;
                }>, Schema.Struct<{
                    readonly kind: Schema.Literal<"none">;
                }>]>;
            }>>>;
            readonly evidence: Schema.optionalKey<Schema.$Array<Schema.Struct<{
                readonly reference: Schema.String;
                readonly locator: Schema.optionalKey<Schema.String>;
                readonly checksum: Schema.optionalKey<Schema.String>;
            }>>>;
            readonly validFrom: Schema.optionalKey<Schema.String>;
            readonly validUntil: Schema.optionalKey<Schema.String>;
            readonly recordedAt: Schema.optionalKey<Schema.String>;
            readonly attributedTo: Schema.optionalKey<Schema.String>;
            readonly derivedFrom: Schema.optionalKey<Schema.$Array<Schema.String>>;
            readonly rule: Schema.optionalKey<Schema.Struct<{
                readonly id: Schema.String;
                readonly version: Schema.String;
            }>>;
            readonly reason: Schema.optionalKey<Schema.String>;
        }>>;
    }>>>;
    readonly reviewAfter: Schema.optionalKey<Schema.Union<readonly [Schema.Literal<"">, Schema.String]>>;
    readonly relations: Schema.Struct<{
        readonly buildsOn: Schema.$Array<Schema.NonEmptyString>;
        readonly supersedes: Schema.$Array<Schema.NonEmptyString>;
        readonly contradicts: Schema.$Array<Schema.NonEmptyString>;
        readonly relatedTo: Schema.$Array<Schema.NonEmptyString>;
        readonly implements: Schema.$Array<Schema.NonEmptyString>;
        readonly constrains: Schema.$Array<Schema.NonEmptyString>;
        readonly motivatedBy: Schema.$Array<Schema.NonEmptyString>;
        readonly validatedBy: Schema.$Array<Schema.NonEmptyString>;
    }>;
    readonly category: Schema.Literal<"lessons">;
}>;
export declare const MemoryApproachSchema: Schema.Struct<{
    readonly name: Schema.String;
    readonly title: Schema.String;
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
    readonly status: Schema.Literals<readonly ["draft", "active", "superseded", "obsolete"]>;
    readonly scope: Schema.$Array<Schema.String>;
    readonly labels: Schema.$Array<Schema.String>;
    readonly confidence: Schema.Literals<readonly ["low", "medium", "high", "verified"]>;
    readonly assertions: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly id: Schema.String;
        readonly subject: Schema.String;
        readonly predicate: Schema.String;
        readonly object: Schema.Union<readonly [Schema.Struct<{
            readonly kind: Schema.Literal<"reference">;
            readonly reference: Schema.String;
        }>, Schema.Struct<{
            readonly kind: Schema.Literal<"literal">;
            readonly value: Schema.Union<readonly [Schema.String, Schema.Number, Schema.Boolean]>;
            readonly datatype: Schema.optionalKey<Schema.String>;
            readonly language: Schema.optionalKey<Schema.String>;
            readonly unit: Schema.optionalKey<Schema.String>;
        }>, Schema.Struct<{
            readonly kind: Schema.Literal<"unknown">;
        }>, Schema.Struct<{
            readonly kind: Schema.Literal<"none">;
        }>]>;
        readonly annotation: Schema.optionalKey<Schema.Struct<{
            readonly origin: Schema.optionalKey<Schema.Literals<readonly ["authored", "imported", "inferred"]>>;
            readonly reviewState: Schema.optionalKey<Schema.Literals<readonly ["proposed", "accepted", "disputed", "superseded", "retracted"]>>;
            readonly qualifiers: Schema.optionalKey<Schema.$Array<Schema.Struct<{
                readonly predicate: Schema.String;
                readonly value: Schema.Union<readonly [Schema.Struct<{
                    readonly kind: Schema.Literal<"reference">;
                    readonly reference: Schema.String;
                }>, Schema.Struct<{
                    readonly kind: Schema.Literal<"literal">;
                    readonly value: Schema.Union<readonly [Schema.String, Schema.Number, Schema.Boolean]>;
                    readonly datatype: Schema.optionalKey<Schema.String>;
                    readonly language: Schema.optionalKey<Schema.String>;
                    readonly unit: Schema.optionalKey<Schema.String>;
                }>, Schema.Struct<{
                    readonly kind: Schema.Literal<"unknown">;
                }>, Schema.Struct<{
                    readonly kind: Schema.Literal<"none">;
                }>]>;
            }>>>;
            readonly evidence: Schema.optionalKey<Schema.$Array<Schema.Struct<{
                readonly reference: Schema.String;
                readonly locator: Schema.optionalKey<Schema.String>;
                readonly checksum: Schema.optionalKey<Schema.String>;
            }>>>;
            readonly validFrom: Schema.optionalKey<Schema.String>;
            readonly validUntil: Schema.optionalKey<Schema.String>;
            readonly recordedAt: Schema.optionalKey<Schema.String>;
            readonly attributedTo: Schema.optionalKey<Schema.String>;
            readonly derivedFrom: Schema.optionalKey<Schema.$Array<Schema.String>>;
            readonly rule: Schema.optionalKey<Schema.Struct<{
                readonly id: Schema.String;
                readonly version: Schema.String;
            }>>;
            readonly reason: Schema.optionalKey<Schema.String>;
        }>>;
    }>>>;
    readonly reviewAfter: Schema.optionalKey<Schema.Union<readonly [Schema.Literal<"">, Schema.String]>>;
    readonly relations: Schema.Struct<{
        readonly buildsOn: Schema.$Array<Schema.NonEmptyString>;
        readonly supersedes: Schema.$Array<Schema.NonEmptyString>;
        readonly contradicts: Schema.$Array<Schema.NonEmptyString>;
        readonly relatedTo: Schema.$Array<Schema.NonEmptyString>;
        readonly implements: Schema.$Array<Schema.NonEmptyString>;
        readonly constrains: Schema.$Array<Schema.NonEmptyString>;
        readonly motivatedBy: Schema.$Array<Schema.NonEmptyString>;
        readonly validatedBy: Schema.$Array<Schema.NonEmptyString>;
    }>;
    readonly category: Schema.Literal<"approaches">;
}>;
export declare const MemoryRuleSchema: Schema.Struct<{
    readonly name: Schema.String;
    readonly title: Schema.String;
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
    readonly status: Schema.Literals<readonly ["draft", "active", "superseded", "obsolete"]>;
    readonly scope: Schema.$Array<Schema.String>;
    readonly labels: Schema.$Array<Schema.String>;
    readonly confidence: Schema.Literals<readonly ["low", "medium", "high", "verified"]>;
    readonly assertions: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly id: Schema.String;
        readonly subject: Schema.String;
        readonly predicate: Schema.String;
        readonly object: Schema.Union<readonly [Schema.Struct<{
            readonly kind: Schema.Literal<"reference">;
            readonly reference: Schema.String;
        }>, Schema.Struct<{
            readonly kind: Schema.Literal<"literal">;
            readonly value: Schema.Union<readonly [Schema.String, Schema.Number, Schema.Boolean]>;
            readonly datatype: Schema.optionalKey<Schema.String>;
            readonly language: Schema.optionalKey<Schema.String>;
            readonly unit: Schema.optionalKey<Schema.String>;
        }>, Schema.Struct<{
            readonly kind: Schema.Literal<"unknown">;
        }>, Schema.Struct<{
            readonly kind: Schema.Literal<"none">;
        }>]>;
        readonly annotation: Schema.optionalKey<Schema.Struct<{
            readonly origin: Schema.optionalKey<Schema.Literals<readonly ["authored", "imported", "inferred"]>>;
            readonly reviewState: Schema.optionalKey<Schema.Literals<readonly ["proposed", "accepted", "disputed", "superseded", "retracted"]>>;
            readonly qualifiers: Schema.optionalKey<Schema.$Array<Schema.Struct<{
                readonly predicate: Schema.String;
                readonly value: Schema.Union<readonly [Schema.Struct<{
                    readonly kind: Schema.Literal<"reference">;
                    readonly reference: Schema.String;
                }>, Schema.Struct<{
                    readonly kind: Schema.Literal<"literal">;
                    readonly value: Schema.Union<readonly [Schema.String, Schema.Number, Schema.Boolean]>;
                    readonly datatype: Schema.optionalKey<Schema.String>;
                    readonly language: Schema.optionalKey<Schema.String>;
                    readonly unit: Schema.optionalKey<Schema.String>;
                }>, Schema.Struct<{
                    readonly kind: Schema.Literal<"unknown">;
                }>, Schema.Struct<{
                    readonly kind: Schema.Literal<"none">;
                }>]>;
            }>>>;
            readonly evidence: Schema.optionalKey<Schema.$Array<Schema.Struct<{
                readonly reference: Schema.String;
                readonly locator: Schema.optionalKey<Schema.String>;
                readonly checksum: Schema.optionalKey<Schema.String>;
            }>>>;
            readonly validFrom: Schema.optionalKey<Schema.String>;
            readonly validUntil: Schema.optionalKey<Schema.String>;
            readonly recordedAt: Schema.optionalKey<Schema.String>;
            readonly attributedTo: Schema.optionalKey<Schema.String>;
            readonly derivedFrom: Schema.optionalKey<Schema.$Array<Schema.String>>;
            readonly rule: Schema.optionalKey<Schema.Struct<{
                readonly id: Schema.String;
                readonly version: Schema.String;
            }>>;
            readonly reason: Schema.optionalKey<Schema.String>;
        }>>;
    }>>>;
    readonly reviewAfter: Schema.optionalKey<Schema.Union<readonly [Schema.Literal<"">, Schema.String]>>;
    readonly relations: Schema.Struct<{
        readonly buildsOn: Schema.$Array<Schema.NonEmptyString>;
        readonly supersedes: Schema.$Array<Schema.NonEmptyString>;
        readonly contradicts: Schema.$Array<Schema.NonEmptyString>;
        readonly relatedTo: Schema.$Array<Schema.NonEmptyString>;
        readonly implements: Schema.$Array<Schema.NonEmptyString>;
        readonly constrains: Schema.$Array<Schema.NonEmptyString>;
        readonly motivatedBy: Schema.$Array<Schema.NonEmptyString>;
        readonly validatedBy: Schema.$Array<Schema.NonEmptyString>;
    }>;
    readonly category: Schema.Literal<"rules">;
}>;
export declare const MemoryArchitectureSchema: Schema.Struct<{
    readonly name: Schema.String;
    readonly title: Schema.String;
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
    readonly status: Schema.Literals<readonly ["draft", "active", "superseded", "obsolete"]>;
    readonly scope: Schema.$Array<Schema.String>;
    readonly labels: Schema.$Array<Schema.String>;
    readonly confidence: Schema.Literals<readonly ["low", "medium", "high", "verified"]>;
    readonly assertions: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly id: Schema.String;
        readonly subject: Schema.String;
        readonly predicate: Schema.String;
        readonly object: Schema.Union<readonly [Schema.Struct<{
            readonly kind: Schema.Literal<"reference">;
            readonly reference: Schema.String;
        }>, Schema.Struct<{
            readonly kind: Schema.Literal<"literal">;
            readonly value: Schema.Union<readonly [Schema.String, Schema.Number, Schema.Boolean]>;
            readonly datatype: Schema.optionalKey<Schema.String>;
            readonly language: Schema.optionalKey<Schema.String>;
            readonly unit: Schema.optionalKey<Schema.String>;
        }>, Schema.Struct<{
            readonly kind: Schema.Literal<"unknown">;
        }>, Schema.Struct<{
            readonly kind: Schema.Literal<"none">;
        }>]>;
        readonly annotation: Schema.optionalKey<Schema.Struct<{
            readonly origin: Schema.optionalKey<Schema.Literals<readonly ["authored", "imported", "inferred"]>>;
            readonly reviewState: Schema.optionalKey<Schema.Literals<readonly ["proposed", "accepted", "disputed", "superseded", "retracted"]>>;
            readonly qualifiers: Schema.optionalKey<Schema.$Array<Schema.Struct<{
                readonly predicate: Schema.String;
                readonly value: Schema.Union<readonly [Schema.Struct<{
                    readonly kind: Schema.Literal<"reference">;
                    readonly reference: Schema.String;
                }>, Schema.Struct<{
                    readonly kind: Schema.Literal<"literal">;
                    readonly value: Schema.Union<readonly [Schema.String, Schema.Number, Schema.Boolean]>;
                    readonly datatype: Schema.optionalKey<Schema.String>;
                    readonly language: Schema.optionalKey<Schema.String>;
                    readonly unit: Schema.optionalKey<Schema.String>;
                }>, Schema.Struct<{
                    readonly kind: Schema.Literal<"unknown">;
                }>, Schema.Struct<{
                    readonly kind: Schema.Literal<"none">;
                }>]>;
            }>>>;
            readonly evidence: Schema.optionalKey<Schema.$Array<Schema.Struct<{
                readonly reference: Schema.String;
                readonly locator: Schema.optionalKey<Schema.String>;
                readonly checksum: Schema.optionalKey<Schema.String>;
            }>>>;
            readonly validFrom: Schema.optionalKey<Schema.String>;
            readonly validUntil: Schema.optionalKey<Schema.String>;
            readonly recordedAt: Schema.optionalKey<Schema.String>;
            readonly attributedTo: Schema.optionalKey<Schema.String>;
            readonly derivedFrom: Schema.optionalKey<Schema.$Array<Schema.String>>;
            readonly rule: Schema.optionalKey<Schema.Struct<{
                readonly id: Schema.String;
                readonly version: Schema.String;
            }>>;
            readonly reason: Schema.optionalKey<Schema.String>;
        }>>;
    }>>>;
    readonly reviewAfter: Schema.optionalKey<Schema.Union<readonly [Schema.Literal<"">, Schema.String]>>;
    readonly relations: Schema.Struct<{
        readonly buildsOn: Schema.$Array<Schema.NonEmptyString>;
        readonly supersedes: Schema.$Array<Schema.NonEmptyString>;
        readonly contradicts: Schema.$Array<Schema.NonEmptyString>;
        readonly relatedTo: Schema.$Array<Schema.NonEmptyString>;
        readonly implements: Schema.$Array<Schema.NonEmptyString>;
        readonly constrains: Schema.$Array<Schema.NonEmptyString>;
        readonly motivatedBy: Schema.$Array<Schema.NonEmptyString>;
        readonly validatedBy: Schema.$Array<Schema.NonEmptyString>;
    }>;
    readonly category: Schema.Literal<"architecture">;
}>;
export declare const MemoryDecisionSchema: Schema.Struct<{
    readonly name: Schema.String;
    readonly title: Schema.String;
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
    readonly status: Schema.Literals<readonly ["draft", "active", "superseded", "obsolete"]>;
    readonly scope: Schema.$Array<Schema.String>;
    readonly labels: Schema.$Array<Schema.String>;
    readonly confidence: Schema.Literals<readonly ["low", "medium", "high", "verified"]>;
    readonly assertions: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly id: Schema.String;
        readonly subject: Schema.String;
        readonly predicate: Schema.String;
        readonly object: Schema.Union<readonly [Schema.Struct<{
            readonly kind: Schema.Literal<"reference">;
            readonly reference: Schema.String;
        }>, Schema.Struct<{
            readonly kind: Schema.Literal<"literal">;
            readonly value: Schema.Union<readonly [Schema.String, Schema.Number, Schema.Boolean]>;
            readonly datatype: Schema.optionalKey<Schema.String>;
            readonly language: Schema.optionalKey<Schema.String>;
            readonly unit: Schema.optionalKey<Schema.String>;
        }>, Schema.Struct<{
            readonly kind: Schema.Literal<"unknown">;
        }>, Schema.Struct<{
            readonly kind: Schema.Literal<"none">;
        }>]>;
        readonly annotation: Schema.optionalKey<Schema.Struct<{
            readonly origin: Schema.optionalKey<Schema.Literals<readonly ["authored", "imported", "inferred"]>>;
            readonly reviewState: Schema.optionalKey<Schema.Literals<readonly ["proposed", "accepted", "disputed", "superseded", "retracted"]>>;
            readonly qualifiers: Schema.optionalKey<Schema.$Array<Schema.Struct<{
                readonly predicate: Schema.String;
                readonly value: Schema.Union<readonly [Schema.Struct<{
                    readonly kind: Schema.Literal<"reference">;
                    readonly reference: Schema.String;
                }>, Schema.Struct<{
                    readonly kind: Schema.Literal<"literal">;
                    readonly value: Schema.Union<readonly [Schema.String, Schema.Number, Schema.Boolean]>;
                    readonly datatype: Schema.optionalKey<Schema.String>;
                    readonly language: Schema.optionalKey<Schema.String>;
                    readonly unit: Schema.optionalKey<Schema.String>;
                }>, Schema.Struct<{
                    readonly kind: Schema.Literal<"unknown">;
                }>, Schema.Struct<{
                    readonly kind: Schema.Literal<"none">;
                }>]>;
            }>>>;
            readonly evidence: Schema.optionalKey<Schema.$Array<Schema.Struct<{
                readonly reference: Schema.String;
                readonly locator: Schema.optionalKey<Schema.String>;
                readonly checksum: Schema.optionalKey<Schema.String>;
            }>>>;
            readonly validFrom: Schema.optionalKey<Schema.String>;
            readonly validUntil: Schema.optionalKey<Schema.String>;
            readonly recordedAt: Schema.optionalKey<Schema.String>;
            readonly attributedTo: Schema.optionalKey<Schema.String>;
            readonly derivedFrom: Schema.optionalKey<Schema.$Array<Schema.String>>;
            readonly rule: Schema.optionalKey<Schema.Struct<{
                readonly id: Schema.String;
                readonly version: Schema.String;
            }>>;
            readonly reason: Schema.optionalKey<Schema.String>;
        }>>;
    }>>>;
    readonly reviewAfter: Schema.optionalKey<Schema.Union<readonly [Schema.Literal<"">, Schema.String]>>;
    readonly relations: Schema.Struct<{
        readonly buildsOn: Schema.$Array<Schema.NonEmptyString>;
        readonly supersedes: Schema.$Array<Schema.NonEmptyString>;
        readonly contradicts: Schema.$Array<Schema.NonEmptyString>;
        readonly relatedTo: Schema.$Array<Schema.NonEmptyString>;
        readonly implements: Schema.$Array<Schema.NonEmptyString>;
        readonly constrains: Schema.$Array<Schema.NonEmptyString>;
        readonly motivatedBy: Schema.$Array<Schema.NonEmptyString>;
        readonly validatedBy: Schema.$Array<Schema.NonEmptyString>;
    }>;
    readonly category: Schema.Literal<"decisions">;
}>;
export declare const MemoryInterfaceSchema: Schema.Struct<{
    readonly name: Schema.String;
    readonly title: Schema.String;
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
    readonly status: Schema.Literals<readonly ["draft", "active", "superseded", "obsolete"]>;
    readonly scope: Schema.$Array<Schema.String>;
    readonly labels: Schema.$Array<Schema.String>;
    readonly confidence: Schema.Literals<readonly ["low", "medium", "high", "verified"]>;
    readonly assertions: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly id: Schema.String;
        readonly subject: Schema.String;
        readonly predicate: Schema.String;
        readonly object: Schema.Union<readonly [Schema.Struct<{
            readonly kind: Schema.Literal<"reference">;
            readonly reference: Schema.String;
        }>, Schema.Struct<{
            readonly kind: Schema.Literal<"literal">;
            readonly value: Schema.Union<readonly [Schema.String, Schema.Number, Schema.Boolean]>;
            readonly datatype: Schema.optionalKey<Schema.String>;
            readonly language: Schema.optionalKey<Schema.String>;
            readonly unit: Schema.optionalKey<Schema.String>;
        }>, Schema.Struct<{
            readonly kind: Schema.Literal<"unknown">;
        }>, Schema.Struct<{
            readonly kind: Schema.Literal<"none">;
        }>]>;
        readonly annotation: Schema.optionalKey<Schema.Struct<{
            readonly origin: Schema.optionalKey<Schema.Literals<readonly ["authored", "imported", "inferred"]>>;
            readonly reviewState: Schema.optionalKey<Schema.Literals<readonly ["proposed", "accepted", "disputed", "superseded", "retracted"]>>;
            readonly qualifiers: Schema.optionalKey<Schema.$Array<Schema.Struct<{
                readonly predicate: Schema.String;
                readonly value: Schema.Union<readonly [Schema.Struct<{
                    readonly kind: Schema.Literal<"reference">;
                    readonly reference: Schema.String;
                }>, Schema.Struct<{
                    readonly kind: Schema.Literal<"literal">;
                    readonly value: Schema.Union<readonly [Schema.String, Schema.Number, Schema.Boolean]>;
                    readonly datatype: Schema.optionalKey<Schema.String>;
                    readonly language: Schema.optionalKey<Schema.String>;
                    readonly unit: Schema.optionalKey<Schema.String>;
                }>, Schema.Struct<{
                    readonly kind: Schema.Literal<"unknown">;
                }>, Schema.Struct<{
                    readonly kind: Schema.Literal<"none">;
                }>]>;
            }>>>;
            readonly evidence: Schema.optionalKey<Schema.$Array<Schema.Struct<{
                readonly reference: Schema.String;
                readonly locator: Schema.optionalKey<Schema.String>;
                readonly checksum: Schema.optionalKey<Schema.String>;
            }>>>;
            readonly validFrom: Schema.optionalKey<Schema.String>;
            readonly validUntil: Schema.optionalKey<Schema.String>;
            readonly recordedAt: Schema.optionalKey<Schema.String>;
            readonly attributedTo: Schema.optionalKey<Schema.String>;
            readonly derivedFrom: Schema.optionalKey<Schema.$Array<Schema.String>>;
            readonly rule: Schema.optionalKey<Schema.Struct<{
                readonly id: Schema.String;
                readonly version: Schema.String;
            }>>;
            readonly reason: Schema.optionalKey<Schema.String>;
        }>>;
    }>>>;
    readonly reviewAfter: Schema.optionalKey<Schema.Union<readonly [Schema.Literal<"">, Schema.String]>>;
    readonly relations: Schema.Struct<{
        readonly buildsOn: Schema.$Array<Schema.NonEmptyString>;
        readonly supersedes: Schema.$Array<Schema.NonEmptyString>;
        readonly contradicts: Schema.$Array<Schema.NonEmptyString>;
        readonly relatedTo: Schema.$Array<Schema.NonEmptyString>;
        readonly implements: Schema.$Array<Schema.NonEmptyString>;
        readonly constrains: Schema.$Array<Schema.NonEmptyString>;
        readonly motivatedBy: Schema.$Array<Schema.NonEmptyString>;
        readonly validatedBy: Schema.$Array<Schema.NonEmptyString>;
    }>;
    readonly category: Schema.Literal<"interfaces">;
}>;
export declare const MemoryDomainSchema: Schema.Struct<{
    readonly name: Schema.String;
    readonly title: Schema.String;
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
    readonly status: Schema.Literals<readonly ["draft", "active", "superseded", "obsolete"]>;
    readonly scope: Schema.$Array<Schema.String>;
    readonly labels: Schema.$Array<Schema.String>;
    readonly confidence: Schema.Literals<readonly ["low", "medium", "high", "verified"]>;
    readonly assertions: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly id: Schema.String;
        readonly subject: Schema.String;
        readonly predicate: Schema.String;
        readonly object: Schema.Union<readonly [Schema.Struct<{
            readonly kind: Schema.Literal<"reference">;
            readonly reference: Schema.String;
        }>, Schema.Struct<{
            readonly kind: Schema.Literal<"literal">;
            readonly value: Schema.Union<readonly [Schema.String, Schema.Number, Schema.Boolean]>;
            readonly datatype: Schema.optionalKey<Schema.String>;
            readonly language: Schema.optionalKey<Schema.String>;
            readonly unit: Schema.optionalKey<Schema.String>;
        }>, Schema.Struct<{
            readonly kind: Schema.Literal<"unknown">;
        }>, Schema.Struct<{
            readonly kind: Schema.Literal<"none">;
        }>]>;
        readonly annotation: Schema.optionalKey<Schema.Struct<{
            readonly origin: Schema.optionalKey<Schema.Literals<readonly ["authored", "imported", "inferred"]>>;
            readonly reviewState: Schema.optionalKey<Schema.Literals<readonly ["proposed", "accepted", "disputed", "superseded", "retracted"]>>;
            readonly qualifiers: Schema.optionalKey<Schema.$Array<Schema.Struct<{
                readonly predicate: Schema.String;
                readonly value: Schema.Union<readonly [Schema.Struct<{
                    readonly kind: Schema.Literal<"reference">;
                    readonly reference: Schema.String;
                }>, Schema.Struct<{
                    readonly kind: Schema.Literal<"literal">;
                    readonly value: Schema.Union<readonly [Schema.String, Schema.Number, Schema.Boolean]>;
                    readonly datatype: Schema.optionalKey<Schema.String>;
                    readonly language: Schema.optionalKey<Schema.String>;
                    readonly unit: Schema.optionalKey<Schema.String>;
                }>, Schema.Struct<{
                    readonly kind: Schema.Literal<"unknown">;
                }>, Schema.Struct<{
                    readonly kind: Schema.Literal<"none">;
                }>]>;
            }>>>;
            readonly evidence: Schema.optionalKey<Schema.$Array<Schema.Struct<{
                readonly reference: Schema.String;
                readonly locator: Schema.optionalKey<Schema.String>;
                readonly checksum: Schema.optionalKey<Schema.String>;
            }>>>;
            readonly validFrom: Schema.optionalKey<Schema.String>;
            readonly validUntil: Schema.optionalKey<Schema.String>;
            readonly recordedAt: Schema.optionalKey<Schema.String>;
            readonly attributedTo: Schema.optionalKey<Schema.String>;
            readonly derivedFrom: Schema.optionalKey<Schema.$Array<Schema.String>>;
            readonly rule: Schema.optionalKey<Schema.Struct<{
                readonly id: Schema.String;
                readonly version: Schema.String;
            }>>;
            readonly reason: Schema.optionalKey<Schema.String>;
        }>>;
    }>>>;
    readonly reviewAfter: Schema.optionalKey<Schema.Union<readonly [Schema.Literal<"">, Schema.String]>>;
    readonly relations: Schema.Struct<{
        readonly buildsOn: Schema.$Array<Schema.NonEmptyString>;
        readonly supersedes: Schema.$Array<Schema.NonEmptyString>;
        readonly contradicts: Schema.$Array<Schema.NonEmptyString>;
        readonly relatedTo: Schema.$Array<Schema.NonEmptyString>;
        readonly implements: Schema.$Array<Schema.NonEmptyString>;
        readonly constrains: Schema.$Array<Schema.NonEmptyString>;
        readonly motivatedBy: Schema.$Array<Schema.NonEmptyString>;
        readonly validatedBy: Schema.$Array<Schema.NonEmptyString>;
    }>;
    readonly category: Schema.Literal<"domain">;
}>;
export declare const MemoryEnvironmentSchema: Schema.Struct<{
    readonly name: Schema.String;
    readonly title: Schema.String;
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
    readonly status: Schema.Literals<readonly ["draft", "active", "superseded", "obsolete"]>;
    readonly scope: Schema.$Array<Schema.String>;
    readonly labels: Schema.$Array<Schema.String>;
    readonly confidence: Schema.Literals<readonly ["low", "medium", "high", "verified"]>;
    readonly assertions: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly id: Schema.String;
        readonly subject: Schema.String;
        readonly predicate: Schema.String;
        readonly object: Schema.Union<readonly [Schema.Struct<{
            readonly kind: Schema.Literal<"reference">;
            readonly reference: Schema.String;
        }>, Schema.Struct<{
            readonly kind: Schema.Literal<"literal">;
            readonly value: Schema.Union<readonly [Schema.String, Schema.Number, Schema.Boolean]>;
            readonly datatype: Schema.optionalKey<Schema.String>;
            readonly language: Schema.optionalKey<Schema.String>;
            readonly unit: Schema.optionalKey<Schema.String>;
        }>, Schema.Struct<{
            readonly kind: Schema.Literal<"unknown">;
        }>, Schema.Struct<{
            readonly kind: Schema.Literal<"none">;
        }>]>;
        readonly annotation: Schema.optionalKey<Schema.Struct<{
            readonly origin: Schema.optionalKey<Schema.Literals<readonly ["authored", "imported", "inferred"]>>;
            readonly reviewState: Schema.optionalKey<Schema.Literals<readonly ["proposed", "accepted", "disputed", "superseded", "retracted"]>>;
            readonly qualifiers: Schema.optionalKey<Schema.$Array<Schema.Struct<{
                readonly predicate: Schema.String;
                readonly value: Schema.Union<readonly [Schema.Struct<{
                    readonly kind: Schema.Literal<"reference">;
                    readonly reference: Schema.String;
                }>, Schema.Struct<{
                    readonly kind: Schema.Literal<"literal">;
                    readonly value: Schema.Union<readonly [Schema.String, Schema.Number, Schema.Boolean]>;
                    readonly datatype: Schema.optionalKey<Schema.String>;
                    readonly language: Schema.optionalKey<Schema.String>;
                    readonly unit: Schema.optionalKey<Schema.String>;
                }>, Schema.Struct<{
                    readonly kind: Schema.Literal<"unknown">;
                }>, Schema.Struct<{
                    readonly kind: Schema.Literal<"none">;
                }>]>;
            }>>>;
            readonly evidence: Schema.optionalKey<Schema.$Array<Schema.Struct<{
                readonly reference: Schema.String;
                readonly locator: Schema.optionalKey<Schema.String>;
                readonly checksum: Schema.optionalKey<Schema.String>;
            }>>>;
            readonly validFrom: Schema.optionalKey<Schema.String>;
            readonly validUntil: Schema.optionalKey<Schema.String>;
            readonly recordedAt: Schema.optionalKey<Schema.String>;
            readonly attributedTo: Schema.optionalKey<Schema.String>;
            readonly derivedFrom: Schema.optionalKey<Schema.$Array<Schema.String>>;
            readonly rule: Schema.optionalKey<Schema.Struct<{
                readonly id: Schema.String;
                readonly version: Schema.String;
            }>>;
            readonly reason: Schema.optionalKey<Schema.String>;
        }>>;
    }>>>;
    readonly reviewAfter: Schema.optionalKey<Schema.Union<readonly [Schema.Literal<"">, Schema.String]>>;
    readonly relations: Schema.Struct<{
        readonly buildsOn: Schema.$Array<Schema.NonEmptyString>;
        readonly supersedes: Schema.$Array<Schema.NonEmptyString>;
        readonly contradicts: Schema.$Array<Schema.NonEmptyString>;
        readonly relatedTo: Schema.$Array<Schema.NonEmptyString>;
        readonly implements: Schema.$Array<Schema.NonEmptyString>;
        readonly constrains: Schema.$Array<Schema.NonEmptyString>;
        readonly motivatedBy: Schema.$Array<Schema.NonEmptyString>;
        readonly validatedBy: Schema.$Array<Schema.NonEmptyString>;
    }>;
    readonly category: Schema.Literal<"environment">;
}>;
export declare const MemoryOperationsSchema: Schema.Struct<{
    readonly name: Schema.String;
    readonly title: Schema.String;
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
    readonly status: Schema.Literals<readonly ["draft", "active", "superseded", "obsolete"]>;
    readonly scope: Schema.$Array<Schema.String>;
    readonly labels: Schema.$Array<Schema.String>;
    readonly confidence: Schema.Literals<readonly ["low", "medium", "high", "verified"]>;
    readonly assertions: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly id: Schema.String;
        readonly subject: Schema.String;
        readonly predicate: Schema.String;
        readonly object: Schema.Union<readonly [Schema.Struct<{
            readonly kind: Schema.Literal<"reference">;
            readonly reference: Schema.String;
        }>, Schema.Struct<{
            readonly kind: Schema.Literal<"literal">;
            readonly value: Schema.Union<readonly [Schema.String, Schema.Number, Schema.Boolean]>;
            readonly datatype: Schema.optionalKey<Schema.String>;
            readonly language: Schema.optionalKey<Schema.String>;
            readonly unit: Schema.optionalKey<Schema.String>;
        }>, Schema.Struct<{
            readonly kind: Schema.Literal<"unknown">;
        }>, Schema.Struct<{
            readonly kind: Schema.Literal<"none">;
        }>]>;
        readonly annotation: Schema.optionalKey<Schema.Struct<{
            readonly origin: Schema.optionalKey<Schema.Literals<readonly ["authored", "imported", "inferred"]>>;
            readonly reviewState: Schema.optionalKey<Schema.Literals<readonly ["proposed", "accepted", "disputed", "superseded", "retracted"]>>;
            readonly qualifiers: Schema.optionalKey<Schema.$Array<Schema.Struct<{
                readonly predicate: Schema.String;
                readonly value: Schema.Union<readonly [Schema.Struct<{
                    readonly kind: Schema.Literal<"reference">;
                    readonly reference: Schema.String;
                }>, Schema.Struct<{
                    readonly kind: Schema.Literal<"literal">;
                    readonly value: Schema.Union<readonly [Schema.String, Schema.Number, Schema.Boolean]>;
                    readonly datatype: Schema.optionalKey<Schema.String>;
                    readonly language: Schema.optionalKey<Schema.String>;
                    readonly unit: Schema.optionalKey<Schema.String>;
                }>, Schema.Struct<{
                    readonly kind: Schema.Literal<"unknown">;
                }>, Schema.Struct<{
                    readonly kind: Schema.Literal<"none">;
                }>]>;
            }>>>;
            readonly evidence: Schema.optionalKey<Schema.$Array<Schema.Struct<{
                readonly reference: Schema.String;
                readonly locator: Schema.optionalKey<Schema.String>;
                readonly checksum: Schema.optionalKey<Schema.String>;
            }>>>;
            readonly validFrom: Schema.optionalKey<Schema.String>;
            readonly validUntil: Schema.optionalKey<Schema.String>;
            readonly recordedAt: Schema.optionalKey<Schema.String>;
            readonly attributedTo: Schema.optionalKey<Schema.String>;
            readonly derivedFrom: Schema.optionalKey<Schema.$Array<Schema.String>>;
            readonly rule: Schema.optionalKey<Schema.Struct<{
                readonly id: Schema.String;
                readonly version: Schema.String;
            }>>;
            readonly reason: Schema.optionalKey<Schema.String>;
        }>>;
    }>>>;
    readonly reviewAfter: Schema.optionalKey<Schema.Union<readonly [Schema.Literal<"">, Schema.String]>>;
    readonly relations: Schema.Struct<{
        readonly buildsOn: Schema.$Array<Schema.NonEmptyString>;
        readonly supersedes: Schema.$Array<Schema.NonEmptyString>;
        readonly contradicts: Schema.$Array<Schema.NonEmptyString>;
        readonly relatedTo: Schema.$Array<Schema.NonEmptyString>;
        readonly implements: Schema.$Array<Schema.NonEmptyString>;
        readonly constrains: Schema.$Array<Schema.NonEmptyString>;
        readonly motivatedBy: Schema.$Array<Schema.NonEmptyString>;
        readonly validatedBy: Schema.$Array<Schema.NonEmptyString>;
    }>;
    readonly category: Schema.Literal<"operations">;
}>;
export declare const MemoryTestingSchema: Schema.Struct<{
    readonly name: Schema.String;
    readonly title: Schema.String;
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
    readonly status: Schema.Literals<readonly ["draft", "active", "superseded", "obsolete"]>;
    readonly scope: Schema.$Array<Schema.String>;
    readonly labels: Schema.$Array<Schema.String>;
    readonly confidence: Schema.Literals<readonly ["low", "medium", "high", "verified"]>;
    readonly assertions: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly id: Schema.String;
        readonly subject: Schema.String;
        readonly predicate: Schema.String;
        readonly object: Schema.Union<readonly [Schema.Struct<{
            readonly kind: Schema.Literal<"reference">;
            readonly reference: Schema.String;
        }>, Schema.Struct<{
            readonly kind: Schema.Literal<"literal">;
            readonly value: Schema.Union<readonly [Schema.String, Schema.Number, Schema.Boolean]>;
            readonly datatype: Schema.optionalKey<Schema.String>;
            readonly language: Schema.optionalKey<Schema.String>;
            readonly unit: Schema.optionalKey<Schema.String>;
        }>, Schema.Struct<{
            readonly kind: Schema.Literal<"unknown">;
        }>, Schema.Struct<{
            readonly kind: Schema.Literal<"none">;
        }>]>;
        readonly annotation: Schema.optionalKey<Schema.Struct<{
            readonly origin: Schema.optionalKey<Schema.Literals<readonly ["authored", "imported", "inferred"]>>;
            readonly reviewState: Schema.optionalKey<Schema.Literals<readonly ["proposed", "accepted", "disputed", "superseded", "retracted"]>>;
            readonly qualifiers: Schema.optionalKey<Schema.$Array<Schema.Struct<{
                readonly predicate: Schema.String;
                readonly value: Schema.Union<readonly [Schema.Struct<{
                    readonly kind: Schema.Literal<"reference">;
                    readonly reference: Schema.String;
                }>, Schema.Struct<{
                    readonly kind: Schema.Literal<"literal">;
                    readonly value: Schema.Union<readonly [Schema.String, Schema.Number, Schema.Boolean]>;
                    readonly datatype: Schema.optionalKey<Schema.String>;
                    readonly language: Schema.optionalKey<Schema.String>;
                    readonly unit: Schema.optionalKey<Schema.String>;
                }>, Schema.Struct<{
                    readonly kind: Schema.Literal<"unknown">;
                }>, Schema.Struct<{
                    readonly kind: Schema.Literal<"none">;
                }>]>;
            }>>>;
            readonly evidence: Schema.optionalKey<Schema.$Array<Schema.Struct<{
                readonly reference: Schema.String;
                readonly locator: Schema.optionalKey<Schema.String>;
                readonly checksum: Schema.optionalKey<Schema.String>;
            }>>>;
            readonly validFrom: Schema.optionalKey<Schema.String>;
            readonly validUntil: Schema.optionalKey<Schema.String>;
            readonly recordedAt: Schema.optionalKey<Schema.String>;
            readonly attributedTo: Schema.optionalKey<Schema.String>;
            readonly derivedFrom: Schema.optionalKey<Schema.$Array<Schema.String>>;
            readonly rule: Schema.optionalKey<Schema.Struct<{
                readonly id: Schema.String;
                readonly version: Schema.String;
            }>>;
            readonly reason: Schema.optionalKey<Schema.String>;
        }>>;
    }>>>;
    readonly reviewAfter: Schema.optionalKey<Schema.Union<readonly [Schema.Literal<"">, Schema.String]>>;
    readonly relations: Schema.Struct<{
        readonly buildsOn: Schema.$Array<Schema.NonEmptyString>;
        readonly supersedes: Schema.$Array<Schema.NonEmptyString>;
        readonly contradicts: Schema.$Array<Schema.NonEmptyString>;
        readonly relatedTo: Schema.$Array<Schema.NonEmptyString>;
        readonly implements: Schema.$Array<Schema.NonEmptyString>;
        readonly constrains: Schema.$Array<Schema.NonEmptyString>;
        readonly motivatedBy: Schema.$Array<Schema.NonEmptyString>;
        readonly validatedBy: Schema.$Array<Schema.NonEmptyString>;
    }>;
    readonly category: Schema.Literal<"testing">;
}>;
export declare const MemorySecuritySchema: Schema.Struct<{
    readonly name: Schema.String;
    readonly title: Schema.String;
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
    readonly status: Schema.Literals<readonly ["draft", "active", "superseded", "obsolete"]>;
    readonly scope: Schema.$Array<Schema.String>;
    readonly labels: Schema.$Array<Schema.String>;
    readonly confidence: Schema.Literals<readonly ["low", "medium", "high", "verified"]>;
    readonly assertions: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly id: Schema.String;
        readonly subject: Schema.String;
        readonly predicate: Schema.String;
        readonly object: Schema.Union<readonly [Schema.Struct<{
            readonly kind: Schema.Literal<"reference">;
            readonly reference: Schema.String;
        }>, Schema.Struct<{
            readonly kind: Schema.Literal<"literal">;
            readonly value: Schema.Union<readonly [Schema.String, Schema.Number, Schema.Boolean]>;
            readonly datatype: Schema.optionalKey<Schema.String>;
            readonly language: Schema.optionalKey<Schema.String>;
            readonly unit: Schema.optionalKey<Schema.String>;
        }>, Schema.Struct<{
            readonly kind: Schema.Literal<"unknown">;
        }>, Schema.Struct<{
            readonly kind: Schema.Literal<"none">;
        }>]>;
        readonly annotation: Schema.optionalKey<Schema.Struct<{
            readonly origin: Schema.optionalKey<Schema.Literals<readonly ["authored", "imported", "inferred"]>>;
            readonly reviewState: Schema.optionalKey<Schema.Literals<readonly ["proposed", "accepted", "disputed", "superseded", "retracted"]>>;
            readonly qualifiers: Schema.optionalKey<Schema.$Array<Schema.Struct<{
                readonly predicate: Schema.String;
                readonly value: Schema.Union<readonly [Schema.Struct<{
                    readonly kind: Schema.Literal<"reference">;
                    readonly reference: Schema.String;
                }>, Schema.Struct<{
                    readonly kind: Schema.Literal<"literal">;
                    readonly value: Schema.Union<readonly [Schema.String, Schema.Number, Schema.Boolean]>;
                    readonly datatype: Schema.optionalKey<Schema.String>;
                    readonly language: Schema.optionalKey<Schema.String>;
                    readonly unit: Schema.optionalKey<Schema.String>;
                }>, Schema.Struct<{
                    readonly kind: Schema.Literal<"unknown">;
                }>, Schema.Struct<{
                    readonly kind: Schema.Literal<"none">;
                }>]>;
            }>>>;
            readonly evidence: Schema.optionalKey<Schema.$Array<Schema.Struct<{
                readonly reference: Schema.String;
                readonly locator: Schema.optionalKey<Schema.String>;
                readonly checksum: Schema.optionalKey<Schema.String>;
            }>>>;
            readonly validFrom: Schema.optionalKey<Schema.String>;
            readonly validUntil: Schema.optionalKey<Schema.String>;
            readonly recordedAt: Schema.optionalKey<Schema.String>;
            readonly attributedTo: Schema.optionalKey<Schema.String>;
            readonly derivedFrom: Schema.optionalKey<Schema.$Array<Schema.String>>;
            readonly rule: Schema.optionalKey<Schema.Struct<{
                readonly id: Schema.String;
                readonly version: Schema.String;
            }>>;
            readonly reason: Schema.optionalKey<Schema.String>;
        }>>;
    }>>>;
    readonly reviewAfter: Schema.optionalKey<Schema.Union<readonly [Schema.Literal<"">, Schema.String]>>;
    readonly relations: Schema.Struct<{
        readonly buildsOn: Schema.$Array<Schema.NonEmptyString>;
        readonly supersedes: Schema.$Array<Schema.NonEmptyString>;
        readonly contradicts: Schema.$Array<Schema.NonEmptyString>;
        readonly relatedTo: Schema.$Array<Schema.NonEmptyString>;
        readonly implements: Schema.$Array<Schema.NonEmptyString>;
        readonly constrains: Schema.$Array<Schema.NonEmptyString>;
        readonly motivatedBy: Schema.$Array<Schema.NonEmptyString>;
        readonly validatedBy: Schema.$Array<Schema.NonEmptyString>;
    }>;
    readonly category: Schema.Literal<"security">;
}>;
export declare const MemoryInvestigationSchema: Schema.Struct<{
    readonly name: Schema.String;
    readonly title: Schema.String;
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
    readonly status: Schema.Literals<readonly ["draft", "active", "superseded", "obsolete"]>;
    readonly scope: Schema.$Array<Schema.String>;
    readonly labels: Schema.$Array<Schema.String>;
    readonly confidence: Schema.Literals<readonly ["low", "medium", "high", "verified"]>;
    readonly assertions: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly id: Schema.String;
        readonly subject: Schema.String;
        readonly predicate: Schema.String;
        readonly object: Schema.Union<readonly [Schema.Struct<{
            readonly kind: Schema.Literal<"reference">;
            readonly reference: Schema.String;
        }>, Schema.Struct<{
            readonly kind: Schema.Literal<"literal">;
            readonly value: Schema.Union<readonly [Schema.String, Schema.Number, Schema.Boolean]>;
            readonly datatype: Schema.optionalKey<Schema.String>;
            readonly language: Schema.optionalKey<Schema.String>;
            readonly unit: Schema.optionalKey<Schema.String>;
        }>, Schema.Struct<{
            readonly kind: Schema.Literal<"unknown">;
        }>, Schema.Struct<{
            readonly kind: Schema.Literal<"none">;
        }>]>;
        readonly annotation: Schema.optionalKey<Schema.Struct<{
            readonly origin: Schema.optionalKey<Schema.Literals<readonly ["authored", "imported", "inferred"]>>;
            readonly reviewState: Schema.optionalKey<Schema.Literals<readonly ["proposed", "accepted", "disputed", "superseded", "retracted"]>>;
            readonly qualifiers: Schema.optionalKey<Schema.$Array<Schema.Struct<{
                readonly predicate: Schema.String;
                readonly value: Schema.Union<readonly [Schema.Struct<{
                    readonly kind: Schema.Literal<"reference">;
                    readonly reference: Schema.String;
                }>, Schema.Struct<{
                    readonly kind: Schema.Literal<"literal">;
                    readonly value: Schema.Union<readonly [Schema.String, Schema.Number, Schema.Boolean]>;
                    readonly datatype: Schema.optionalKey<Schema.String>;
                    readonly language: Schema.optionalKey<Schema.String>;
                    readonly unit: Schema.optionalKey<Schema.String>;
                }>, Schema.Struct<{
                    readonly kind: Schema.Literal<"unknown">;
                }>, Schema.Struct<{
                    readonly kind: Schema.Literal<"none">;
                }>]>;
            }>>>;
            readonly evidence: Schema.optionalKey<Schema.$Array<Schema.Struct<{
                readonly reference: Schema.String;
                readonly locator: Schema.optionalKey<Schema.String>;
                readonly checksum: Schema.optionalKey<Schema.String>;
            }>>>;
            readonly validFrom: Schema.optionalKey<Schema.String>;
            readonly validUntil: Schema.optionalKey<Schema.String>;
            readonly recordedAt: Schema.optionalKey<Schema.String>;
            readonly attributedTo: Schema.optionalKey<Schema.String>;
            readonly derivedFrom: Schema.optionalKey<Schema.$Array<Schema.String>>;
            readonly rule: Schema.optionalKey<Schema.Struct<{
                readonly id: Schema.String;
                readonly version: Schema.String;
            }>>;
            readonly reason: Schema.optionalKey<Schema.String>;
        }>>;
    }>>>;
    readonly reviewAfter: Schema.optionalKey<Schema.Union<readonly [Schema.Literal<"">, Schema.String]>>;
    readonly relations: Schema.Struct<{
        readonly buildsOn: Schema.$Array<Schema.NonEmptyString>;
        readonly supersedes: Schema.$Array<Schema.NonEmptyString>;
        readonly contradicts: Schema.$Array<Schema.NonEmptyString>;
        readonly relatedTo: Schema.$Array<Schema.NonEmptyString>;
        readonly implements: Schema.$Array<Schema.NonEmptyString>;
        readonly constrains: Schema.$Array<Schema.NonEmptyString>;
        readonly motivatedBy: Schema.$Array<Schema.NonEmptyString>;
        readonly validatedBy: Schema.$Array<Schema.NonEmptyString>;
    }>;
    readonly category: Schema.Literal<"investigations">;
}>;
export declare const memoryCategorySchemas: {
    readonly lessons: Schema.Struct<{
        readonly name: Schema.String;
        readonly title: Schema.String;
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
        readonly status: Schema.Literals<readonly ["draft", "active", "superseded", "obsolete"]>;
        readonly scope: Schema.$Array<Schema.String>;
        readonly labels: Schema.$Array<Schema.String>;
        readonly confidence: Schema.Literals<readonly ["low", "medium", "high", "verified"]>;
        readonly assertions: Schema.optionalKey<Schema.$Array<Schema.Struct<{
            readonly id: Schema.String;
            readonly subject: Schema.String;
            readonly predicate: Schema.String;
            readonly object: Schema.Union<readonly [Schema.Struct<{
                readonly kind: Schema.Literal<"reference">;
                readonly reference: Schema.String;
            }>, Schema.Struct<{
                readonly kind: Schema.Literal<"literal">;
                readonly value: Schema.Union<readonly [Schema.String, Schema.Number, Schema.Boolean]>;
                readonly datatype: Schema.optionalKey<Schema.String>;
                readonly language: Schema.optionalKey<Schema.String>;
                readonly unit: Schema.optionalKey<Schema.String>;
            }>, Schema.Struct<{
                readonly kind: Schema.Literal<"unknown">;
            }>, Schema.Struct<{
                readonly kind: Schema.Literal<"none">;
            }>]>;
            readonly annotation: Schema.optionalKey<Schema.Struct<{
                readonly origin: Schema.optionalKey<Schema.Literals<readonly ["authored", "imported", "inferred"]>>;
                readonly reviewState: Schema.optionalKey<Schema.Literals<readonly ["proposed", "accepted", "disputed", "superseded", "retracted"]>>;
                readonly qualifiers: Schema.optionalKey<Schema.$Array<Schema.Struct<{
                    readonly predicate: Schema.String;
                    readonly value: Schema.Union<readonly [Schema.Struct<{
                        readonly kind: Schema.Literal<"reference">;
                        readonly reference: Schema.String;
                    }>, Schema.Struct<{
                        readonly kind: Schema.Literal<"literal">;
                        readonly value: Schema.Union<readonly [Schema.String, Schema.Number, Schema.Boolean]>;
                        readonly datatype: Schema.optionalKey<Schema.String>;
                        readonly language: Schema.optionalKey<Schema.String>;
                        readonly unit: Schema.optionalKey<Schema.String>;
                    }>, Schema.Struct<{
                        readonly kind: Schema.Literal<"unknown">;
                    }>, Schema.Struct<{
                        readonly kind: Schema.Literal<"none">;
                    }>]>;
                }>>>;
                readonly evidence: Schema.optionalKey<Schema.$Array<Schema.Struct<{
                    readonly reference: Schema.String;
                    readonly locator: Schema.optionalKey<Schema.String>;
                    readonly checksum: Schema.optionalKey<Schema.String>;
                }>>>;
                readonly validFrom: Schema.optionalKey<Schema.String>;
                readonly validUntil: Schema.optionalKey<Schema.String>;
                readonly recordedAt: Schema.optionalKey<Schema.String>;
                readonly attributedTo: Schema.optionalKey<Schema.String>;
                readonly derivedFrom: Schema.optionalKey<Schema.$Array<Schema.String>>;
                readonly rule: Schema.optionalKey<Schema.Struct<{
                    readonly id: Schema.String;
                    readonly version: Schema.String;
                }>>;
                readonly reason: Schema.optionalKey<Schema.String>;
            }>>;
        }>>>;
        readonly reviewAfter: Schema.optionalKey<Schema.Union<readonly [Schema.Literal<"">, Schema.String]>>;
        readonly relations: Schema.Struct<{
            readonly buildsOn: Schema.$Array<Schema.NonEmptyString>;
            readonly supersedes: Schema.$Array<Schema.NonEmptyString>;
            readonly contradicts: Schema.$Array<Schema.NonEmptyString>;
            readonly relatedTo: Schema.$Array<Schema.NonEmptyString>;
            readonly implements: Schema.$Array<Schema.NonEmptyString>;
            readonly constrains: Schema.$Array<Schema.NonEmptyString>;
            readonly motivatedBy: Schema.$Array<Schema.NonEmptyString>;
            readonly validatedBy: Schema.$Array<Schema.NonEmptyString>;
        }>;
        readonly category: Schema.Literal<"lessons">;
    }>;
    readonly approaches: Schema.Struct<{
        readonly name: Schema.String;
        readonly title: Schema.String;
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
        readonly status: Schema.Literals<readonly ["draft", "active", "superseded", "obsolete"]>;
        readonly scope: Schema.$Array<Schema.String>;
        readonly labels: Schema.$Array<Schema.String>;
        readonly confidence: Schema.Literals<readonly ["low", "medium", "high", "verified"]>;
        readonly assertions: Schema.optionalKey<Schema.$Array<Schema.Struct<{
            readonly id: Schema.String;
            readonly subject: Schema.String;
            readonly predicate: Schema.String;
            readonly object: Schema.Union<readonly [Schema.Struct<{
                readonly kind: Schema.Literal<"reference">;
                readonly reference: Schema.String;
            }>, Schema.Struct<{
                readonly kind: Schema.Literal<"literal">;
                readonly value: Schema.Union<readonly [Schema.String, Schema.Number, Schema.Boolean]>;
                readonly datatype: Schema.optionalKey<Schema.String>;
                readonly language: Schema.optionalKey<Schema.String>;
                readonly unit: Schema.optionalKey<Schema.String>;
            }>, Schema.Struct<{
                readonly kind: Schema.Literal<"unknown">;
            }>, Schema.Struct<{
                readonly kind: Schema.Literal<"none">;
            }>]>;
            readonly annotation: Schema.optionalKey<Schema.Struct<{
                readonly origin: Schema.optionalKey<Schema.Literals<readonly ["authored", "imported", "inferred"]>>;
                readonly reviewState: Schema.optionalKey<Schema.Literals<readonly ["proposed", "accepted", "disputed", "superseded", "retracted"]>>;
                readonly qualifiers: Schema.optionalKey<Schema.$Array<Schema.Struct<{
                    readonly predicate: Schema.String;
                    readonly value: Schema.Union<readonly [Schema.Struct<{
                        readonly kind: Schema.Literal<"reference">;
                        readonly reference: Schema.String;
                    }>, Schema.Struct<{
                        readonly kind: Schema.Literal<"literal">;
                        readonly value: Schema.Union<readonly [Schema.String, Schema.Number, Schema.Boolean]>;
                        readonly datatype: Schema.optionalKey<Schema.String>;
                        readonly language: Schema.optionalKey<Schema.String>;
                        readonly unit: Schema.optionalKey<Schema.String>;
                    }>, Schema.Struct<{
                        readonly kind: Schema.Literal<"unknown">;
                    }>, Schema.Struct<{
                        readonly kind: Schema.Literal<"none">;
                    }>]>;
                }>>>;
                readonly evidence: Schema.optionalKey<Schema.$Array<Schema.Struct<{
                    readonly reference: Schema.String;
                    readonly locator: Schema.optionalKey<Schema.String>;
                    readonly checksum: Schema.optionalKey<Schema.String>;
                }>>>;
                readonly validFrom: Schema.optionalKey<Schema.String>;
                readonly validUntil: Schema.optionalKey<Schema.String>;
                readonly recordedAt: Schema.optionalKey<Schema.String>;
                readonly attributedTo: Schema.optionalKey<Schema.String>;
                readonly derivedFrom: Schema.optionalKey<Schema.$Array<Schema.String>>;
                readonly rule: Schema.optionalKey<Schema.Struct<{
                    readonly id: Schema.String;
                    readonly version: Schema.String;
                }>>;
                readonly reason: Schema.optionalKey<Schema.String>;
            }>>;
        }>>>;
        readonly reviewAfter: Schema.optionalKey<Schema.Union<readonly [Schema.Literal<"">, Schema.String]>>;
        readonly relations: Schema.Struct<{
            readonly buildsOn: Schema.$Array<Schema.NonEmptyString>;
            readonly supersedes: Schema.$Array<Schema.NonEmptyString>;
            readonly contradicts: Schema.$Array<Schema.NonEmptyString>;
            readonly relatedTo: Schema.$Array<Schema.NonEmptyString>;
            readonly implements: Schema.$Array<Schema.NonEmptyString>;
            readonly constrains: Schema.$Array<Schema.NonEmptyString>;
            readonly motivatedBy: Schema.$Array<Schema.NonEmptyString>;
            readonly validatedBy: Schema.$Array<Schema.NonEmptyString>;
        }>;
        readonly category: Schema.Literal<"approaches">;
    }>;
    readonly rules: Schema.Struct<{
        readonly name: Schema.String;
        readonly title: Schema.String;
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
        readonly status: Schema.Literals<readonly ["draft", "active", "superseded", "obsolete"]>;
        readonly scope: Schema.$Array<Schema.String>;
        readonly labels: Schema.$Array<Schema.String>;
        readonly confidence: Schema.Literals<readonly ["low", "medium", "high", "verified"]>;
        readonly assertions: Schema.optionalKey<Schema.$Array<Schema.Struct<{
            readonly id: Schema.String;
            readonly subject: Schema.String;
            readonly predicate: Schema.String;
            readonly object: Schema.Union<readonly [Schema.Struct<{
                readonly kind: Schema.Literal<"reference">;
                readonly reference: Schema.String;
            }>, Schema.Struct<{
                readonly kind: Schema.Literal<"literal">;
                readonly value: Schema.Union<readonly [Schema.String, Schema.Number, Schema.Boolean]>;
                readonly datatype: Schema.optionalKey<Schema.String>;
                readonly language: Schema.optionalKey<Schema.String>;
                readonly unit: Schema.optionalKey<Schema.String>;
            }>, Schema.Struct<{
                readonly kind: Schema.Literal<"unknown">;
            }>, Schema.Struct<{
                readonly kind: Schema.Literal<"none">;
            }>]>;
            readonly annotation: Schema.optionalKey<Schema.Struct<{
                readonly origin: Schema.optionalKey<Schema.Literals<readonly ["authored", "imported", "inferred"]>>;
                readonly reviewState: Schema.optionalKey<Schema.Literals<readonly ["proposed", "accepted", "disputed", "superseded", "retracted"]>>;
                readonly qualifiers: Schema.optionalKey<Schema.$Array<Schema.Struct<{
                    readonly predicate: Schema.String;
                    readonly value: Schema.Union<readonly [Schema.Struct<{
                        readonly kind: Schema.Literal<"reference">;
                        readonly reference: Schema.String;
                    }>, Schema.Struct<{
                        readonly kind: Schema.Literal<"literal">;
                        readonly value: Schema.Union<readonly [Schema.String, Schema.Number, Schema.Boolean]>;
                        readonly datatype: Schema.optionalKey<Schema.String>;
                        readonly language: Schema.optionalKey<Schema.String>;
                        readonly unit: Schema.optionalKey<Schema.String>;
                    }>, Schema.Struct<{
                        readonly kind: Schema.Literal<"unknown">;
                    }>, Schema.Struct<{
                        readonly kind: Schema.Literal<"none">;
                    }>]>;
                }>>>;
                readonly evidence: Schema.optionalKey<Schema.$Array<Schema.Struct<{
                    readonly reference: Schema.String;
                    readonly locator: Schema.optionalKey<Schema.String>;
                    readonly checksum: Schema.optionalKey<Schema.String>;
                }>>>;
                readonly validFrom: Schema.optionalKey<Schema.String>;
                readonly validUntil: Schema.optionalKey<Schema.String>;
                readonly recordedAt: Schema.optionalKey<Schema.String>;
                readonly attributedTo: Schema.optionalKey<Schema.String>;
                readonly derivedFrom: Schema.optionalKey<Schema.$Array<Schema.String>>;
                readonly rule: Schema.optionalKey<Schema.Struct<{
                    readonly id: Schema.String;
                    readonly version: Schema.String;
                }>>;
                readonly reason: Schema.optionalKey<Schema.String>;
            }>>;
        }>>>;
        readonly reviewAfter: Schema.optionalKey<Schema.Union<readonly [Schema.Literal<"">, Schema.String]>>;
        readonly relations: Schema.Struct<{
            readonly buildsOn: Schema.$Array<Schema.NonEmptyString>;
            readonly supersedes: Schema.$Array<Schema.NonEmptyString>;
            readonly contradicts: Schema.$Array<Schema.NonEmptyString>;
            readonly relatedTo: Schema.$Array<Schema.NonEmptyString>;
            readonly implements: Schema.$Array<Schema.NonEmptyString>;
            readonly constrains: Schema.$Array<Schema.NonEmptyString>;
            readonly motivatedBy: Schema.$Array<Schema.NonEmptyString>;
            readonly validatedBy: Schema.$Array<Schema.NonEmptyString>;
        }>;
        readonly category: Schema.Literal<"rules">;
    }>;
    readonly architecture: Schema.Struct<{
        readonly name: Schema.String;
        readonly title: Schema.String;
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
        readonly status: Schema.Literals<readonly ["draft", "active", "superseded", "obsolete"]>;
        readonly scope: Schema.$Array<Schema.String>;
        readonly labels: Schema.$Array<Schema.String>;
        readonly confidence: Schema.Literals<readonly ["low", "medium", "high", "verified"]>;
        readonly assertions: Schema.optionalKey<Schema.$Array<Schema.Struct<{
            readonly id: Schema.String;
            readonly subject: Schema.String;
            readonly predicate: Schema.String;
            readonly object: Schema.Union<readonly [Schema.Struct<{
                readonly kind: Schema.Literal<"reference">;
                readonly reference: Schema.String;
            }>, Schema.Struct<{
                readonly kind: Schema.Literal<"literal">;
                readonly value: Schema.Union<readonly [Schema.String, Schema.Number, Schema.Boolean]>;
                readonly datatype: Schema.optionalKey<Schema.String>;
                readonly language: Schema.optionalKey<Schema.String>;
                readonly unit: Schema.optionalKey<Schema.String>;
            }>, Schema.Struct<{
                readonly kind: Schema.Literal<"unknown">;
            }>, Schema.Struct<{
                readonly kind: Schema.Literal<"none">;
            }>]>;
            readonly annotation: Schema.optionalKey<Schema.Struct<{
                readonly origin: Schema.optionalKey<Schema.Literals<readonly ["authored", "imported", "inferred"]>>;
                readonly reviewState: Schema.optionalKey<Schema.Literals<readonly ["proposed", "accepted", "disputed", "superseded", "retracted"]>>;
                readonly qualifiers: Schema.optionalKey<Schema.$Array<Schema.Struct<{
                    readonly predicate: Schema.String;
                    readonly value: Schema.Union<readonly [Schema.Struct<{
                        readonly kind: Schema.Literal<"reference">;
                        readonly reference: Schema.String;
                    }>, Schema.Struct<{
                        readonly kind: Schema.Literal<"literal">;
                        readonly value: Schema.Union<readonly [Schema.String, Schema.Number, Schema.Boolean]>;
                        readonly datatype: Schema.optionalKey<Schema.String>;
                        readonly language: Schema.optionalKey<Schema.String>;
                        readonly unit: Schema.optionalKey<Schema.String>;
                    }>, Schema.Struct<{
                        readonly kind: Schema.Literal<"unknown">;
                    }>, Schema.Struct<{
                        readonly kind: Schema.Literal<"none">;
                    }>]>;
                }>>>;
                readonly evidence: Schema.optionalKey<Schema.$Array<Schema.Struct<{
                    readonly reference: Schema.String;
                    readonly locator: Schema.optionalKey<Schema.String>;
                    readonly checksum: Schema.optionalKey<Schema.String>;
                }>>>;
                readonly validFrom: Schema.optionalKey<Schema.String>;
                readonly validUntil: Schema.optionalKey<Schema.String>;
                readonly recordedAt: Schema.optionalKey<Schema.String>;
                readonly attributedTo: Schema.optionalKey<Schema.String>;
                readonly derivedFrom: Schema.optionalKey<Schema.$Array<Schema.String>>;
                readonly rule: Schema.optionalKey<Schema.Struct<{
                    readonly id: Schema.String;
                    readonly version: Schema.String;
                }>>;
                readonly reason: Schema.optionalKey<Schema.String>;
            }>>;
        }>>>;
        readonly reviewAfter: Schema.optionalKey<Schema.Union<readonly [Schema.Literal<"">, Schema.String]>>;
        readonly relations: Schema.Struct<{
            readonly buildsOn: Schema.$Array<Schema.NonEmptyString>;
            readonly supersedes: Schema.$Array<Schema.NonEmptyString>;
            readonly contradicts: Schema.$Array<Schema.NonEmptyString>;
            readonly relatedTo: Schema.$Array<Schema.NonEmptyString>;
            readonly implements: Schema.$Array<Schema.NonEmptyString>;
            readonly constrains: Schema.$Array<Schema.NonEmptyString>;
            readonly motivatedBy: Schema.$Array<Schema.NonEmptyString>;
            readonly validatedBy: Schema.$Array<Schema.NonEmptyString>;
        }>;
        readonly category: Schema.Literal<"architecture">;
    }>;
    readonly decisions: Schema.Struct<{
        readonly name: Schema.String;
        readonly title: Schema.String;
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
        readonly status: Schema.Literals<readonly ["draft", "active", "superseded", "obsolete"]>;
        readonly scope: Schema.$Array<Schema.String>;
        readonly labels: Schema.$Array<Schema.String>;
        readonly confidence: Schema.Literals<readonly ["low", "medium", "high", "verified"]>;
        readonly assertions: Schema.optionalKey<Schema.$Array<Schema.Struct<{
            readonly id: Schema.String;
            readonly subject: Schema.String;
            readonly predicate: Schema.String;
            readonly object: Schema.Union<readonly [Schema.Struct<{
                readonly kind: Schema.Literal<"reference">;
                readonly reference: Schema.String;
            }>, Schema.Struct<{
                readonly kind: Schema.Literal<"literal">;
                readonly value: Schema.Union<readonly [Schema.String, Schema.Number, Schema.Boolean]>;
                readonly datatype: Schema.optionalKey<Schema.String>;
                readonly language: Schema.optionalKey<Schema.String>;
                readonly unit: Schema.optionalKey<Schema.String>;
            }>, Schema.Struct<{
                readonly kind: Schema.Literal<"unknown">;
            }>, Schema.Struct<{
                readonly kind: Schema.Literal<"none">;
            }>]>;
            readonly annotation: Schema.optionalKey<Schema.Struct<{
                readonly origin: Schema.optionalKey<Schema.Literals<readonly ["authored", "imported", "inferred"]>>;
                readonly reviewState: Schema.optionalKey<Schema.Literals<readonly ["proposed", "accepted", "disputed", "superseded", "retracted"]>>;
                readonly qualifiers: Schema.optionalKey<Schema.$Array<Schema.Struct<{
                    readonly predicate: Schema.String;
                    readonly value: Schema.Union<readonly [Schema.Struct<{
                        readonly kind: Schema.Literal<"reference">;
                        readonly reference: Schema.String;
                    }>, Schema.Struct<{
                        readonly kind: Schema.Literal<"literal">;
                        readonly value: Schema.Union<readonly [Schema.String, Schema.Number, Schema.Boolean]>;
                        readonly datatype: Schema.optionalKey<Schema.String>;
                        readonly language: Schema.optionalKey<Schema.String>;
                        readonly unit: Schema.optionalKey<Schema.String>;
                    }>, Schema.Struct<{
                        readonly kind: Schema.Literal<"unknown">;
                    }>, Schema.Struct<{
                        readonly kind: Schema.Literal<"none">;
                    }>]>;
                }>>>;
                readonly evidence: Schema.optionalKey<Schema.$Array<Schema.Struct<{
                    readonly reference: Schema.String;
                    readonly locator: Schema.optionalKey<Schema.String>;
                    readonly checksum: Schema.optionalKey<Schema.String>;
                }>>>;
                readonly validFrom: Schema.optionalKey<Schema.String>;
                readonly validUntil: Schema.optionalKey<Schema.String>;
                readonly recordedAt: Schema.optionalKey<Schema.String>;
                readonly attributedTo: Schema.optionalKey<Schema.String>;
                readonly derivedFrom: Schema.optionalKey<Schema.$Array<Schema.String>>;
                readonly rule: Schema.optionalKey<Schema.Struct<{
                    readonly id: Schema.String;
                    readonly version: Schema.String;
                }>>;
                readonly reason: Schema.optionalKey<Schema.String>;
            }>>;
        }>>>;
        readonly reviewAfter: Schema.optionalKey<Schema.Union<readonly [Schema.Literal<"">, Schema.String]>>;
        readonly relations: Schema.Struct<{
            readonly buildsOn: Schema.$Array<Schema.NonEmptyString>;
            readonly supersedes: Schema.$Array<Schema.NonEmptyString>;
            readonly contradicts: Schema.$Array<Schema.NonEmptyString>;
            readonly relatedTo: Schema.$Array<Schema.NonEmptyString>;
            readonly implements: Schema.$Array<Schema.NonEmptyString>;
            readonly constrains: Schema.$Array<Schema.NonEmptyString>;
            readonly motivatedBy: Schema.$Array<Schema.NonEmptyString>;
            readonly validatedBy: Schema.$Array<Schema.NonEmptyString>;
        }>;
        readonly category: Schema.Literal<"decisions">;
    }>;
    readonly interfaces: Schema.Struct<{
        readonly name: Schema.String;
        readonly title: Schema.String;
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
        readonly status: Schema.Literals<readonly ["draft", "active", "superseded", "obsolete"]>;
        readonly scope: Schema.$Array<Schema.String>;
        readonly labels: Schema.$Array<Schema.String>;
        readonly confidence: Schema.Literals<readonly ["low", "medium", "high", "verified"]>;
        readonly assertions: Schema.optionalKey<Schema.$Array<Schema.Struct<{
            readonly id: Schema.String;
            readonly subject: Schema.String;
            readonly predicate: Schema.String;
            readonly object: Schema.Union<readonly [Schema.Struct<{
                readonly kind: Schema.Literal<"reference">;
                readonly reference: Schema.String;
            }>, Schema.Struct<{
                readonly kind: Schema.Literal<"literal">;
                readonly value: Schema.Union<readonly [Schema.String, Schema.Number, Schema.Boolean]>;
                readonly datatype: Schema.optionalKey<Schema.String>;
                readonly language: Schema.optionalKey<Schema.String>;
                readonly unit: Schema.optionalKey<Schema.String>;
            }>, Schema.Struct<{
                readonly kind: Schema.Literal<"unknown">;
            }>, Schema.Struct<{
                readonly kind: Schema.Literal<"none">;
            }>]>;
            readonly annotation: Schema.optionalKey<Schema.Struct<{
                readonly origin: Schema.optionalKey<Schema.Literals<readonly ["authored", "imported", "inferred"]>>;
                readonly reviewState: Schema.optionalKey<Schema.Literals<readonly ["proposed", "accepted", "disputed", "superseded", "retracted"]>>;
                readonly qualifiers: Schema.optionalKey<Schema.$Array<Schema.Struct<{
                    readonly predicate: Schema.String;
                    readonly value: Schema.Union<readonly [Schema.Struct<{
                        readonly kind: Schema.Literal<"reference">;
                        readonly reference: Schema.String;
                    }>, Schema.Struct<{
                        readonly kind: Schema.Literal<"literal">;
                        readonly value: Schema.Union<readonly [Schema.String, Schema.Number, Schema.Boolean]>;
                        readonly datatype: Schema.optionalKey<Schema.String>;
                        readonly language: Schema.optionalKey<Schema.String>;
                        readonly unit: Schema.optionalKey<Schema.String>;
                    }>, Schema.Struct<{
                        readonly kind: Schema.Literal<"unknown">;
                    }>, Schema.Struct<{
                        readonly kind: Schema.Literal<"none">;
                    }>]>;
                }>>>;
                readonly evidence: Schema.optionalKey<Schema.$Array<Schema.Struct<{
                    readonly reference: Schema.String;
                    readonly locator: Schema.optionalKey<Schema.String>;
                    readonly checksum: Schema.optionalKey<Schema.String>;
                }>>>;
                readonly validFrom: Schema.optionalKey<Schema.String>;
                readonly validUntil: Schema.optionalKey<Schema.String>;
                readonly recordedAt: Schema.optionalKey<Schema.String>;
                readonly attributedTo: Schema.optionalKey<Schema.String>;
                readonly derivedFrom: Schema.optionalKey<Schema.$Array<Schema.String>>;
                readonly rule: Schema.optionalKey<Schema.Struct<{
                    readonly id: Schema.String;
                    readonly version: Schema.String;
                }>>;
                readonly reason: Schema.optionalKey<Schema.String>;
            }>>;
        }>>>;
        readonly reviewAfter: Schema.optionalKey<Schema.Union<readonly [Schema.Literal<"">, Schema.String]>>;
        readonly relations: Schema.Struct<{
            readonly buildsOn: Schema.$Array<Schema.NonEmptyString>;
            readonly supersedes: Schema.$Array<Schema.NonEmptyString>;
            readonly contradicts: Schema.$Array<Schema.NonEmptyString>;
            readonly relatedTo: Schema.$Array<Schema.NonEmptyString>;
            readonly implements: Schema.$Array<Schema.NonEmptyString>;
            readonly constrains: Schema.$Array<Schema.NonEmptyString>;
            readonly motivatedBy: Schema.$Array<Schema.NonEmptyString>;
            readonly validatedBy: Schema.$Array<Schema.NonEmptyString>;
        }>;
        readonly category: Schema.Literal<"interfaces">;
    }>;
    readonly domain: Schema.Struct<{
        readonly name: Schema.String;
        readonly title: Schema.String;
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
        readonly status: Schema.Literals<readonly ["draft", "active", "superseded", "obsolete"]>;
        readonly scope: Schema.$Array<Schema.String>;
        readonly labels: Schema.$Array<Schema.String>;
        readonly confidence: Schema.Literals<readonly ["low", "medium", "high", "verified"]>;
        readonly assertions: Schema.optionalKey<Schema.$Array<Schema.Struct<{
            readonly id: Schema.String;
            readonly subject: Schema.String;
            readonly predicate: Schema.String;
            readonly object: Schema.Union<readonly [Schema.Struct<{
                readonly kind: Schema.Literal<"reference">;
                readonly reference: Schema.String;
            }>, Schema.Struct<{
                readonly kind: Schema.Literal<"literal">;
                readonly value: Schema.Union<readonly [Schema.String, Schema.Number, Schema.Boolean]>;
                readonly datatype: Schema.optionalKey<Schema.String>;
                readonly language: Schema.optionalKey<Schema.String>;
                readonly unit: Schema.optionalKey<Schema.String>;
            }>, Schema.Struct<{
                readonly kind: Schema.Literal<"unknown">;
            }>, Schema.Struct<{
                readonly kind: Schema.Literal<"none">;
            }>]>;
            readonly annotation: Schema.optionalKey<Schema.Struct<{
                readonly origin: Schema.optionalKey<Schema.Literals<readonly ["authored", "imported", "inferred"]>>;
                readonly reviewState: Schema.optionalKey<Schema.Literals<readonly ["proposed", "accepted", "disputed", "superseded", "retracted"]>>;
                readonly qualifiers: Schema.optionalKey<Schema.$Array<Schema.Struct<{
                    readonly predicate: Schema.String;
                    readonly value: Schema.Union<readonly [Schema.Struct<{
                        readonly kind: Schema.Literal<"reference">;
                        readonly reference: Schema.String;
                    }>, Schema.Struct<{
                        readonly kind: Schema.Literal<"literal">;
                        readonly value: Schema.Union<readonly [Schema.String, Schema.Number, Schema.Boolean]>;
                        readonly datatype: Schema.optionalKey<Schema.String>;
                        readonly language: Schema.optionalKey<Schema.String>;
                        readonly unit: Schema.optionalKey<Schema.String>;
                    }>, Schema.Struct<{
                        readonly kind: Schema.Literal<"unknown">;
                    }>, Schema.Struct<{
                        readonly kind: Schema.Literal<"none">;
                    }>]>;
                }>>>;
                readonly evidence: Schema.optionalKey<Schema.$Array<Schema.Struct<{
                    readonly reference: Schema.String;
                    readonly locator: Schema.optionalKey<Schema.String>;
                    readonly checksum: Schema.optionalKey<Schema.String>;
                }>>>;
                readonly validFrom: Schema.optionalKey<Schema.String>;
                readonly validUntil: Schema.optionalKey<Schema.String>;
                readonly recordedAt: Schema.optionalKey<Schema.String>;
                readonly attributedTo: Schema.optionalKey<Schema.String>;
                readonly derivedFrom: Schema.optionalKey<Schema.$Array<Schema.String>>;
                readonly rule: Schema.optionalKey<Schema.Struct<{
                    readonly id: Schema.String;
                    readonly version: Schema.String;
                }>>;
                readonly reason: Schema.optionalKey<Schema.String>;
            }>>;
        }>>>;
        readonly reviewAfter: Schema.optionalKey<Schema.Union<readonly [Schema.Literal<"">, Schema.String]>>;
        readonly relations: Schema.Struct<{
            readonly buildsOn: Schema.$Array<Schema.NonEmptyString>;
            readonly supersedes: Schema.$Array<Schema.NonEmptyString>;
            readonly contradicts: Schema.$Array<Schema.NonEmptyString>;
            readonly relatedTo: Schema.$Array<Schema.NonEmptyString>;
            readonly implements: Schema.$Array<Schema.NonEmptyString>;
            readonly constrains: Schema.$Array<Schema.NonEmptyString>;
            readonly motivatedBy: Schema.$Array<Schema.NonEmptyString>;
            readonly validatedBy: Schema.$Array<Schema.NonEmptyString>;
        }>;
        readonly category: Schema.Literal<"domain">;
    }>;
    readonly environment: Schema.Struct<{
        readonly name: Schema.String;
        readonly title: Schema.String;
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
        readonly status: Schema.Literals<readonly ["draft", "active", "superseded", "obsolete"]>;
        readonly scope: Schema.$Array<Schema.String>;
        readonly labels: Schema.$Array<Schema.String>;
        readonly confidence: Schema.Literals<readonly ["low", "medium", "high", "verified"]>;
        readonly assertions: Schema.optionalKey<Schema.$Array<Schema.Struct<{
            readonly id: Schema.String;
            readonly subject: Schema.String;
            readonly predicate: Schema.String;
            readonly object: Schema.Union<readonly [Schema.Struct<{
                readonly kind: Schema.Literal<"reference">;
                readonly reference: Schema.String;
            }>, Schema.Struct<{
                readonly kind: Schema.Literal<"literal">;
                readonly value: Schema.Union<readonly [Schema.String, Schema.Number, Schema.Boolean]>;
                readonly datatype: Schema.optionalKey<Schema.String>;
                readonly language: Schema.optionalKey<Schema.String>;
                readonly unit: Schema.optionalKey<Schema.String>;
            }>, Schema.Struct<{
                readonly kind: Schema.Literal<"unknown">;
            }>, Schema.Struct<{
                readonly kind: Schema.Literal<"none">;
            }>]>;
            readonly annotation: Schema.optionalKey<Schema.Struct<{
                readonly origin: Schema.optionalKey<Schema.Literals<readonly ["authored", "imported", "inferred"]>>;
                readonly reviewState: Schema.optionalKey<Schema.Literals<readonly ["proposed", "accepted", "disputed", "superseded", "retracted"]>>;
                readonly qualifiers: Schema.optionalKey<Schema.$Array<Schema.Struct<{
                    readonly predicate: Schema.String;
                    readonly value: Schema.Union<readonly [Schema.Struct<{
                        readonly kind: Schema.Literal<"reference">;
                        readonly reference: Schema.String;
                    }>, Schema.Struct<{
                        readonly kind: Schema.Literal<"literal">;
                        readonly value: Schema.Union<readonly [Schema.String, Schema.Number, Schema.Boolean]>;
                        readonly datatype: Schema.optionalKey<Schema.String>;
                        readonly language: Schema.optionalKey<Schema.String>;
                        readonly unit: Schema.optionalKey<Schema.String>;
                    }>, Schema.Struct<{
                        readonly kind: Schema.Literal<"unknown">;
                    }>, Schema.Struct<{
                        readonly kind: Schema.Literal<"none">;
                    }>]>;
                }>>>;
                readonly evidence: Schema.optionalKey<Schema.$Array<Schema.Struct<{
                    readonly reference: Schema.String;
                    readonly locator: Schema.optionalKey<Schema.String>;
                    readonly checksum: Schema.optionalKey<Schema.String>;
                }>>>;
                readonly validFrom: Schema.optionalKey<Schema.String>;
                readonly validUntil: Schema.optionalKey<Schema.String>;
                readonly recordedAt: Schema.optionalKey<Schema.String>;
                readonly attributedTo: Schema.optionalKey<Schema.String>;
                readonly derivedFrom: Schema.optionalKey<Schema.$Array<Schema.String>>;
                readonly rule: Schema.optionalKey<Schema.Struct<{
                    readonly id: Schema.String;
                    readonly version: Schema.String;
                }>>;
                readonly reason: Schema.optionalKey<Schema.String>;
            }>>;
        }>>>;
        readonly reviewAfter: Schema.optionalKey<Schema.Union<readonly [Schema.Literal<"">, Schema.String]>>;
        readonly relations: Schema.Struct<{
            readonly buildsOn: Schema.$Array<Schema.NonEmptyString>;
            readonly supersedes: Schema.$Array<Schema.NonEmptyString>;
            readonly contradicts: Schema.$Array<Schema.NonEmptyString>;
            readonly relatedTo: Schema.$Array<Schema.NonEmptyString>;
            readonly implements: Schema.$Array<Schema.NonEmptyString>;
            readonly constrains: Schema.$Array<Schema.NonEmptyString>;
            readonly motivatedBy: Schema.$Array<Schema.NonEmptyString>;
            readonly validatedBy: Schema.$Array<Schema.NonEmptyString>;
        }>;
        readonly category: Schema.Literal<"environment">;
    }>;
    readonly operations: Schema.Struct<{
        readonly name: Schema.String;
        readonly title: Schema.String;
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
        readonly status: Schema.Literals<readonly ["draft", "active", "superseded", "obsolete"]>;
        readonly scope: Schema.$Array<Schema.String>;
        readonly labels: Schema.$Array<Schema.String>;
        readonly confidence: Schema.Literals<readonly ["low", "medium", "high", "verified"]>;
        readonly assertions: Schema.optionalKey<Schema.$Array<Schema.Struct<{
            readonly id: Schema.String;
            readonly subject: Schema.String;
            readonly predicate: Schema.String;
            readonly object: Schema.Union<readonly [Schema.Struct<{
                readonly kind: Schema.Literal<"reference">;
                readonly reference: Schema.String;
            }>, Schema.Struct<{
                readonly kind: Schema.Literal<"literal">;
                readonly value: Schema.Union<readonly [Schema.String, Schema.Number, Schema.Boolean]>;
                readonly datatype: Schema.optionalKey<Schema.String>;
                readonly language: Schema.optionalKey<Schema.String>;
                readonly unit: Schema.optionalKey<Schema.String>;
            }>, Schema.Struct<{
                readonly kind: Schema.Literal<"unknown">;
            }>, Schema.Struct<{
                readonly kind: Schema.Literal<"none">;
            }>]>;
            readonly annotation: Schema.optionalKey<Schema.Struct<{
                readonly origin: Schema.optionalKey<Schema.Literals<readonly ["authored", "imported", "inferred"]>>;
                readonly reviewState: Schema.optionalKey<Schema.Literals<readonly ["proposed", "accepted", "disputed", "superseded", "retracted"]>>;
                readonly qualifiers: Schema.optionalKey<Schema.$Array<Schema.Struct<{
                    readonly predicate: Schema.String;
                    readonly value: Schema.Union<readonly [Schema.Struct<{
                        readonly kind: Schema.Literal<"reference">;
                        readonly reference: Schema.String;
                    }>, Schema.Struct<{
                        readonly kind: Schema.Literal<"literal">;
                        readonly value: Schema.Union<readonly [Schema.String, Schema.Number, Schema.Boolean]>;
                        readonly datatype: Schema.optionalKey<Schema.String>;
                        readonly language: Schema.optionalKey<Schema.String>;
                        readonly unit: Schema.optionalKey<Schema.String>;
                    }>, Schema.Struct<{
                        readonly kind: Schema.Literal<"unknown">;
                    }>, Schema.Struct<{
                        readonly kind: Schema.Literal<"none">;
                    }>]>;
                }>>>;
                readonly evidence: Schema.optionalKey<Schema.$Array<Schema.Struct<{
                    readonly reference: Schema.String;
                    readonly locator: Schema.optionalKey<Schema.String>;
                    readonly checksum: Schema.optionalKey<Schema.String>;
                }>>>;
                readonly validFrom: Schema.optionalKey<Schema.String>;
                readonly validUntil: Schema.optionalKey<Schema.String>;
                readonly recordedAt: Schema.optionalKey<Schema.String>;
                readonly attributedTo: Schema.optionalKey<Schema.String>;
                readonly derivedFrom: Schema.optionalKey<Schema.$Array<Schema.String>>;
                readonly rule: Schema.optionalKey<Schema.Struct<{
                    readonly id: Schema.String;
                    readonly version: Schema.String;
                }>>;
                readonly reason: Schema.optionalKey<Schema.String>;
            }>>;
        }>>>;
        readonly reviewAfter: Schema.optionalKey<Schema.Union<readonly [Schema.Literal<"">, Schema.String]>>;
        readonly relations: Schema.Struct<{
            readonly buildsOn: Schema.$Array<Schema.NonEmptyString>;
            readonly supersedes: Schema.$Array<Schema.NonEmptyString>;
            readonly contradicts: Schema.$Array<Schema.NonEmptyString>;
            readonly relatedTo: Schema.$Array<Schema.NonEmptyString>;
            readonly implements: Schema.$Array<Schema.NonEmptyString>;
            readonly constrains: Schema.$Array<Schema.NonEmptyString>;
            readonly motivatedBy: Schema.$Array<Schema.NonEmptyString>;
            readonly validatedBy: Schema.$Array<Schema.NonEmptyString>;
        }>;
        readonly category: Schema.Literal<"operations">;
    }>;
    readonly testing: Schema.Struct<{
        readonly name: Schema.String;
        readonly title: Schema.String;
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
        readonly status: Schema.Literals<readonly ["draft", "active", "superseded", "obsolete"]>;
        readonly scope: Schema.$Array<Schema.String>;
        readonly labels: Schema.$Array<Schema.String>;
        readonly confidence: Schema.Literals<readonly ["low", "medium", "high", "verified"]>;
        readonly assertions: Schema.optionalKey<Schema.$Array<Schema.Struct<{
            readonly id: Schema.String;
            readonly subject: Schema.String;
            readonly predicate: Schema.String;
            readonly object: Schema.Union<readonly [Schema.Struct<{
                readonly kind: Schema.Literal<"reference">;
                readonly reference: Schema.String;
            }>, Schema.Struct<{
                readonly kind: Schema.Literal<"literal">;
                readonly value: Schema.Union<readonly [Schema.String, Schema.Number, Schema.Boolean]>;
                readonly datatype: Schema.optionalKey<Schema.String>;
                readonly language: Schema.optionalKey<Schema.String>;
                readonly unit: Schema.optionalKey<Schema.String>;
            }>, Schema.Struct<{
                readonly kind: Schema.Literal<"unknown">;
            }>, Schema.Struct<{
                readonly kind: Schema.Literal<"none">;
            }>]>;
            readonly annotation: Schema.optionalKey<Schema.Struct<{
                readonly origin: Schema.optionalKey<Schema.Literals<readonly ["authored", "imported", "inferred"]>>;
                readonly reviewState: Schema.optionalKey<Schema.Literals<readonly ["proposed", "accepted", "disputed", "superseded", "retracted"]>>;
                readonly qualifiers: Schema.optionalKey<Schema.$Array<Schema.Struct<{
                    readonly predicate: Schema.String;
                    readonly value: Schema.Union<readonly [Schema.Struct<{
                        readonly kind: Schema.Literal<"reference">;
                        readonly reference: Schema.String;
                    }>, Schema.Struct<{
                        readonly kind: Schema.Literal<"literal">;
                        readonly value: Schema.Union<readonly [Schema.String, Schema.Number, Schema.Boolean]>;
                        readonly datatype: Schema.optionalKey<Schema.String>;
                        readonly language: Schema.optionalKey<Schema.String>;
                        readonly unit: Schema.optionalKey<Schema.String>;
                    }>, Schema.Struct<{
                        readonly kind: Schema.Literal<"unknown">;
                    }>, Schema.Struct<{
                        readonly kind: Schema.Literal<"none">;
                    }>]>;
                }>>>;
                readonly evidence: Schema.optionalKey<Schema.$Array<Schema.Struct<{
                    readonly reference: Schema.String;
                    readonly locator: Schema.optionalKey<Schema.String>;
                    readonly checksum: Schema.optionalKey<Schema.String>;
                }>>>;
                readonly validFrom: Schema.optionalKey<Schema.String>;
                readonly validUntil: Schema.optionalKey<Schema.String>;
                readonly recordedAt: Schema.optionalKey<Schema.String>;
                readonly attributedTo: Schema.optionalKey<Schema.String>;
                readonly derivedFrom: Schema.optionalKey<Schema.$Array<Schema.String>>;
                readonly rule: Schema.optionalKey<Schema.Struct<{
                    readonly id: Schema.String;
                    readonly version: Schema.String;
                }>>;
                readonly reason: Schema.optionalKey<Schema.String>;
            }>>;
        }>>>;
        readonly reviewAfter: Schema.optionalKey<Schema.Union<readonly [Schema.Literal<"">, Schema.String]>>;
        readonly relations: Schema.Struct<{
            readonly buildsOn: Schema.$Array<Schema.NonEmptyString>;
            readonly supersedes: Schema.$Array<Schema.NonEmptyString>;
            readonly contradicts: Schema.$Array<Schema.NonEmptyString>;
            readonly relatedTo: Schema.$Array<Schema.NonEmptyString>;
            readonly implements: Schema.$Array<Schema.NonEmptyString>;
            readonly constrains: Schema.$Array<Schema.NonEmptyString>;
            readonly motivatedBy: Schema.$Array<Schema.NonEmptyString>;
            readonly validatedBy: Schema.$Array<Schema.NonEmptyString>;
        }>;
        readonly category: Schema.Literal<"testing">;
    }>;
    readonly security: Schema.Struct<{
        readonly name: Schema.String;
        readonly title: Schema.String;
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
        readonly status: Schema.Literals<readonly ["draft", "active", "superseded", "obsolete"]>;
        readonly scope: Schema.$Array<Schema.String>;
        readonly labels: Schema.$Array<Schema.String>;
        readonly confidence: Schema.Literals<readonly ["low", "medium", "high", "verified"]>;
        readonly assertions: Schema.optionalKey<Schema.$Array<Schema.Struct<{
            readonly id: Schema.String;
            readonly subject: Schema.String;
            readonly predicate: Schema.String;
            readonly object: Schema.Union<readonly [Schema.Struct<{
                readonly kind: Schema.Literal<"reference">;
                readonly reference: Schema.String;
            }>, Schema.Struct<{
                readonly kind: Schema.Literal<"literal">;
                readonly value: Schema.Union<readonly [Schema.String, Schema.Number, Schema.Boolean]>;
                readonly datatype: Schema.optionalKey<Schema.String>;
                readonly language: Schema.optionalKey<Schema.String>;
                readonly unit: Schema.optionalKey<Schema.String>;
            }>, Schema.Struct<{
                readonly kind: Schema.Literal<"unknown">;
            }>, Schema.Struct<{
                readonly kind: Schema.Literal<"none">;
            }>]>;
            readonly annotation: Schema.optionalKey<Schema.Struct<{
                readonly origin: Schema.optionalKey<Schema.Literals<readonly ["authored", "imported", "inferred"]>>;
                readonly reviewState: Schema.optionalKey<Schema.Literals<readonly ["proposed", "accepted", "disputed", "superseded", "retracted"]>>;
                readonly qualifiers: Schema.optionalKey<Schema.$Array<Schema.Struct<{
                    readonly predicate: Schema.String;
                    readonly value: Schema.Union<readonly [Schema.Struct<{
                        readonly kind: Schema.Literal<"reference">;
                        readonly reference: Schema.String;
                    }>, Schema.Struct<{
                        readonly kind: Schema.Literal<"literal">;
                        readonly value: Schema.Union<readonly [Schema.String, Schema.Number, Schema.Boolean]>;
                        readonly datatype: Schema.optionalKey<Schema.String>;
                        readonly language: Schema.optionalKey<Schema.String>;
                        readonly unit: Schema.optionalKey<Schema.String>;
                    }>, Schema.Struct<{
                        readonly kind: Schema.Literal<"unknown">;
                    }>, Schema.Struct<{
                        readonly kind: Schema.Literal<"none">;
                    }>]>;
                }>>>;
                readonly evidence: Schema.optionalKey<Schema.$Array<Schema.Struct<{
                    readonly reference: Schema.String;
                    readonly locator: Schema.optionalKey<Schema.String>;
                    readonly checksum: Schema.optionalKey<Schema.String>;
                }>>>;
                readonly validFrom: Schema.optionalKey<Schema.String>;
                readonly validUntil: Schema.optionalKey<Schema.String>;
                readonly recordedAt: Schema.optionalKey<Schema.String>;
                readonly attributedTo: Schema.optionalKey<Schema.String>;
                readonly derivedFrom: Schema.optionalKey<Schema.$Array<Schema.String>>;
                readonly rule: Schema.optionalKey<Schema.Struct<{
                    readonly id: Schema.String;
                    readonly version: Schema.String;
                }>>;
                readonly reason: Schema.optionalKey<Schema.String>;
            }>>;
        }>>>;
        readonly reviewAfter: Schema.optionalKey<Schema.Union<readonly [Schema.Literal<"">, Schema.String]>>;
        readonly relations: Schema.Struct<{
            readonly buildsOn: Schema.$Array<Schema.NonEmptyString>;
            readonly supersedes: Schema.$Array<Schema.NonEmptyString>;
            readonly contradicts: Schema.$Array<Schema.NonEmptyString>;
            readonly relatedTo: Schema.$Array<Schema.NonEmptyString>;
            readonly implements: Schema.$Array<Schema.NonEmptyString>;
            readonly constrains: Schema.$Array<Schema.NonEmptyString>;
            readonly motivatedBy: Schema.$Array<Schema.NonEmptyString>;
            readonly validatedBy: Schema.$Array<Schema.NonEmptyString>;
        }>;
        readonly category: Schema.Literal<"security">;
    }>;
    readonly investigations: Schema.Struct<{
        readonly name: Schema.String;
        readonly title: Schema.String;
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
        readonly status: Schema.Literals<readonly ["draft", "active", "superseded", "obsolete"]>;
        readonly scope: Schema.$Array<Schema.String>;
        readonly labels: Schema.$Array<Schema.String>;
        readonly confidence: Schema.Literals<readonly ["low", "medium", "high", "verified"]>;
        readonly assertions: Schema.optionalKey<Schema.$Array<Schema.Struct<{
            readonly id: Schema.String;
            readonly subject: Schema.String;
            readonly predicate: Schema.String;
            readonly object: Schema.Union<readonly [Schema.Struct<{
                readonly kind: Schema.Literal<"reference">;
                readonly reference: Schema.String;
            }>, Schema.Struct<{
                readonly kind: Schema.Literal<"literal">;
                readonly value: Schema.Union<readonly [Schema.String, Schema.Number, Schema.Boolean]>;
                readonly datatype: Schema.optionalKey<Schema.String>;
                readonly language: Schema.optionalKey<Schema.String>;
                readonly unit: Schema.optionalKey<Schema.String>;
            }>, Schema.Struct<{
                readonly kind: Schema.Literal<"unknown">;
            }>, Schema.Struct<{
                readonly kind: Schema.Literal<"none">;
            }>]>;
            readonly annotation: Schema.optionalKey<Schema.Struct<{
                readonly origin: Schema.optionalKey<Schema.Literals<readonly ["authored", "imported", "inferred"]>>;
                readonly reviewState: Schema.optionalKey<Schema.Literals<readonly ["proposed", "accepted", "disputed", "superseded", "retracted"]>>;
                readonly qualifiers: Schema.optionalKey<Schema.$Array<Schema.Struct<{
                    readonly predicate: Schema.String;
                    readonly value: Schema.Union<readonly [Schema.Struct<{
                        readonly kind: Schema.Literal<"reference">;
                        readonly reference: Schema.String;
                    }>, Schema.Struct<{
                        readonly kind: Schema.Literal<"literal">;
                        readonly value: Schema.Union<readonly [Schema.String, Schema.Number, Schema.Boolean]>;
                        readonly datatype: Schema.optionalKey<Schema.String>;
                        readonly language: Schema.optionalKey<Schema.String>;
                        readonly unit: Schema.optionalKey<Schema.String>;
                    }>, Schema.Struct<{
                        readonly kind: Schema.Literal<"unknown">;
                    }>, Schema.Struct<{
                        readonly kind: Schema.Literal<"none">;
                    }>]>;
                }>>>;
                readonly evidence: Schema.optionalKey<Schema.$Array<Schema.Struct<{
                    readonly reference: Schema.String;
                    readonly locator: Schema.optionalKey<Schema.String>;
                    readonly checksum: Schema.optionalKey<Schema.String>;
                }>>>;
                readonly validFrom: Schema.optionalKey<Schema.String>;
                readonly validUntil: Schema.optionalKey<Schema.String>;
                readonly recordedAt: Schema.optionalKey<Schema.String>;
                readonly attributedTo: Schema.optionalKey<Schema.String>;
                readonly derivedFrom: Schema.optionalKey<Schema.$Array<Schema.String>>;
                readonly rule: Schema.optionalKey<Schema.Struct<{
                    readonly id: Schema.String;
                    readonly version: Schema.String;
                }>>;
                readonly reason: Schema.optionalKey<Schema.String>;
            }>>;
        }>>>;
        readonly reviewAfter: Schema.optionalKey<Schema.Union<readonly [Schema.Literal<"">, Schema.String]>>;
        readonly relations: Schema.Struct<{
            readonly buildsOn: Schema.$Array<Schema.NonEmptyString>;
            readonly supersedes: Schema.$Array<Schema.NonEmptyString>;
            readonly contradicts: Schema.$Array<Schema.NonEmptyString>;
            readonly relatedTo: Schema.$Array<Schema.NonEmptyString>;
            readonly implements: Schema.$Array<Schema.NonEmptyString>;
            readonly constrains: Schema.$Array<Schema.NonEmptyString>;
            readonly motivatedBy: Schema.$Array<Schema.NonEmptyString>;
            readonly validatedBy: Schema.$Array<Schema.NonEmptyString>;
        }>;
        readonly category: Schema.Literal<"investigations">;
    }>;
};
export declare const MemorySchema: Schema.Union<(Schema.Struct<{
    readonly name: Schema.String;
    readonly title: Schema.String;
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
    readonly status: Schema.Literals<readonly ["draft", "active", "superseded", "obsolete"]>;
    readonly scope: Schema.$Array<Schema.String>;
    readonly labels: Schema.$Array<Schema.String>;
    readonly confidence: Schema.Literals<readonly ["low", "medium", "high", "verified"]>;
    readonly assertions: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly id: Schema.String;
        readonly subject: Schema.String;
        readonly predicate: Schema.String;
        readonly object: Schema.Union<readonly [Schema.Struct<{
            readonly kind: Schema.Literal<"reference">;
            readonly reference: Schema.String;
        }>, Schema.Struct<{
            readonly kind: Schema.Literal<"literal">;
            readonly value: Schema.Union<readonly [Schema.String, Schema.Number, Schema.Boolean]>;
            readonly datatype: Schema.optionalKey<Schema.String>;
            readonly language: Schema.optionalKey<Schema.String>;
            readonly unit: Schema.optionalKey<Schema.String>;
        }>, Schema.Struct<{
            readonly kind: Schema.Literal<"unknown">;
        }>, Schema.Struct<{
            readonly kind: Schema.Literal<"none">;
        }>]>;
        readonly annotation: Schema.optionalKey<Schema.Struct<{
            readonly origin: Schema.optionalKey<Schema.Literals<readonly ["authored", "imported", "inferred"]>>;
            readonly reviewState: Schema.optionalKey<Schema.Literals<readonly ["proposed", "accepted", "disputed", "superseded", "retracted"]>>;
            readonly qualifiers: Schema.optionalKey<Schema.$Array<Schema.Struct<{
                readonly predicate: Schema.String;
                readonly value: Schema.Union<readonly [Schema.Struct<{
                    readonly kind: Schema.Literal<"reference">;
                    readonly reference: Schema.String;
                }>, Schema.Struct<{
                    readonly kind: Schema.Literal<"literal">;
                    readonly value: Schema.Union<readonly [Schema.String, Schema.Number, Schema.Boolean]>;
                    readonly datatype: Schema.optionalKey<Schema.String>;
                    readonly language: Schema.optionalKey<Schema.String>;
                    readonly unit: Schema.optionalKey<Schema.String>;
                }>, Schema.Struct<{
                    readonly kind: Schema.Literal<"unknown">;
                }>, Schema.Struct<{
                    readonly kind: Schema.Literal<"none">;
                }>]>;
            }>>>;
            readonly evidence: Schema.optionalKey<Schema.$Array<Schema.Struct<{
                readonly reference: Schema.String;
                readonly locator: Schema.optionalKey<Schema.String>;
                readonly checksum: Schema.optionalKey<Schema.String>;
            }>>>;
            readonly validFrom: Schema.optionalKey<Schema.String>;
            readonly validUntil: Schema.optionalKey<Schema.String>;
            readonly recordedAt: Schema.optionalKey<Schema.String>;
            readonly attributedTo: Schema.optionalKey<Schema.String>;
            readonly derivedFrom: Schema.optionalKey<Schema.$Array<Schema.String>>;
            readonly rule: Schema.optionalKey<Schema.Struct<{
                readonly id: Schema.String;
                readonly version: Schema.String;
            }>>;
            readonly reason: Schema.optionalKey<Schema.String>;
        }>>;
    }>>>;
    readonly reviewAfter: Schema.optionalKey<Schema.Union<readonly [Schema.Literal<"">, Schema.String]>>;
    readonly relations: Schema.Struct<{
        readonly buildsOn: Schema.$Array<Schema.NonEmptyString>;
        readonly supersedes: Schema.$Array<Schema.NonEmptyString>;
        readonly contradicts: Schema.$Array<Schema.NonEmptyString>;
        readonly relatedTo: Schema.$Array<Schema.NonEmptyString>;
        readonly implements: Schema.$Array<Schema.NonEmptyString>;
        readonly constrains: Schema.$Array<Schema.NonEmptyString>;
        readonly motivatedBy: Schema.$Array<Schema.NonEmptyString>;
        readonly validatedBy: Schema.$Array<Schema.NonEmptyString>;
    }>;
    readonly category: Schema.Literal<"lessons">;
}> | Schema.Struct<{
    readonly name: Schema.String;
    readonly title: Schema.String;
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
    readonly status: Schema.Literals<readonly ["draft", "active", "superseded", "obsolete"]>;
    readonly scope: Schema.$Array<Schema.String>;
    readonly labels: Schema.$Array<Schema.String>;
    readonly confidence: Schema.Literals<readonly ["low", "medium", "high", "verified"]>;
    readonly assertions: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly id: Schema.String;
        readonly subject: Schema.String;
        readonly predicate: Schema.String;
        readonly object: Schema.Union<readonly [Schema.Struct<{
            readonly kind: Schema.Literal<"reference">;
            readonly reference: Schema.String;
        }>, Schema.Struct<{
            readonly kind: Schema.Literal<"literal">;
            readonly value: Schema.Union<readonly [Schema.String, Schema.Number, Schema.Boolean]>;
            readonly datatype: Schema.optionalKey<Schema.String>;
            readonly language: Schema.optionalKey<Schema.String>;
            readonly unit: Schema.optionalKey<Schema.String>;
        }>, Schema.Struct<{
            readonly kind: Schema.Literal<"unknown">;
        }>, Schema.Struct<{
            readonly kind: Schema.Literal<"none">;
        }>]>;
        readonly annotation: Schema.optionalKey<Schema.Struct<{
            readonly origin: Schema.optionalKey<Schema.Literals<readonly ["authored", "imported", "inferred"]>>;
            readonly reviewState: Schema.optionalKey<Schema.Literals<readonly ["proposed", "accepted", "disputed", "superseded", "retracted"]>>;
            readonly qualifiers: Schema.optionalKey<Schema.$Array<Schema.Struct<{
                readonly predicate: Schema.String;
                readonly value: Schema.Union<readonly [Schema.Struct<{
                    readonly kind: Schema.Literal<"reference">;
                    readonly reference: Schema.String;
                }>, Schema.Struct<{
                    readonly kind: Schema.Literal<"literal">;
                    readonly value: Schema.Union<readonly [Schema.String, Schema.Number, Schema.Boolean]>;
                    readonly datatype: Schema.optionalKey<Schema.String>;
                    readonly language: Schema.optionalKey<Schema.String>;
                    readonly unit: Schema.optionalKey<Schema.String>;
                }>, Schema.Struct<{
                    readonly kind: Schema.Literal<"unknown">;
                }>, Schema.Struct<{
                    readonly kind: Schema.Literal<"none">;
                }>]>;
            }>>>;
            readonly evidence: Schema.optionalKey<Schema.$Array<Schema.Struct<{
                readonly reference: Schema.String;
                readonly locator: Schema.optionalKey<Schema.String>;
                readonly checksum: Schema.optionalKey<Schema.String>;
            }>>>;
            readonly validFrom: Schema.optionalKey<Schema.String>;
            readonly validUntil: Schema.optionalKey<Schema.String>;
            readonly recordedAt: Schema.optionalKey<Schema.String>;
            readonly attributedTo: Schema.optionalKey<Schema.String>;
            readonly derivedFrom: Schema.optionalKey<Schema.$Array<Schema.String>>;
            readonly rule: Schema.optionalKey<Schema.Struct<{
                readonly id: Schema.String;
                readonly version: Schema.String;
            }>>;
            readonly reason: Schema.optionalKey<Schema.String>;
        }>>;
    }>>>;
    readonly reviewAfter: Schema.optionalKey<Schema.Union<readonly [Schema.Literal<"">, Schema.String]>>;
    readonly relations: Schema.Struct<{
        readonly buildsOn: Schema.$Array<Schema.NonEmptyString>;
        readonly supersedes: Schema.$Array<Schema.NonEmptyString>;
        readonly contradicts: Schema.$Array<Schema.NonEmptyString>;
        readonly relatedTo: Schema.$Array<Schema.NonEmptyString>;
        readonly implements: Schema.$Array<Schema.NonEmptyString>;
        readonly constrains: Schema.$Array<Schema.NonEmptyString>;
        readonly motivatedBy: Schema.$Array<Schema.NonEmptyString>;
        readonly validatedBy: Schema.$Array<Schema.NonEmptyString>;
    }>;
    readonly category: Schema.Literal<"approaches">;
}> | Schema.Struct<{
    readonly name: Schema.String;
    readonly title: Schema.String;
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
    readonly status: Schema.Literals<readonly ["draft", "active", "superseded", "obsolete"]>;
    readonly scope: Schema.$Array<Schema.String>;
    readonly labels: Schema.$Array<Schema.String>;
    readonly confidence: Schema.Literals<readonly ["low", "medium", "high", "verified"]>;
    readonly assertions: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly id: Schema.String;
        readonly subject: Schema.String;
        readonly predicate: Schema.String;
        readonly object: Schema.Union<readonly [Schema.Struct<{
            readonly kind: Schema.Literal<"reference">;
            readonly reference: Schema.String;
        }>, Schema.Struct<{
            readonly kind: Schema.Literal<"literal">;
            readonly value: Schema.Union<readonly [Schema.String, Schema.Number, Schema.Boolean]>;
            readonly datatype: Schema.optionalKey<Schema.String>;
            readonly language: Schema.optionalKey<Schema.String>;
            readonly unit: Schema.optionalKey<Schema.String>;
        }>, Schema.Struct<{
            readonly kind: Schema.Literal<"unknown">;
        }>, Schema.Struct<{
            readonly kind: Schema.Literal<"none">;
        }>]>;
        readonly annotation: Schema.optionalKey<Schema.Struct<{
            readonly origin: Schema.optionalKey<Schema.Literals<readonly ["authored", "imported", "inferred"]>>;
            readonly reviewState: Schema.optionalKey<Schema.Literals<readonly ["proposed", "accepted", "disputed", "superseded", "retracted"]>>;
            readonly qualifiers: Schema.optionalKey<Schema.$Array<Schema.Struct<{
                readonly predicate: Schema.String;
                readonly value: Schema.Union<readonly [Schema.Struct<{
                    readonly kind: Schema.Literal<"reference">;
                    readonly reference: Schema.String;
                }>, Schema.Struct<{
                    readonly kind: Schema.Literal<"literal">;
                    readonly value: Schema.Union<readonly [Schema.String, Schema.Number, Schema.Boolean]>;
                    readonly datatype: Schema.optionalKey<Schema.String>;
                    readonly language: Schema.optionalKey<Schema.String>;
                    readonly unit: Schema.optionalKey<Schema.String>;
                }>, Schema.Struct<{
                    readonly kind: Schema.Literal<"unknown">;
                }>, Schema.Struct<{
                    readonly kind: Schema.Literal<"none">;
                }>]>;
            }>>>;
            readonly evidence: Schema.optionalKey<Schema.$Array<Schema.Struct<{
                readonly reference: Schema.String;
                readonly locator: Schema.optionalKey<Schema.String>;
                readonly checksum: Schema.optionalKey<Schema.String>;
            }>>>;
            readonly validFrom: Schema.optionalKey<Schema.String>;
            readonly validUntil: Schema.optionalKey<Schema.String>;
            readonly recordedAt: Schema.optionalKey<Schema.String>;
            readonly attributedTo: Schema.optionalKey<Schema.String>;
            readonly derivedFrom: Schema.optionalKey<Schema.$Array<Schema.String>>;
            readonly rule: Schema.optionalKey<Schema.Struct<{
                readonly id: Schema.String;
                readonly version: Schema.String;
            }>>;
            readonly reason: Schema.optionalKey<Schema.String>;
        }>>;
    }>>>;
    readonly reviewAfter: Schema.optionalKey<Schema.Union<readonly [Schema.Literal<"">, Schema.String]>>;
    readonly relations: Schema.Struct<{
        readonly buildsOn: Schema.$Array<Schema.NonEmptyString>;
        readonly supersedes: Schema.$Array<Schema.NonEmptyString>;
        readonly contradicts: Schema.$Array<Schema.NonEmptyString>;
        readonly relatedTo: Schema.$Array<Schema.NonEmptyString>;
        readonly implements: Schema.$Array<Schema.NonEmptyString>;
        readonly constrains: Schema.$Array<Schema.NonEmptyString>;
        readonly motivatedBy: Schema.$Array<Schema.NonEmptyString>;
        readonly validatedBy: Schema.$Array<Schema.NonEmptyString>;
    }>;
    readonly category: Schema.Literal<"rules">;
}> | Schema.Struct<{
    readonly name: Schema.String;
    readonly title: Schema.String;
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
    readonly status: Schema.Literals<readonly ["draft", "active", "superseded", "obsolete"]>;
    readonly scope: Schema.$Array<Schema.String>;
    readonly labels: Schema.$Array<Schema.String>;
    readonly confidence: Schema.Literals<readonly ["low", "medium", "high", "verified"]>;
    readonly assertions: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly id: Schema.String;
        readonly subject: Schema.String;
        readonly predicate: Schema.String;
        readonly object: Schema.Union<readonly [Schema.Struct<{
            readonly kind: Schema.Literal<"reference">;
            readonly reference: Schema.String;
        }>, Schema.Struct<{
            readonly kind: Schema.Literal<"literal">;
            readonly value: Schema.Union<readonly [Schema.String, Schema.Number, Schema.Boolean]>;
            readonly datatype: Schema.optionalKey<Schema.String>;
            readonly language: Schema.optionalKey<Schema.String>;
            readonly unit: Schema.optionalKey<Schema.String>;
        }>, Schema.Struct<{
            readonly kind: Schema.Literal<"unknown">;
        }>, Schema.Struct<{
            readonly kind: Schema.Literal<"none">;
        }>]>;
        readonly annotation: Schema.optionalKey<Schema.Struct<{
            readonly origin: Schema.optionalKey<Schema.Literals<readonly ["authored", "imported", "inferred"]>>;
            readonly reviewState: Schema.optionalKey<Schema.Literals<readonly ["proposed", "accepted", "disputed", "superseded", "retracted"]>>;
            readonly qualifiers: Schema.optionalKey<Schema.$Array<Schema.Struct<{
                readonly predicate: Schema.String;
                readonly value: Schema.Union<readonly [Schema.Struct<{
                    readonly kind: Schema.Literal<"reference">;
                    readonly reference: Schema.String;
                }>, Schema.Struct<{
                    readonly kind: Schema.Literal<"literal">;
                    readonly value: Schema.Union<readonly [Schema.String, Schema.Number, Schema.Boolean]>;
                    readonly datatype: Schema.optionalKey<Schema.String>;
                    readonly language: Schema.optionalKey<Schema.String>;
                    readonly unit: Schema.optionalKey<Schema.String>;
                }>, Schema.Struct<{
                    readonly kind: Schema.Literal<"unknown">;
                }>, Schema.Struct<{
                    readonly kind: Schema.Literal<"none">;
                }>]>;
            }>>>;
            readonly evidence: Schema.optionalKey<Schema.$Array<Schema.Struct<{
                readonly reference: Schema.String;
                readonly locator: Schema.optionalKey<Schema.String>;
                readonly checksum: Schema.optionalKey<Schema.String>;
            }>>>;
            readonly validFrom: Schema.optionalKey<Schema.String>;
            readonly validUntil: Schema.optionalKey<Schema.String>;
            readonly recordedAt: Schema.optionalKey<Schema.String>;
            readonly attributedTo: Schema.optionalKey<Schema.String>;
            readonly derivedFrom: Schema.optionalKey<Schema.$Array<Schema.String>>;
            readonly rule: Schema.optionalKey<Schema.Struct<{
                readonly id: Schema.String;
                readonly version: Schema.String;
            }>>;
            readonly reason: Schema.optionalKey<Schema.String>;
        }>>;
    }>>>;
    readonly reviewAfter: Schema.optionalKey<Schema.Union<readonly [Schema.Literal<"">, Schema.String]>>;
    readonly relations: Schema.Struct<{
        readonly buildsOn: Schema.$Array<Schema.NonEmptyString>;
        readonly supersedes: Schema.$Array<Schema.NonEmptyString>;
        readonly contradicts: Schema.$Array<Schema.NonEmptyString>;
        readonly relatedTo: Schema.$Array<Schema.NonEmptyString>;
        readonly implements: Schema.$Array<Schema.NonEmptyString>;
        readonly constrains: Schema.$Array<Schema.NonEmptyString>;
        readonly motivatedBy: Schema.$Array<Schema.NonEmptyString>;
        readonly validatedBy: Schema.$Array<Schema.NonEmptyString>;
    }>;
    readonly category: Schema.Literal<"architecture">;
}> | Schema.Struct<{
    readonly name: Schema.String;
    readonly title: Schema.String;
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
    readonly status: Schema.Literals<readonly ["draft", "active", "superseded", "obsolete"]>;
    readonly scope: Schema.$Array<Schema.String>;
    readonly labels: Schema.$Array<Schema.String>;
    readonly confidence: Schema.Literals<readonly ["low", "medium", "high", "verified"]>;
    readonly assertions: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly id: Schema.String;
        readonly subject: Schema.String;
        readonly predicate: Schema.String;
        readonly object: Schema.Union<readonly [Schema.Struct<{
            readonly kind: Schema.Literal<"reference">;
            readonly reference: Schema.String;
        }>, Schema.Struct<{
            readonly kind: Schema.Literal<"literal">;
            readonly value: Schema.Union<readonly [Schema.String, Schema.Number, Schema.Boolean]>;
            readonly datatype: Schema.optionalKey<Schema.String>;
            readonly language: Schema.optionalKey<Schema.String>;
            readonly unit: Schema.optionalKey<Schema.String>;
        }>, Schema.Struct<{
            readonly kind: Schema.Literal<"unknown">;
        }>, Schema.Struct<{
            readonly kind: Schema.Literal<"none">;
        }>]>;
        readonly annotation: Schema.optionalKey<Schema.Struct<{
            readonly origin: Schema.optionalKey<Schema.Literals<readonly ["authored", "imported", "inferred"]>>;
            readonly reviewState: Schema.optionalKey<Schema.Literals<readonly ["proposed", "accepted", "disputed", "superseded", "retracted"]>>;
            readonly qualifiers: Schema.optionalKey<Schema.$Array<Schema.Struct<{
                readonly predicate: Schema.String;
                readonly value: Schema.Union<readonly [Schema.Struct<{
                    readonly kind: Schema.Literal<"reference">;
                    readonly reference: Schema.String;
                }>, Schema.Struct<{
                    readonly kind: Schema.Literal<"literal">;
                    readonly value: Schema.Union<readonly [Schema.String, Schema.Number, Schema.Boolean]>;
                    readonly datatype: Schema.optionalKey<Schema.String>;
                    readonly language: Schema.optionalKey<Schema.String>;
                    readonly unit: Schema.optionalKey<Schema.String>;
                }>, Schema.Struct<{
                    readonly kind: Schema.Literal<"unknown">;
                }>, Schema.Struct<{
                    readonly kind: Schema.Literal<"none">;
                }>]>;
            }>>>;
            readonly evidence: Schema.optionalKey<Schema.$Array<Schema.Struct<{
                readonly reference: Schema.String;
                readonly locator: Schema.optionalKey<Schema.String>;
                readonly checksum: Schema.optionalKey<Schema.String>;
            }>>>;
            readonly validFrom: Schema.optionalKey<Schema.String>;
            readonly validUntil: Schema.optionalKey<Schema.String>;
            readonly recordedAt: Schema.optionalKey<Schema.String>;
            readonly attributedTo: Schema.optionalKey<Schema.String>;
            readonly derivedFrom: Schema.optionalKey<Schema.$Array<Schema.String>>;
            readonly rule: Schema.optionalKey<Schema.Struct<{
                readonly id: Schema.String;
                readonly version: Schema.String;
            }>>;
            readonly reason: Schema.optionalKey<Schema.String>;
        }>>;
    }>>>;
    readonly reviewAfter: Schema.optionalKey<Schema.Union<readonly [Schema.Literal<"">, Schema.String]>>;
    readonly relations: Schema.Struct<{
        readonly buildsOn: Schema.$Array<Schema.NonEmptyString>;
        readonly supersedes: Schema.$Array<Schema.NonEmptyString>;
        readonly contradicts: Schema.$Array<Schema.NonEmptyString>;
        readonly relatedTo: Schema.$Array<Schema.NonEmptyString>;
        readonly implements: Schema.$Array<Schema.NonEmptyString>;
        readonly constrains: Schema.$Array<Schema.NonEmptyString>;
        readonly motivatedBy: Schema.$Array<Schema.NonEmptyString>;
        readonly validatedBy: Schema.$Array<Schema.NonEmptyString>;
    }>;
    readonly category: Schema.Literal<"decisions">;
}> | Schema.Struct<{
    readonly name: Schema.String;
    readonly title: Schema.String;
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
    readonly status: Schema.Literals<readonly ["draft", "active", "superseded", "obsolete"]>;
    readonly scope: Schema.$Array<Schema.String>;
    readonly labels: Schema.$Array<Schema.String>;
    readonly confidence: Schema.Literals<readonly ["low", "medium", "high", "verified"]>;
    readonly assertions: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly id: Schema.String;
        readonly subject: Schema.String;
        readonly predicate: Schema.String;
        readonly object: Schema.Union<readonly [Schema.Struct<{
            readonly kind: Schema.Literal<"reference">;
            readonly reference: Schema.String;
        }>, Schema.Struct<{
            readonly kind: Schema.Literal<"literal">;
            readonly value: Schema.Union<readonly [Schema.String, Schema.Number, Schema.Boolean]>;
            readonly datatype: Schema.optionalKey<Schema.String>;
            readonly language: Schema.optionalKey<Schema.String>;
            readonly unit: Schema.optionalKey<Schema.String>;
        }>, Schema.Struct<{
            readonly kind: Schema.Literal<"unknown">;
        }>, Schema.Struct<{
            readonly kind: Schema.Literal<"none">;
        }>]>;
        readonly annotation: Schema.optionalKey<Schema.Struct<{
            readonly origin: Schema.optionalKey<Schema.Literals<readonly ["authored", "imported", "inferred"]>>;
            readonly reviewState: Schema.optionalKey<Schema.Literals<readonly ["proposed", "accepted", "disputed", "superseded", "retracted"]>>;
            readonly qualifiers: Schema.optionalKey<Schema.$Array<Schema.Struct<{
                readonly predicate: Schema.String;
                readonly value: Schema.Union<readonly [Schema.Struct<{
                    readonly kind: Schema.Literal<"reference">;
                    readonly reference: Schema.String;
                }>, Schema.Struct<{
                    readonly kind: Schema.Literal<"literal">;
                    readonly value: Schema.Union<readonly [Schema.String, Schema.Number, Schema.Boolean]>;
                    readonly datatype: Schema.optionalKey<Schema.String>;
                    readonly language: Schema.optionalKey<Schema.String>;
                    readonly unit: Schema.optionalKey<Schema.String>;
                }>, Schema.Struct<{
                    readonly kind: Schema.Literal<"unknown">;
                }>, Schema.Struct<{
                    readonly kind: Schema.Literal<"none">;
                }>]>;
            }>>>;
            readonly evidence: Schema.optionalKey<Schema.$Array<Schema.Struct<{
                readonly reference: Schema.String;
                readonly locator: Schema.optionalKey<Schema.String>;
                readonly checksum: Schema.optionalKey<Schema.String>;
            }>>>;
            readonly validFrom: Schema.optionalKey<Schema.String>;
            readonly validUntil: Schema.optionalKey<Schema.String>;
            readonly recordedAt: Schema.optionalKey<Schema.String>;
            readonly attributedTo: Schema.optionalKey<Schema.String>;
            readonly derivedFrom: Schema.optionalKey<Schema.$Array<Schema.String>>;
            readonly rule: Schema.optionalKey<Schema.Struct<{
                readonly id: Schema.String;
                readonly version: Schema.String;
            }>>;
            readonly reason: Schema.optionalKey<Schema.String>;
        }>>;
    }>>>;
    readonly reviewAfter: Schema.optionalKey<Schema.Union<readonly [Schema.Literal<"">, Schema.String]>>;
    readonly relations: Schema.Struct<{
        readonly buildsOn: Schema.$Array<Schema.NonEmptyString>;
        readonly supersedes: Schema.$Array<Schema.NonEmptyString>;
        readonly contradicts: Schema.$Array<Schema.NonEmptyString>;
        readonly relatedTo: Schema.$Array<Schema.NonEmptyString>;
        readonly implements: Schema.$Array<Schema.NonEmptyString>;
        readonly constrains: Schema.$Array<Schema.NonEmptyString>;
        readonly motivatedBy: Schema.$Array<Schema.NonEmptyString>;
        readonly validatedBy: Schema.$Array<Schema.NonEmptyString>;
    }>;
    readonly category: Schema.Literal<"interfaces">;
}> | Schema.Struct<{
    readonly name: Schema.String;
    readonly title: Schema.String;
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
    readonly status: Schema.Literals<readonly ["draft", "active", "superseded", "obsolete"]>;
    readonly scope: Schema.$Array<Schema.String>;
    readonly labels: Schema.$Array<Schema.String>;
    readonly confidence: Schema.Literals<readonly ["low", "medium", "high", "verified"]>;
    readonly assertions: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly id: Schema.String;
        readonly subject: Schema.String;
        readonly predicate: Schema.String;
        readonly object: Schema.Union<readonly [Schema.Struct<{
            readonly kind: Schema.Literal<"reference">;
            readonly reference: Schema.String;
        }>, Schema.Struct<{
            readonly kind: Schema.Literal<"literal">;
            readonly value: Schema.Union<readonly [Schema.String, Schema.Number, Schema.Boolean]>;
            readonly datatype: Schema.optionalKey<Schema.String>;
            readonly language: Schema.optionalKey<Schema.String>;
            readonly unit: Schema.optionalKey<Schema.String>;
        }>, Schema.Struct<{
            readonly kind: Schema.Literal<"unknown">;
        }>, Schema.Struct<{
            readonly kind: Schema.Literal<"none">;
        }>]>;
        readonly annotation: Schema.optionalKey<Schema.Struct<{
            readonly origin: Schema.optionalKey<Schema.Literals<readonly ["authored", "imported", "inferred"]>>;
            readonly reviewState: Schema.optionalKey<Schema.Literals<readonly ["proposed", "accepted", "disputed", "superseded", "retracted"]>>;
            readonly qualifiers: Schema.optionalKey<Schema.$Array<Schema.Struct<{
                readonly predicate: Schema.String;
                readonly value: Schema.Union<readonly [Schema.Struct<{
                    readonly kind: Schema.Literal<"reference">;
                    readonly reference: Schema.String;
                }>, Schema.Struct<{
                    readonly kind: Schema.Literal<"literal">;
                    readonly value: Schema.Union<readonly [Schema.String, Schema.Number, Schema.Boolean]>;
                    readonly datatype: Schema.optionalKey<Schema.String>;
                    readonly language: Schema.optionalKey<Schema.String>;
                    readonly unit: Schema.optionalKey<Schema.String>;
                }>, Schema.Struct<{
                    readonly kind: Schema.Literal<"unknown">;
                }>, Schema.Struct<{
                    readonly kind: Schema.Literal<"none">;
                }>]>;
            }>>>;
            readonly evidence: Schema.optionalKey<Schema.$Array<Schema.Struct<{
                readonly reference: Schema.String;
                readonly locator: Schema.optionalKey<Schema.String>;
                readonly checksum: Schema.optionalKey<Schema.String>;
            }>>>;
            readonly validFrom: Schema.optionalKey<Schema.String>;
            readonly validUntil: Schema.optionalKey<Schema.String>;
            readonly recordedAt: Schema.optionalKey<Schema.String>;
            readonly attributedTo: Schema.optionalKey<Schema.String>;
            readonly derivedFrom: Schema.optionalKey<Schema.$Array<Schema.String>>;
            readonly rule: Schema.optionalKey<Schema.Struct<{
                readonly id: Schema.String;
                readonly version: Schema.String;
            }>>;
            readonly reason: Schema.optionalKey<Schema.String>;
        }>>;
    }>>>;
    readonly reviewAfter: Schema.optionalKey<Schema.Union<readonly [Schema.Literal<"">, Schema.String]>>;
    readonly relations: Schema.Struct<{
        readonly buildsOn: Schema.$Array<Schema.NonEmptyString>;
        readonly supersedes: Schema.$Array<Schema.NonEmptyString>;
        readonly contradicts: Schema.$Array<Schema.NonEmptyString>;
        readonly relatedTo: Schema.$Array<Schema.NonEmptyString>;
        readonly implements: Schema.$Array<Schema.NonEmptyString>;
        readonly constrains: Schema.$Array<Schema.NonEmptyString>;
        readonly motivatedBy: Schema.$Array<Schema.NonEmptyString>;
        readonly validatedBy: Schema.$Array<Schema.NonEmptyString>;
    }>;
    readonly category: Schema.Literal<"domain">;
}> | Schema.Struct<{
    readonly name: Schema.String;
    readonly title: Schema.String;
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
    readonly status: Schema.Literals<readonly ["draft", "active", "superseded", "obsolete"]>;
    readonly scope: Schema.$Array<Schema.String>;
    readonly labels: Schema.$Array<Schema.String>;
    readonly confidence: Schema.Literals<readonly ["low", "medium", "high", "verified"]>;
    readonly assertions: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly id: Schema.String;
        readonly subject: Schema.String;
        readonly predicate: Schema.String;
        readonly object: Schema.Union<readonly [Schema.Struct<{
            readonly kind: Schema.Literal<"reference">;
            readonly reference: Schema.String;
        }>, Schema.Struct<{
            readonly kind: Schema.Literal<"literal">;
            readonly value: Schema.Union<readonly [Schema.String, Schema.Number, Schema.Boolean]>;
            readonly datatype: Schema.optionalKey<Schema.String>;
            readonly language: Schema.optionalKey<Schema.String>;
            readonly unit: Schema.optionalKey<Schema.String>;
        }>, Schema.Struct<{
            readonly kind: Schema.Literal<"unknown">;
        }>, Schema.Struct<{
            readonly kind: Schema.Literal<"none">;
        }>]>;
        readonly annotation: Schema.optionalKey<Schema.Struct<{
            readonly origin: Schema.optionalKey<Schema.Literals<readonly ["authored", "imported", "inferred"]>>;
            readonly reviewState: Schema.optionalKey<Schema.Literals<readonly ["proposed", "accepted", "disputed", "superseded", "retracted"]>>;
            readonly qualifiers: Schema.optionalKey<Schema.$Array<Schema.Struct<{
                readonly predicate: Schema.String;
                readonly value: Schema.Union<readonly [Schema.Struct<{
                    readonly kind: Schema.Literal<"reference">;
                    readonly reference: Schema.String;
                }>, Schema.Struct<{
                    readonly kind: Schema.Literal<"literal">;
                    readonly value: Schema.Union<readonly [Schema.String, Schema.Number, Schema.Boolean]>;
                    readonly datatype: Schema.optionalKey<Schema.String>;
                    readonly language: Schema.optionalKey<Schema.String>;
                    readonly unit: Schema.optionalKey<Schema.String>;
                }>, Schema.Struct<{
                    readonly kind: Schema.Literal<"unknown">;
                }>, Schema.Struct<{
                    readonly kind: Schema.Literal<"none">;
                }>]>;
            }>>>;
            readonly evidence: Schema.optionalKey<Schema.$Array<Schema.Struct<{
                readonly reference: Schema.String;
                readonly locator: Schema.optionalKey<Schema.String>;
                readonly checksum: Schema.optionalKey<Schema.String>;
            }>>>;
            readonly validFrom: Schema.optionalKey<Schema.String>;
            readonly validUntil: Schema.optionalKey<Schema.String>;
            readonly recordedAt: Schema.optionalKey<Schema.String>;
            readonly attributedTo: Schema.optionalKey<Schema.String>;
            readonly derivedFrom: Schema.optionalKey<Schema.$Array<Schema.String>>;
            readonly rule: Schema.optionalKey<Schema.Struct<{
                readonly id: Schema.String;
                readonly version: Schema.String;
            }>>;
            readonly reason: Schema.optionalKey<Schema.String>;
        }>>;
    }>>>;
    readonly reviewAfter: Schema.optionalKey<Schema.Union<readonly [Schema.Literal<"">, Schema.String]>>;
    readonly relations: Schema.Struct<{
        readonly buildsOn: Schema.$Array<Schema.NonEmptyString>;
        readonly supersedes: Schema.$Array<Schema.NonEmptyString>;
        readonly contradicts: Schema.$Array<Schema.NonEmptyString>;
        readonly relatedTo: Schema.$Array<Schema.NonEmptyString>;
        readonly implements: Schema.$Array<Schema.NonEmptyString>;
        readonly constrains: Schema.$Array<Schema.NonEmptyString>;
        readonly motivatedBy: Schema.$Array<Schema.NonEmptyString>;
        readonly validatedBy: Schema.$Array<Schema.NonEmptyString>;
    }>;
    readonly category: Schema.Literal<"environment">;
}> | Schema.Struct<{
    readonly name: Schema.String;
    readonly title: Schema.String;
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
    readonly status: Schema.Literals<readonly ["draft", "active", "superseded", "obsolete"]>;
    readonly scope: Schema.$Array<Schema.String>;
    readonly labels: Schema.$Array<Schema.String>;
    readonly confidence: Schema.Literals<readonly ["low", "medium", "high", "verified"]>;
    readonly assertions: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly id: Schema.String;
        readonly subject: Schema.String;
        readonly predicate: Schema.String;
        readonly object: Schema.Union<readonly [Schema.Struct<{
            readonly kind: Schema.Literal<"reference">;
            readonly reference: Schema.String;
        }>, Schema.Struct<{
            readonly kind: Schema.Literal<"literal">;
            readonly value: Schema.Union<readonly [Schema.String, Schema.Number, Schema.Boolean]>;
            readonly datatype: Schema.optionalKey<Schema.String>;
            readonly language: Schema.optionalKey<Schema.String>;
            readonly unit: Schema.optionalKey<Schema.String>;
        }>, Schema.Struct<{
            readonly kind: Schema.Literal<"unknown">;
        }>, Schema.Struct<{
            readonly kind: Schema.Literal<"none">;
        }>]>;
        readonly annotation: Schema.optionalKey<Schema.Struct<{
            readonly origin: Schema.optionalKey<Schema.Literals<readonly ["authored", "imported", "inferred"]>>;
            readonly reviewState: Schema.optionalKey<Schema.Literals<readonly ["proposed", "accepted", "disputed", "superseded", "retracted"]>>;
            readonly qualifiers: Schema.optionalKey<Schema.$Array<Schema.Struct<{
                readonly predicate: Schema.String;
                readonly value: Schema.Union<readonly [Schema.Struct<{
                    readonly kind: Schema.Literal<"reference">;
                    readonly reference: Schema.String;
                }>, Schema.Struct<{
                    readonly kind: Schema.Literal<"literal">;
                    readonly value: Schema.Union<readonly [Schema.String, Schema.Number, Schema.Boolean]>;
                    readonly datatype: Schema.optionalKey<Schema.String>;
                    readonly language: Schema.optionalKey<Schema.String>;
                    readonly unit: Schema.optionalKey<Schema.String>;
                }>, Schema.Struct<{
                    readonly kind: Schema.Literal<"unknown">;
                }>, Schema.Struct<{
                    readonly kind: Schema.Literal<"none">;
                }>]>;
            }>>>;
            readonly evidence: Schema.optionalKey<Schema.$Array<Schema.Struct<{
                readonly reference: Schema.String;
                readonly locator: Schema.optionalKey<Schema.String>;
                readonly checksum: Schema.optionalKey<Schema.String>;
            }>>>;
            readonly validFrom: Schema.optionalKey<Schema.String>;
            readonly validUntil: Schema.optionalKey<Schema.String>;
            readonly recordedAt: Schema.optionalKey<Schema.String>;
            readonly attributedTo: Schema.optionalKey<Schema.String>;
            readonly derivedFrom: Schema.optionalKey<Schema.$Array<Schema.String>>;
            readonly rule: Schema.optionalKey<Schema.Struct<{
                readonly id: Schema.String;
                readonly version: Schema.String;
            }>>;
            readonly reason: Schema.optionalKey<Schema.String>;
        }>>;
    }>>>;
    readonly reviewAfter: Schema.optionalKey<Schema.Union<readonly [Schema.Literal<"">, Schema.String]>>;
    readonly relations: Schema.Struct<{
        readonly buildsOn: Schema.$Array<Schema.NonEmptyString>;
        readonly supersedes: Schema.$Array<Schema.NonEmptyString>;
        readonly contradicts: Schema.$Array<Schema.NonEmptyString>;
        readonly relatedTo: Schema.$Array<Schema.NonEmptyString>;
        readonly implements: Schema.$Array<Schema.NonEmptyString>;
        readonly constrains: Schema.$Array<Schema.NonEmptyString>;
        readonly motivatedBy: Schema.$Array<Schema.NonEmptyString>;
        readonly validatedBy: Schema.$Array<Schema.NonEmptyString>;
    }>;
    readonly category: Schema.Literal<"operations">;
}> | Schema.Struct<{
    readonly name: Schema.String;
    readonly title: Schema.String;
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
    readonly status: Schema.Literals<readonly ["draft", "active", "superseded", "obsolete"]>;
    readonly scope: Schema.$Array<Schema.String>;
    readonly labels: Schema.$Array<Schema.String>;
    readonly confidence: Schema.Literals<readonly ["low", "medium", "high", "verified"]>;
    readonly assertions: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly id: Schema.String;
        readonly subject: Schema.String;
        readonly predicate: Schema.String;
        readonly object: Schema.Union<readonly [Schema.Struct<{
            readonly kind: Schema.Literal<"reference">;
            readonly reference: Schema.String;
        }>, Schema.Struct<{
            readonly kind: Schema.Literal<"literal">;
            readonly value: Schema.Union<readonly [Schema.String, Schema.Number, Schema.Boolean]>;
            readonly datatype: Schema.optionalKey<Schema.String>;
            readonly language: Schema.optionalKey<Schema.String>;
            readonly unit: Schema.optionalKey<Schema.String>;
        }>, Schema.Struct<{
            readonly kind: Schema.Literal<"unknown">;
        }>, Schema.Struct<{
            readonly kind: Schema.Literal<"none">;
        }>]>;
        readonly annotation: Schema.optionalKey<Schema.Struct<{
            readonly origin: Schema.optionalKey<Schema.Literals<readonly ["authored", "imported", "inferred"]>>;
            readonly reviewState: Schema.optionalKey<Schema.Literals<readonly ["proposed", "accepted", "disputed", "superseded", "retracted"]>>;
            readonly qualifiers: Schema.optionalKey<Schema.$Array<Schema.Struct<{
                readonly predicate: Schema.String;
                readonly value: Schema.Union<readonly [Schema.Struct<{
                    readonly kind: Schema.Literal<"reference">;
                    readonly reference: Schema.String;
                }>, Schema.Struct<{
                    readonly kind: Schema.Literal<"literal">;
                    readonly value: Schema.Union<readonly [Schema.String, Schema.Number, Schema.Boolean]>;
                    readonly datatype: Schema.optionalKey<Schema.String>;
                    readonly language: Schema.optionalKey<Schema.String>;
                    readonly unit: Schema.optionalKey<Schema.String>;
                }>, Schema.Struct<{
                    readonly kind: Schema.Literal<"unknown">;
                }>, Schema.Struct<{
                    readonly kind: Schema.Literal<"none">;
                }>]>;
            }>>>;
            readonly evidence: Schema.optionalKey<Schema.$Array<Schema.Struct<{
                readonly reference: Schema.String;
                readonly locator: Schema.optionalKey<Schema.String>;
                readonly checksum: Schema.optionalKey<Schema.String>;
            }>>>;
            readonly validFrom: Schema.optionalKey<Schema.String>;
            readonly validUntil: Schema.optionalKey<Schema.String>;
            readonly recordedAt: Schema.optionalKey<Schema.String>;
            readonly attributedTo: Schema.optionalKey<Schema.String>;
            readonly derivedFrom: Schema.optionalKey<Schema.$Array<Schema.String>>;
            readonly rule: Schema.optionalKey<Schema.Struct<{
                readonly id: Schema.String;
                readonly version: Schema.String;
            }>>;
            readonly reason: Schema.optionalKey<Schema.String>;
        }>>;
    }>>>;
    readonly reviewAfter: Schema.optionalKey<Schema.Union<readonly [Schema.Literal<"">, Schema.String]>>;
    readonly relations: Schema.Struct<{
        readonly buildsOn: Schema.$Array<Schema.NonEmptyString>;
        readonly supersedes: Schema.$Array<Schema.NonEmptyString>;
        readonly contradicts: Schema.$Array<Schema.NonEmptyString>;
        readonly relatedTo: Schema.$Array<Schema.NonEmptyString>;
        readonly implements: Schema.$Array<Schema.NonEmptyString>;
        readonly constrains: Schema.$Array<Schema.NonEmptyString>;
        readonly motivatedBy: Schema.$Array<Schema.NonEmptyString>;
        readonly validatedBy: Schema.$Array<Schema.NonEmptyString>;
    }>;
    readonly category: Schema.Literal<"testing">;
}> | Schema.Struct<{
    readonly name: Schema.String;
    readonly title: Schema.String;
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
    readonly status: Schema.Literals<readonly ["draft", "active", "superseded", "obsolete"]>;
    readonly scope: Schema.$Array<Schema.String>;
    readonly labels: Schema.$Array<Schema.String>;
    readonly confidence: Schema.Literals<readonly ["low", "medium", "high", "verified"]>;
    readonly assertions: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly id: Schema.String;
        readonly subject: Schema.String;
        readonly predicate: Schema.String;
        readonly object: Schema.Union<readonly [Schema.Struct<{
            readonly kind: Schema.Literal<"reference">;
            readonly reference: Schema.String;
        }>, Schema.Struct<{
            readonly kind: Schema.Literal<"literal">;
            readonly value: Schema.Union<readonly [Schema.String, Schema.Number, Schema.Boolean]>;
            readonly datatype: Schema.optionalKey<Schema.String>;
            readonly language: Schema.optionalKey<Schema.String>;
            readonly unit: Schema.optionalKey<Schema.String>;
        }>, Schema.Struct<{
            readonly kind: Schema.Literal<"unknown">;
        }>, Schema.Struct<{
            readonly kind: Schema.Literal<"none">;
        }>]>;
        readonly annotation: Schema.optionalKey<Schema.Struct<{
            readonly origin: Schema.optionalKey<Schema.Literals<readonly ["authored", "imported", "inferred"]>>;
            readonly reviewState: Schema.optionalKey<Schema.Literals<readonly ["proposed", "accepted", "disputed", "superseded", "retracted"]>>;
            readonly qualifiers: Schema.optionalKey<Schema.$Array<Schema.Struct<{
                readonly predicate: Schema.String;
                readonly value: Schema.Union<readonly [Schema.Struct<{
                    readonly kind: Schema.Literal<"reference">;
                    readonly reference: Schema.String;
                }>, Schema.Struct<{
                    readonly kind: Schema.Literal<"literal">;
                    readonly value: Schema.Union<readonly [Schema.String, Schema.Number, Schema.Boolean]>;
                    readonly datatype: Schema.optionalKey<Schema.String>;
                    readonly language: Schema.optionalKey<Schema.String>;
                    readonly unit: Schema.optionalKey<Schema.String>;
                }>, Schema.Struct<{
                    readonly kind: Schema.Literal<"unknown">;
                }>, Schema.Struct<{
                    readonly kind: Schema.Literal<"none">;
                }>]>;
            }>>>;
            readonly evidence: Schema.optionalKey<Schema.$Array<Schema.Struct<{
                readonly reference: Schema.String;
                readonly locator: Schema.optionalKey<Schema.String>;
                readonly checksum: Schema.optionalKey<Schema.String>;
            }>>>;
            readonly validFrom: Schema.optionalKey<Schema.String>;
            readonly validUntil: Schema.optionalKey<Schema.String>;
            readonly recordedAt: Schema.optionalKey<Schema.String>;
            readonly attributedTo: Schema.optionalKey<Schema.String>;
            readonly derivedFrom: Schema.optionalKey<Schema.$Array<Schema.String>>;
            readonly rule: Schema.optionalKey<Schema.Struct<{
                readonly id: Schema.String;
                readonly version: Schema.String;
            }>>;
            readonly reason: Schema.optionalKey<Schema.String>;
        }>>;
    }>>>;
    readonly reviewAfter: Schema.optionalKey<Schema.Union<readonly [Schema.Literal<"">, Schema.String]>>;
    readonly relations: Schema.Struct<{
        readonly buildsOn: Schema.$Array<Schema.NonEmptyString>;
        readonly supersedes: Schema.$Array<Schema.NonEmptyString>;
        readonly contradicts: Schema.$Array<Schema.NonEmptyString>;
        readonly relatedTo: Schema.$Array<Schema.NonEmptyString>;
        readonly implements: Schema.$Array<Schema.NonEmptyString>;
        readonly constrains: Schema.$Array<Schema.NonEmptyString>;
        readonly motivatedBy: Schema.$Array<Schema.NonEmptyString>;
        readonly validatedBy: Schema.$Array<Schema.NonEmptyString>;
    }>;
    readonly category: Schema.Literal<"security">;
}> | Schema.Struct<{
    readonly name: Schema.String;
    readonly title: Schema.String;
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
    readonly status: Schema.Literals<readonly ["draft", "active", "superseded", "obsolete"]>;
    readonly scope: Schema.$Array<Schema.String>;
    readonly labels: Schema.$Array<Schema.String>;
    readonly confidence: Schema.Literals<readonly ["low", "medium", "high", "verified"]>;
    readonly assertions: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly id: Schema.String;
        readonly subject: Schema.String;
        readonly predicate: Schema.String;
        readonly object: Schema.Union<readonly [Schema.Struct<{
            readonly kind: Schema.Literal<"reference">;
            readonly reference: Schema.String;
        }>, Schema.Struct<{
            readonly kind: Schema.Literal<"literal">;
            readonly value: Schema.Union<readonly [Schema.String, Schema.Number, Schema.Boolean]>;
            readonly datatype: Schema.optionalKey<Schema.String>;
            readonly language: Schema.optionalKey<Schema.String>;
            readonly unit: Schema.optionalKey<Schema.String>;
        }>, Schema.Struct<{
            readonly kind: Schema.Literal<"unknown">;
        }>, Schema.Struct<{
            readonly kind: Schema.Literal<"none">;
        }>]>;
        readonly annotation: Schema.optionalKey<Schema.Struct<{
            readonly origin: Schema.optionalKey<Schema.Literals<readonly ["authored", "imported", "inferred"]>>;
            readonly reviewState: Schema.optionalKey<Schema.Literals<readonly ["proposed", "accepted", "disputed", "superseded", "retracted"]>>;
            readonly qualifiers: Schema.optionalKey<Schema.$Array<Schema.Struct<{
                readonly predicate: Schema.String;
                readonly value: Schema.Union<readonly [Schema.Struct<{
                    readonly kind: Schema.Literal<"reference">;
                    readonly reference: Schema.String;
                }>, Schema.Struct<{
                    readonly kind: Schema.Literal<"literal">;
                    readonly value: Schema.Union<readonly [Schema.String, Schema.Number, Schema.Boolean]>;
                    readonly datatype: Schema.optionalKey<Schema.String>;
                    readonly language: Schema.optionalKey<Schema.String>;
                    readonly unit: Schema.optionalKey<Schema.String>;
                }>, Schema.Struct<{
                    readonly kind: Schema.Literal<"unknown">;
                }>, Schema.Struct<{
                    readonly kind: Schema.Literal<"none">;
                }>]>;
            }>>>;
            readonly evidence: Schema.optionalKey<Schema.$Array<Schema.Struct<{
                readonly reference: Schema.String;
                readonly locator: Schema.optionalKey<Schema.String>;
                readonly checksum: Schema.optionalKey<Schema.String>;
            }>>>;
            readonly validFrom: Schema.optionalKey<Schema.String>;
            readonly validUntil: Schema.optionalKey<Schema.String>;
            readonly recordedAt: Schema.optionalKey<Schema.String>;
            readonly attributedTo: Schema.optionalKey<Schema.String>;
            readonly derivedFrom: Schema.optionalKey<Schema.$Array<Schema.String>>;
            readonly rule: Schema.optionalKey<Schema.Struct<{
                readonly id: Schema.String;
                readonly version: Schema.String;
            }>>;
            readonly reason: Schema.optionalKey<Schema.String>;
        }>>;
    }>>>;
    readonly reviewAfter: Schema.optionalKey<Schema.Union<readonly [Schema.Literal<"">, Schema.String]>>;
    readonly relations: Schema.Struct<{
        readonly buildsOn: Schema.$Array<Schema.NonEmptyString>;
        readonly supersedes: Schema.$Array<Schema.NonEmptyString>;
        readonly contradicts: Schema.$Array<Schema.NonEmptyString>;
        readonly relatedTo: Schema.$Array<Schema.NonEmptyString>;
        readonly implements: Schema.$Array<Schema.NonEmptyString>;
        readonly constrains: Schema.$Array<Schema.NonEmptyString>;
        readonly motivatedBy: Schema.$Array<Schema.NonEmptyString>;
        readonly validatedBy: Schema.$Array<Schema.NonEmptyString>;
    }>;
    readonly category: Schema.Literal<"investigations">;
}>)[]>;
export type Memory = typeof MemorySchema.Type;
export type MemoryLesson = typeof MemoryLessonSchema.Type;
export type MemoryApproach = typeof MemoryApproachSchema.Type;
export type MemoryRule = typeof MemoryRuleSchema.Type;
export type MemoryArchitecture = typeof MemoryArchitectureSchema.Type;
export type MemoryDecision = typeof MemoryDecisionSchema.Type;
export type MemoryInterface = typeof MemoryInterfaceSchema.Type;
export type MemoryDomain = typeof MemoryDomainSchema.Type;
export type MemoryEnvironment = typeof MemoryEnvironmentSchema.Type;
export type MemoryOperations = typeof MemoryOperationsSchema.Type;
export type MemoryTesting = typeof MemoryTestingSchema.Type;
export type MemorySecurity = typeof MemorySecuritySchema.Type;
export type MemoryInvestigation = typeof MemoryInvestigationSchema.Type;
