import { Schema } from "effect";
export declare const MemorySummarySchema: Schema.Struct<{
    readonly id: Schema.String;
    readonly category: Schema.Literals<readonly ["lessons", "approaches", "rules", "architecture", "decisions", "interfaces", "domain", "environment", "operations", "testing", "security", "investigations"]>;
    readonly status: Schema.Literals<readonly ["draft", "active", "superseded", "obsolete"]>;
    readonly title: Schema.String;
    readonly description: Schema.String;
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
    readonly retiredAt: Schema.NullOr<Schema.String>;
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
    readonly checksum: Schema.String;
    readonly path: Schema.String;
    readonly currentGuidance: Schema.Boolean;
    readonly uncertainty: Schema.Boolean;
    readonly reviewDue: Schema.NullOr<Schema.Boolean>;
    readonly assurance: Schema.optionalKey<Schema.$Record<Schema.String, Schema.Codec<Schema.Json, Schema.Json, never, never>>>;
}>;
export declare const MemoryContextOutputSchema: Schema.Struct<{
    readonly memories: Schema.$Array<Schema.Struct<{
        readonly id: Schema.String;
        readonly category: Schema.Literals<readonly ["lessons", "approaches", "rules", "architecture", "decisions", "interfaces", "domain", "environment", "operations", "testing", "security", "investigations"]>;
        readonly status: Schema.Literals<readonly ["draft", "active", "superseded", "obsolete"]>;
        readonly title: Schema.String;
        readonly description: Schema.String;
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
        readonly retiredAt: Schema.NullOr<Schema.String>;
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
        readonly checksum: Schema.String;
        readonly path: Schema.String;
        readonly currentGuidance: Schema.Boolean;
        readonly uncertainty: Schema.Boolean;
        readonly reviewDue: Schema.NullOr<Schema.Boolean>;
        readonly assurance: Schema.optionalKey<Schema.$Record<Schema.String, Schema.Codec<Schema.Json, Schema.Json, never, never>>>;
    }>>;
    readonly diagnostics: Schema.$Array<Schema.$Record<Schema.String, Schema.Codec<Schema.Json, Schema.Json, never, never>>>;
    readonly asOf: Schema.NullOr<Schema.String>;
    readonly matchingTotal: Schema.Null;
    readonly exhaustive: Schema.Literal<false>;
    readonly source: Schema.Struct<{
        readonly offset: Schema.Int;
        readonly limit: Schema.Int;
        readonly returned: Schema.Int;
        readonly total: Schema.NullOr<Schema.Int>;
        readonly complete: Schema.Boolean;
        readonly observedCount: Schema.optionalKey<Schema.Int>;
        readonly issues: Schema.$Array<Schema.Struct<{
            readonly path: Schema.String;
            readonly code: Schema.String;
            readonly message: Schema.String;
        }>>;
        readonly continuation: Schema.NullOr<Schema.Struct<{
            readonly offset: Schema.Int;
        }>>;
    }>;
}>;
export declare const MemorySearchOutputSchema: Schema.Union<readonly [Schema.Struct<{
    readonly hits: Schema.$Array<Schema.Struct<{
        readonly type: Schema.String;
        readonly id: Schema.String;
        readonly name: Schema.String;
        readonly title: Schema.String;
        readonly path: Schema.String;
        readonly checksum: Schema.String;
        readonly score: Schema.Number;
        readonly rerankScore: Schema.optionalKey<Schema.Finite>;
        readonly fulltextRank: Schema.NullOr<Schema.Number>;
        readonly fulltextExcerpt: Schema.optionalKey<Schema.NullOr<Schema.String>>;
        readonly semanticDistance: Schema.NullOr<Schema.Number>;
        readonly matchedChunk: Schema.NullOr<Schema.Struct<{
            readonly index: Schema.Int;
            readonly start: Schema.Int;
            readonly end: Schema.Int;
            readonly text: Schema.String;
        }>>;
        readonly body: Schema.optionalKey<Schema.String>;
        readonly partial: Schema.optionalKey<Schema.Literal<false>>;
        readonly memory: Schema.Struct<{
            readonly id: Schema.String;
            readonly category: Schema.Literals<readonly ["lessons", "approaches", "rules", "architecture", "decisions", "interfaces", "domain", "environment", "operations", "testing", "security", "investigations"]>;
            readonly status: Schema.Literals<readonly ["draft", "active", "superseded", "obsolete"]>;
            readonly title: Schema.String;
            readonly description: Schema.String;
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
            readonly retiredAt: Schema.NullOr<Schema.String>;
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
            readonly checksum: Schema.String;
            readonly path: Schema.String;
            readonly currentGuidance: Schema.Boolean;
            readonly uncertainty: Schema.Boolean;
            readonly reviewDue: Schema.NullOr<Schema.Boolean>;
            readonly assurance: Schema.optionalKey<Schema.$Record<Schema.String, Schema.Codec<Schema.Json, Schema.Json, never, never>>>;
        }>;
    }>>;
    readonly diagnostics: Schema.$Array<Schema.$Record<Schema.String, Schema.Codec<Schema.Json, Schema.Json, never, never>>>;
    readonly reranking: Schema.optionalKey<Schema.Struct<{
        readonly applied: Schema.Boolean;
        readonly candidates: Schema.Int;
    }>>;
    readonly filtering: Schema.Struct<{
        readonly stage: Schema.Literals<readonly ["before-ranking", "after-topN"]>;
        readonly refill: Schema.Literal<false>;
        readonly exhaustive: Schema.Literal<false>;
        readonly candidates: Schema.Int;
    }>;
    readonly mode: Schema.Literals<readonly ["fulltext", "semantic", "hybrid"]>;
    readonly indexGeneration: Schema.Int;
}>, Schema.Struct<{
    readonly hits: Schema.$Array<Schema.Struct<{
        readonly type: Schema.String;
        readonly id: Schema.String;
        readonly name: Schema.String;
        readonly title: Schema.String;
        readonly path: Schema.String;
        readonly checksum: Schema.String;
        readonly score: Schema.Number;
        readonly rerankScore: Schema.optionalKey<Schema.Finite>;
        readonly fulltextRank: Schema.NullOr<Schema.Number>;
        readonly fulltextExcerpt: Schema.optionalKey<Schema.NullOr<Schema.String>>;
        readonly semanticDistance: Schema.NullOr<Schema.Number>;
        readonly matchedChunk: Schema.NullOr<Schema.Struct<{
            readonly index: Schema.Int;
            readonly start: Schema.Int;
            readonly end: Schema.Int;
            readonly text: Schema.String;
        }>>;
        readonly body: Schema.optionalKey<Schema.String>;
        readonly partial: Schema.optionalKey<Schema.Literal<false>>;
        readonly memory: Schema.Struct<{
            readonly id: Schema.String;
            readonly category: Schema.Literals<readonly ["lessons", "approaches", "rules", "architecture", "decisions", "interfaces", "domain", "environment", "operations", "testing", "security", "investigations"]>;
            readonly status: Schema.Literals<readonly ["draft", "active", "superseded", "obsolete"]>;
            readonly title: Schema.String;
            readonly description: Schema.String;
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
            readonly retiredAt: Schema.NullOr<Schema.String>;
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
            readonly checksum: Schema.String;
            readonly path: Schema.String;
            readonly currentGuidance: Schema.Boolean;
            readonly uncertainty: Schema.Boolean;
            readonly reviewDue: Schema.NullOr<Schema.Boolean>;
            readonly assurance: Schema.optionalKey<Schema.$Record<Schema.String, Schema.Codec<Schema.Json, Schema.Json, never, never>>>;
        }>;
    }>>;
    readonly diagnostics: Schema.$Array<Schema.$Record<Schema.String, Schema.Codec<Schema.Json, Schema.Json, never, never>>>;
    readonly reranking: Schema.optionalKey<Schema.Struct<{
        readonly applied: Schema.Boolean;
        readonly candidates: Schema.Int;
    }>>;
    readonly filtering: Schema.Struct<{
        readonly stage: Schema.Literals<readonly ["before-ranking", "after-topN"]>;
        readonly refill: Schema.Literal<false>;
        readonly exhaustive: Schema.Literal<false>;
        readonly candidates: Schema.Int;
    }>;
    readonly mode: Schema.Literal<"source">;
    readonly requestedMode: Schema.Literals<readonly ["fulltext", "semantic", "hybrid"]>;
    readonly indexGeneration: Schema.Null;
    readonly complete: Schema.Boolean;
    readonly observedCount: Schema.Int;
    readonly issues: Schema.$Array<Schema.Struct<{
        readonly path: Schema.String;
        readonly code: Schema.String;
        readonly message: Schema.String;
    }>>;
    readonly recovery: Schema.$Record<Schema.String, Schema.Codec<Schema.Json, Schema.Json, never, never>>;
}>]>;
export declare const MemoryRelatedOutputSchema: Schema.Struct<{
    readonly root: Schema.Struct<{
        readonly type: Schema.String;
        readonly id: Schema.String;
        readonly name: Schema.String;
        readonly title: Schema.String;
    }>;
    readonly mode: Schema.Literals<readonly ["neighbors", "impact"]>;
    readonly edges: Schema.$Array<Schema.Struct<{
        readonly kind: Schema.Literals<readonly ["depends", "uses", "justifies", "contains", "owns", "relates"]>;
        readonly field: Schema.String;
        readonly from: Schema.Struct<{
            readonly type: Schema.String;
            readonly id: Schema.String;
            readonly name: Schema.String;
            readonly title: Schema.String;
        }>;
        readonly to: Schema.Struct<{
            readonly type: Schema.String;
            readonly id: Schema.String;
            readonly name: Schema.String;
            readonly title: Schema.String;
        }>;
        readonly direction: Schema.Literals<readonly ["incoming", "outgoing"]>;
        readonly distance: Schema.Int;
        readonly affects: Schema.NullOr<Schema.Literals<readonly ["from", "to"]>>;
    }>>;
    readonly affected: Schema.$Array<Schema.Struct<{
        readonly type: Schema.String;
        readonly id: Schema.String;
        readonly name: Schema.String;
        readonly title: Schema.String;
        readonly distance: Schema.Int;
        readonly kind: Schema.Literals<readonly ["depends", "uses", "justifies", "contains", "owns", "relates"]>;
        readonly via: Schema.$Array<Schema.Struct<{
            readonly type: Schema.String;
            readonly id: Schema.String;
            readonly name: Schema.String;
            readonly title: Schema.String;
        }>>;
    }>>;
    readonly findings: Schema.$Array<Schema.Struct<{
        readonly code: Schema.String;
        readonly message: Schema.String;
        readonly edge: Schema.optionalKey<Schema.Struct<{
            kind: Schema.Literals<readonly ["depends", "uses", "justifies", "contains", "owns", "relates"]>;
            field: Schema.String;
            from: Schema.Struct<{
                readonly type: Schema.String;
                readonly id: Schema.String;
                readonly name: Schema.String;
                readonly title: Schema.String;
            }>;
            to: Schema.Struct<{
                readonly type: Schema.String;
                readonly id: Schema.String;
                readonly name: Schema.String;
                readonly title: Schema.String;
            }>;
        }>>;
        readonly node: Schema.optionalKey<Schema.Struct<{
            readonly type: Schema.String;
            readonly id: Schema.String;
            readonly name: Schema.String;
            readonly title: Schema.String;
        }>>;
    }>>;
    readonly totalEdges: Schema.Int;
    readonly truncated: Schema.Boolean;
    readonly findingsTotal: Schema.Int;
    readonly findingsTruncated: Schema.Boolean;
    readonly complete: Schema.optionalKey<Schema.Literal<false>>;
    readonly issues: Schema.optionalKey<Schema.$Array<Schema.Struct<{
        readonly path: Schema.String;
        readonly code: Schema.String;
        readonly message: Schema.String;
    }>>>;
}>;
export declare const MemoryStatusOutputSchema: Schema.Struct<{
    readonly type: Schema.Literal<"memory">;
    readonly object: Schema.Union<(Schema.Struct<{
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
    readonly body: Schema.String;
    readonly path: Schema.String;
    readonly checksum: Schema.String;
    readonly assurance: Schema.optionalKey<Schema.$Record<Schema.String, Schema.Codec<Schema.Json, Schema.Json, never, never>>>;
}>;
