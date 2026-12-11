import { type ObjectFacade, type SyncIssue } from "../../lib/types.ts";
export interface MemoryScan {
    readonly maxScan?: number;
    readonly offset?: number;
}
/** Scan before selecting matches: filters never consume the caller's result limit. */
export declare function scanMemorySources(facade: ObjectFacade, request: MemoryScan, signal?: AbortSignal): Promise<{
    memories: (import("../../lib/types.ts").StoredObject<{
        readonly name: string;
        readonly title: string;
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
        readonly id: string;
        readonly status: "active" | "draft" | "obsolete" | "superseded";
        readonly scope: readonly string[];
        readonly labels: readonly string[];
        readonly confidence: "high" | "low" | "medium" | "verified";
        readonly assertions?: readonly {
            readonly id: string;
            readonly subject: string;
            readonly predicate: string;
            readonly object: {
                readonly kind: "reference";
                readonly reference: string;
            } | {
                readonly kind: "literal";
                readonly value: string | number | boolean;
                readonly datatype?: string | undefined;
                readonly language?: string | undefined;
                readonly unit?: string | undefined;
            } | {
                readonly kind: "unknown";
            } | {
                readonly kind: "none";
            };
            readonly annotation?: {
                readonly origin?: "authored" | "imported" | "inferred" | undefined;
                readonly reviewState?: "accepted" | "disputed" | "proposed" | "retracted" | "superseded" | undefined;
                readonly qualifiers?: readonly {
                    readonly predicate: string;
                    readonly value: {
                        readonly kind: "reference";
                        readonly reference: string;
                    } | {
                        readonly kind: "literal";
                        readonly value: string | number | boolean;
                        readonly datatype?: string | undefined;
                        readonly language?: string | undefined;
                        readonly unit?: string | undefined;
                    } | {
                        readonly kind: "unknown";
                    } | {
                        readonly kind: "none";
                    };
                }[] | undefined;
                readonly evidence?: readonly {
                    readonly reference: string;
                    readonly locator?: string | undefined;
                    readonly checksum?: string | undefined;
                }[] | undefined;
                readonly validFrom?: string | undefined;
                readonly validUntil?: string | undefined;
                readonly recordedAt?: string | undefined;
                readonly attributedTo?: string | undefined;
                readonly derivedFrom?: readonly string[] | undefined;
                readonly rule?: {
                    readonly id: string;
                    readonly version: string;
                } | undefined;
                readonly reason?: string | undefined;
            } | undefined;
        }[] | undefined;
        readonly reviewAfter?: string | undefined;
        readonly relations: {
            readonly buildsOn: readonly string[];
            readonly supersedes: readonly string[];
            readonly contradicts: readonly string[];
            readonly relatedTo: readonly string[];
            readonly implements: readonly string[];
            readonly constrains: readonly string[];
            readonly motivatedBy: readonly string[];
            readonly validatedBy: readonly string[];
        };
        readonly category: "lessons";
    } | {
        readonly name: string;
        readonly title: string;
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
        readonly id: string;
        readonly status: "active" | "draft" | "obsolete" | "superseded";
        readonly scope: readonly string[];
        readonly labels: readonly string[];
        readonly confidence: "high" | "low" | "medium" | "verified";
        readonly assertions?: readonly {
            readonly id: string;
            readonly subject: string;
            readonly predicate: string;
            readonly object: {
                readonly kind: "reference";
                readonly reference: string;
            } | {
                readonly kind: "literal";
                readonly value: string | number | boolean;
                readonly datatype?: string | undefined;
                readonly language?: string | undefined;
                readonly unit?: string | undefined;
            } | {
                readonly kind: "unknown";
            } | {
                readonly kind: "none";
            };
            readonly annotation?: {
                readonly origin?: "authored" | "imported" | "inferred" | undefined;
                readonly reviewState?: "accepted" | "disputed" | "proposed" | "retracted" | "superseded" | undefined;
                readonly qualifiers?: readonly {
                    readonly predicate: string;
                    readonly value: {
                        readonly kind: "reference";
                        readonly reference: string;
                    } | {
                        readonly kind: "literal";
                        readonly value: string | number | boolean;
                        readonly datatype?: string | undefined;
                        readonly language?: string | undefined;
                        readonly unit?: string | undefined;
                    } | {
                        readonly kind: "unknown";
                    } | {
                        readonly kind: "none";
                    };
                }[] | undefined;
                readonly evidence?: readonly {
                    readonly reference: string;
                    readonly locator?: string | undefined;
                    readonly checksum?: string | undefined;
                }[] | undefined;
                readonly validFrom?: string | undefined;
                readonly validUntil?: string | undefined;
                readonly recordedAt?: string | undefined;
                readonly attributedTo?: string | undefined;
                readonly derivedFrom?: readonly string[] | undefined;
                readonly rule?: {
                    readonly id: string;
                    readonly version: string;
                } | undefined;
                readonly reason?: string | undefined;
            } | undefined;
        }[] | undefined;
        readonly reviewAfter?: string | undefined;
        readonly relations: {
            readonly buildsOn: readonly string[];
            readonly supersedes: readonly string[];
            readonly contradicts: readonly string[];
            readonly relatedTo: readonly string[];
            readonly implements: readonly string[];
            readonly constrains: readonly string[];
            readonly motivatedBy: readonly string[];
            readonly validatedBy: readonly string[];
        };
        readonly category: "approaches";
    } | {
        readonly name: string;
        readonly title: string;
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
        readonly id: string;
        readonly status: "active" | "draft" | "obsolete" | "superseded";
        readonly scope: readonly string[];
        readonly labels: readonly string[];
        readonly confidence: "high" | "low" | "medium" | "verified";
        readonly assertions?: readonly {
            readonly id: string;
            readonly subject: string;
            readonly predicate: string;
            readonly object: {
                readonly kind: "reference";
                readonly reference: string;
            } | {
                readonly kind: "literal";
                readonly value: string | number | boolean;
                readonly datatype?: string | undefined;
                readonly language?: string | undefined;
                readonly unit?: string | undefined;
            } | {
                readonly kind: "unknown";
            } | {
                readonly kind: "none";
            };
            readonly annotation?: {
                readonly origin?: "authored" | "imported" | "inferred" | undefined;
                readonly reviewState?: "accepted" | "disputed" | "proposed" | "retracted" | "superseded" | undefined;
                readonly qualifiers?: readonly {
                    readonly predicate: string;
                    readonly value: {
                        readonly kind: "reference";
                        readonly reference: string;
                    } | {
                        readonly kind: "literal";
                        readonly value: string | number | boolean;
                        readonly datatype?: string | undefined;
                        readonly language?: string | undefined;
                        readonly unit?: string | undefined;
                    } | {
                        readonly kind: "unknown";
                    } | {
                        readonly kind: "none";
                    };
                }[] | undefined;
                readonly evidence?: readonly {
                    readonly reference: string;
                    readonly locator?: string | undefined;
                    readonly checksum?: string | undefined;
                }[] | undefined;
                readonly validFrom?: string | undefined;
                readonly validUntil?: string | undefined;
                readonly recordedAt?: string | undefined;
                readonly attributedTo?: string | undefined;
                readonly derivedFrom?: readonly string[] | undefined;
                readonly rule?: {
                    readonly id: string;
                    readonly version: string;
                } | undefined;
                readonly reason?: string | undefined;
            } | undefined;
        }[] | undefined;
        readonly reviewAfter?: string | undefined;
        readonly relations: {
            readonly buildsOn: readonly string[];
            readonly supersedes: readonly string[];
            readonly contradicts: readonly string[];
            readonly relatedTo: readonly string[];
            readonly implements: readonly string[];
            readonly constrains: readonly string[];
            readonly motivatedBy: readonly string[];
            readonly validatedBy: readonly string[];
        };
        readonly category: "rules";
    } | {
        readonly name: string;
        readonly title: string;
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
        readonly id: string;
        readonly status: "active" | "draft" | "obsolete" | "superseded";
        readonly scope: readonly string[];
        readonly labels: readonly string[];
        readonly confidence: "high" | "low" | "medium" | "verified";
        readonly assertions?: readonly {
            readonly id: string;
            readonly subject: string;
            readonly predicate: string;
            readonly object: {
                readonly kind: "reference";
                readonly reference: string;
            } | {
                readonly kind: "literal";
                readonly value: string | number | boolean;
                readonly datatype?: string | undefined;
                readonly language?: string | undefined;
                readonly unit?: string | undefined;
            } | {
                readonly kind: "unknown";
            } | {
                readonly kind: "none";
            };
            readonly annotation?: {
                readonly origin?: "authored" | "imported" | "inferred" | undefined;
                readonly reviewState?: "accepted" | "disputed" | "proposed" | "retracted" | "superseded" | undefined;
                readonly qualifiers?: readonly {
                    readonly predicate: string;
                    readonly value: {
                        readonly kind: "reference";
                        readonly reference: string;
                    } | {
                        readonly kind: "literal";
                        readonly value: string | number | boolean;
                        readonly datatype?: string | undefined;
                        readonly language?: string | undefined;
                        readonly unit?: string | undefined;
                    } | {
                        readonly kind: "unknown";
                    } | {
                        readonly kind: "none";
                    };
                }[] | undefined;
                readonly evidence?: readonly {
                    readonly reference: string;
                    readonly locator?: string | undefined;
                    readonly checksum?: string | undefined;
                }[] | undefined;
                readonly validFrom?: string | undefined;
                readonly validUntil?: string | undefined;
                readonly recordedAt?: string | undefined;
                readonly attributedTo?: string | undefined;
                readonly derivedFrom?: readonly string[] | undefined;
                readonly rule?: {
                    readonly id: string;
                    readonly version: string;
                } | undefined;
                readonly reason?: string | undefined;
            } | undefined;
        }[] | undefined;
        readonly reviewAfter?: string | undefined;
        readonly relations: {
            readonly buildsOn: readonly string[];
            readonly supersedes: readonly string[];
            readonly contradicts: readonly string[];
            readonly relatedTo: readonly string[];
            readonly implements: readonly string[];
            readonly constrains: readonly string[];
            readonly motivatedBy: readonly string[];
            readonly validatedBy: readonly string[];
        };
        readonly category: "architecture";
    } | {
        readonly name: string;
        readonly title: string;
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
        readonly id: string;
        readonly status: "active" | "draft" | "obsolete" | "superseded";
        readonly scope: readonly string[];
        readonly labels: readonly string[];
        readonly confidence: "high" | "low" | "medium" | "verified";
        readonly assertions?: readonly {
            readonly id: string;
            readonly subject: string;
            readonly predicate: string;
            readonly object: {
                readonly kind: "reference";
                readonly reference: string;
            } | {
                readonly kind: "literal";
                readonly value: string | number | boolean;
                readonly datatype?: string | undefined;
                readonly language?: string | undefined;
                readonly unit?: string | undefined;
            } | {
                readonly kind: "unknown";
            } | {
                readonly kind: "none";
            };
            readonly annotation?: {
                readonly origin?: "authored" | "imported" | "inferred" | undefined;
                readonly reviewState?: "accepted" | "disputed" | "proposed" | "retracted" | "superseded" | undefined;
                readonly qualifiers?: readonly {
                    readonly predicate: string;
                    readonly value: {
                        readonly kind: "reference";
                        readonly reference: string;
                    } | {
                        readonly kind: "literal";
                        readonly value: string | number | boolean;
                        readonly datatype?: string | undefined;
                        readonly language?: string | undefined;
                        readonly unit?: string | undefined;
                    } | {
                        readonly kind: "unknown";
                    } | {
                        readonly kind: "none";
                    };
                }[] | undefined;
                readonly evidence?: readonly {
                    readonly reference: string;
                    readonly locator?: string | undefined;
                    readonly checksum?: string | undefined;
                }[] | undefined;
                readonly validFrom?: string | undefined;
                readonly validUntil?: string | undefined;
                readonly recordedAt?: string | undefined;
                readonly attributedTo?: string | undefined;
                readonly derivedFrom?: readonly string[] | undefined;
                readonly rule?: {
                    readonly id: string;
                    readonly version: string;
                } | undefined;
                readonly reason?: string | undefined;
            } | undefined;
        }[] | undefined;
        readonly reviewAfter?: string | undefined;
        readonly relations: {
            readonly buildsOn: readonly string[];
            readonly supersedes: readonly string[];
            readonly contradicts: readonly string[];
            readonly relatedTo: readonly string[];
            readonly implements: readonly string[];
            readonly constrains: readonly string[];
            readonly motivatedBy: readonly string[];
            readonly validatedBy: readonly string[];
        };
        readonly category: "decisions";
    } | {
        readonly name: string;
        readonly title: string;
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
        readonly id: string;
        readonly status: "active" | "draft" | "obsolete" | "superseded";
        readonly scope: readonly string[];
        readonly labels: readonly string[];
        readonly confidence: "high" | "low" | "medium" | "verified";
        readonly assertions?: readonly {
            readonly id: string;
            readonly subject: string;
            readonly predicate: string;
            readonly object: {
                readonly kind: "reference";
                readonly reference: string;
            } | {
                readonly kind: "literal";
                readonly value: string | number | boolean;
                readonly datatype?: string | undefined;
                readonly language?: string | undefined;
                readonly unit?: string | undefined;
            } | {
                readonly kind: "unknown";
            } | {
                readonly kind: "none";
            };
            readonly annotation?: {
                readonly origin?: "authored" | "imported" | "inferred" | undefined;
                readonly reviewState?: "accepted" | "disputed" | "proposed" | "retracted" | "superseded" | undefined;
                readonly qualifiers?: readonly {
                    readonly predicate: string;
                    readonly value: {
                        readonly kind: "reference";
                        readonly reference: string;
                    } | {
                        readonly kind: "literal";
                        readonly value: string | number | boolean;
                        readonly datatype?: string | undefined;
                        readonly language?: string | undefined;
                        readonly unit?: string | undefined;
                    } | {
                        readonly kind: "unknown";
                    } | {
                        readonly kind: "none";
                    };
                }[] | undefined;
                readonly evidence?: readonly {
                    readonly reference: string;
                    readonly locator?: string | undefined;
                    readonly checksum?: string | undefined;
                }[] | undefined;
                readonly validFrom?: string | undefined;
                readonly validUntil?: string | undefined;
                readonly recordedAt?: string | undefined;
                readonly attributedTo?: string | undefined;
                readonly derivedFrom?: readonly string[] | undefined;
                readonly rule?: {
                    readonly id: string;
                    readonly version: string;
                } | undefined;
                readonly reason?: string | undefined;
            } | undefined;
        }[] | undefined;
        readonly reviewAfter?: string | undefined;
        readonly relations: {
            readonly buildsOn: readonly string[];
            readonly supersedes: readonly string[];
            readonly contradicts: readonly string[];
            readonly relatedTo: readonly string[];
            readonly implements: readonly string[];
            readonly constrains: readonly string[];
            readonly motivatedBy: readonly string[];
            readonly validatedBy: readonly string[];
        };
        readonly category: "interfaces";
    } | {
        readonly name: string;
        readonly title: string;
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
        readonly id: string;
        readonly status: "active" | "draft" | "obsolete" | "superseded";
        readonly scope: readonly string[];
        readonly labels: readonly string[];
        readonly confidence: "high" | "low" | "medium" | "verified";
        readonly assertions?: readonly {
            readonly id: string;
            readonly subject: string;
            readonly predicate: string;
            readonly object: {
                readonly kind: "reference";
                readonly reference: string;
            } | {
                readonly kind: "literal";
                readonly value: string | number | boolean;
                readonly datatype?: string | undefined;
                readonly language?: string | undefined;
                readonly unit?: string | undefined;
            } | {
                readonly kind: "unknown";
            } | {
                readonly kind: "none";
            };
            readonly annotation?: {
                readonly origin?: "authored" | "imported" | "inferred" | undefined;
                readonly reviewState?: "accepted" | "disputed" | "proposed" | "retracted" | "superseded" | undefined;
                readonly qualifiers?: readonly {
                    readonly predicate: string;
                    readonly value: {
                        readonly kind: "reference";
                        readonly reference: string;
                    } | {
                        readonly kind: "literal";
                        readonly value: string | number | boolean;
                        readonly datatype?: string | undefined;
                        readonly language?: string | undefined;
                        readonly unit?: string | undefined;
                    } | {
                        readonly kind: "unknown";
                    } | {
                        readonly kind: "none";
                    };
                }[] | undefined;
                readonly evidence?: readonly {
                    readonly reference: string;
                    readonly locator?: string | undefined;
                    readonly checksum?: string | undefined;
                }[] | undefined;
                readonly validFrom?: string | undefined;
                readonly validUntil?: string | undefined;
                readonly recordedAt?: string | undefined;
                readonly attributedTo?: string | undefined;
                readonly derivedFrom?: readonly string[] | undefined;
                readonly rule?: {
                    readonly id: string;
                    readonly version: string;
                } | undefined;
                readonly reason?: string | undefined;
            } | undefined;
        }[] | undefined;
        readonly reviewAfter?: string | undefined;
        readonly relations: {
            readonly buildsOn: readonly string[];
            readonly supersedes: readonly string[];
            readonly contradicts: readonly string[];
            readonly relatedTo: readonly string[];
            readonly implements: readonly string[];
            readonly constrains: readonly string[];
            readonly motivatedBy: readonly string[];
            readonly validatedBy: readonly string[];
        };
        readonly category: "domain";
    } | {
        readonly name: string;
        readonly title: string;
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
        readonly id: string;
        readonly status: "active" | "draft" | "obsolete" | "superseded";
        readonly scope: readonly string[];
        readonly labels: readonly string[];
        readonly confidence: "high" | "low" | "medium" | "verified";
        readonly assertions?: readonly {
            readonly id: string;
            readonly subject: string;
            readonly predicate: string;
            readonly object: {
                readonly kind: "reference";
                readonly reference: string;
            } | {
                readonly kind: "literal";
                readonly value: string | number | boolean;
                readonly datatype?: string | undefined;
                readonly language?: string | undefined;
                readonly unit?: string | undefined;
            } | {
                readonly kind: "unknown";
            } | {
                readonly kind: "none";
            };
            readonly annotation?: {
                readonly origin?: "authored" | "imported" | "inferred" | undefined;
                readonly reviewState?: "accepted" | "disputed" | "proposed" | "retracted" | "superseded" | undefined;
                readonly qualifiers?: readonly {
                    readonly predicate: string;
                    readonly value: {
                        readonly kind: "reference";
                        readonly reference: string;
                    } | {
                        readonly kind: "literal";
                        readonly value: string | number | boolean;
                        readonly datatype?: string | undefined;
                        readonly language?: string | undefined;
                        readonly unit?: string | undefined;
                    } | {
                        readonly kind: "unknown";
                    } | {
                        readonly kind: "none";
                    };
                }[] | undefined;
                readonly evidence?: readonly {
                    readonly reference: string;
                    readonly locator?: string | undefined;
                    readonly checksum?: string | undefined;
                }[] | undefined;
                readonly validFrom?: string | undefined;
                readonly validUntil?: string | undefined;
                readonly recordedAt?: string | undefined;
                readonly attributedTo?: string | undefined;
                readonly derivedFrom?: readonly string[] | undefined;
                readonly rule?: {
                    readonly id: string;
                    readonly version: string;
                } | undefined;
                readonly reason?: string | undefined;
            } | undefined;
        }[] | undefined;
        readonly reviewAfter?: string | undefined;
        readonly relations: {
            readonly buildsOn: readonly string[];
            readonly supersedes: readonly string[];
            readonly contradicts: readonly string[];
            readonly relatedTo: readonly string[];
            readonly implements: readonly string[];
            readonly constrains: readonly string[];
            readonly motivatedBy: readonly string[];
            readonly validatedBy: readonly string[];
        };
        readonly category: "environment";
    } | {
        readonly name: string;
        readonly title: string;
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
        readonly id: string;
        readonly status: "active" | "draft" | "obsolete" | "superseded";
        readonly scope: readonly string[];
        readonly labels: readonly string[];
        readonly confidence: "high" | "low" | "medium" | "verified";
        readonly assertions?: readonly {
            readonly id: string;
            readonly subject: string;
            readonly predicate: string;
            readonly object: {
                readonly kind: "reference";
                readonly reference: string;
            } | {
                readonly kind: "literal";
                readonly value: string | number | boolean;
                readonly datatype?: string | undefined;
                readonly language?: string | undefined;
                readonly unit?: string | undefined;
            } | {
                readonly kind: "unknown";
            } | {
                readonly kind: "none";
            };
            readonly annotation?: {
                readonly origin?: "authored" | "imported" | "inferred" | undefined;
                readonly reviewState?: "accepted" | "disputed" | "proposed" | "retracted" | "superseded" | undefined;
                readonly qualifiers?: readonly {
                    readonly predicate: string;
                    readonly value: {
                        readonly kind: "reference";
                        readonly reference: string;
                    } | {
                        readonly kind: "literal";
                        readonly value: string | number | boolean;
                        readonly datatype?: string | undefined;
                        readonly language?: string | undefined;
                        readonly unit?: string | undefined;
                    } | {
                        readonly kind: "unknown";
                    } | {
                        readonly kind: "none";
                    };
                }[] | undefined;
                readonly evidence?: readonly {
                    readonly reference: string;
                    readonly locator?: string | undefined;
                    readonly checksum?: string | undefined;
                }[] | undefined;
                readonly validFrom?: string | undefined;
                readonly validUntil?: string | undefined;
                readonly recordedAt?: string | undefined;
                readonly attributedTo?: string | undefined;
                readonly derivedFrom?: readonly string[] | undefined;
                readonly rule?: {
                    readonly id: string;
                    readonly version: string;
                } | undefined;
                readonly reason?: string | undefined;
            } | undefined;
        }[] | undefined;
        readonly reviewAfter?: string | undefined;
        readonly relations: {
            readonly buildsOn: readonly string[];
            readonly supersedes: readonly string[];
            readonly contradicts: readonly string[];
            readonly relatedTo: readonly string[];
            readonly implements: readonly string[];
            readonly constrains: readonly string[];
            readonly motivatedBy: readonly string[];
            readonly validatedBy: readonly string[];
        };
        readonly category: "operations";
    } | {
        readonly name: string;
        readonly title: string;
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
        readonly id: string;
        readonly status: "active" | "draft" | "obsolete" | "superseded";
        readonly scope: readonly string[];
        readonly labels: readonly string[];
        readonly confidence: "high" | "low" | "medium" | "verified";
        readonly assertions?: readonly {
            readonly id: string;
            readonly subject: string;
            readonly predicate: string;
            readonly object: {
                readonly kind: "reference";
                readonly reference: string;
            } | {
                readonly kind: "literal";
                readonly value: string | number | boolean;
                readonly datatype?: string | undefined;
                readonly language?: string | undefined;
                readonly unit?: string | undefined;
            } | {
                readonly kind: "unknown";
            } | {
                readonly kind: "none";
            };
            readonly annotation?: {
                readonly origin?: "authored" | "imported" | "inferred" | undefined;
                readonly reviewState?: "accepted" | "disputed" | "proposed" | "retracted" | "superseded" | undefined;
                readonly qualifiers?: readonly {
                    readonly predicate: string;
                    readonly value: {
                        readonly kind: "reference";
                        readonly reference: string;
                    } | {
                        readonly kind: "literal";
                        readonly value: string | number | boolean;
                        readonly datatype?: string | undefined;
                        readonly language?: string | undefined;
                        readonly unit?: string | undefined;
                    } | {
                        readonly kind: "unknown";
                    } | {
                        readonly kind: "none";
                    };
                }[] | undefined;
                readonly evidence?: readonly {
                    readonly reference: string;
                    readonly locator?: string | undefined;
                    readonly checksum?: string | undefined;
                }[] | undefined;
                readonly validFrom?: string | undefined;
                readonly validUntil?: string | undefined;
                readonly recordedAt?: string | undefined;
                readonly attributedTo?: string | undefined;
                readonly derivedFrom?: readonly string[] | undefined;
                readonly rule?: {
                    readonly id: string;
                    readonly version: string;
                } | undefined;
                readonly reason?: string | undefined;
            } | undefined;
        }[] | undefined;
        readonly reviewAfter?: string | undefined;
        readonly relations: {
            readonly buildsOn: readonly string[];
            readonly supersedes: readonly string[];
            readonly contradicts: readonly string[];
            readonly relatedTo: readonly string[];
            readonly implements: readonly string[];
            readonly constrains: readonly string[];
            readonly motivatedBy: readonly string[];
            readonly validatedBy: readonly string[];
        };
        readonly category: "testing";
    } | {
        readonly name: string;
        readonly title: string;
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
        readonly id: string;
        readonly status: "active" | "draft" | "obsolete" | "superseded";
        readonly scope: readonly string[];
        readonly labels: readonly string[];
        readonly confidence: "high" | "low" | "medium" | "verified";
        readonly assertions?: readonly {
            readonly id: string;
            readonly subject: string;
            readonly predicate: string;
            readonly object: {
                readonly kind: "reference";
                readonly reference: string;
            } | {
                readonly kind: "literal";
                readonly value: string | number | boolean;
                readonly datatype?: string | undefined;
                readonly language?: string | undefined;
                readonly unit?: string | undefined;
            } | {
                readonly kind: "unknown";
            } | {
                readonly kind: "none";
            };
            readonly annotation?: {
                readonly origin?: "authored" | "imported" | "inferred" | undefined;
                readonly reviewState?: "accepted" | "disputed" | "proposed" | "retracted" | "superseded" | undefined;
                readonly qualifiers?: readonly {
                    readonly predicate: string;
                    readonly value: {
                        readonly kind: "reference";
                        readonly reference: string;
                    } | {
                        readonly kind: "literal";
                        readonly value: string | number | boolean;
                        readonly datatype?: string | undefined;
                        readonly language?: string | undefined;
                        readonly unit?: string | undefined;
                    } | {
                        readonly kind: "unknown";
                    } | {
                        readonly kind: "none";
                    };
                }[] | undefined;
                readonly evidence?: readonly {
                    readonly reference: string;
                    readonly locator?: string | undefined;
                    readonly checksum?: string | undefined;
                }[] | undefined;
                readonly validFrom?: string | undefined;
                readonly validUntil?: string | undefined;
                readonly recordedAt?: string | undefined;
                readonly attributedTo?: string | undefined;
                readonly derivedFrom?: readonly string[] | undefined;
                readonly rule?: {
                    readonly id: string;
                    readonly version: string;
                } | undefined;
                readonly reason?: string | undefined;
            } | undefined;
        }[] | undefined;
        readonly reviewAfter?: string | undefined;
        readonly relations: {
            readonly buildsOn: readonly string[];
            readonly supersedes: readonly string[];
            readonly contradicts: readonly string[];
            readonly relatedTo: readonly string[];
            readonly implements: readonly string[];
            readonly constrains: readonly string[];
            readonly motivatedBy: readonly string[];
            readonly validatedBy: readonly string[];
        };
        readonly category: "security";
    } | {
        readonly name: string;
        readonly title: string;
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
        readonly id: string;
        readonly status: "active" | "draft" | "obsolete" | "superseded";
        readonly scope: readonly string[];
        readonly labels: readonly string[];
        readonly confidence: "high" | "low" | "medium" | "verified";
        readonly assertions?: readonly {
            readonly id: string;
            readonly subject: string;
            readonly predicate: string;
            readonly object: {
                readonly kind: "reference";
                readonly reference: string;
            } | {
                readonly kind: "literal";
                readonly value: string | number | boolean;
                readonly datatype?: string | undefined;
                readonly language?: string | undefined;
                readonly unit?: string | undefined;
            } | {
                readonly kind: "unknown";
            } | {
                readonly kind: "none";
            };
            readonly annotation?: {
                readonly origin?: "authored" | "imported" | "inferred" | undefined;
                readonly reviewState?: "accepted" | "disputed" | "proposed" | "retracted" | "superseded" | undefined;
                readonly qualifiers?: readonly {
                    readonly predicate: string;
                    readonly value: {
                        readonly kind: "reference";
                        readonly reference: string;
                    } | {
                        readonly kind: "literal";
                        readonly value: string | number | boolean;
                        readonly datatype?: string | undefined;
                        readonly language?: string | undefined;
                        readonly unit?: string | undefined;
                    } | {
                        readonly kind: "unknown";
                    } | {
                        readonly kind: "none";
                    };
                }[] | undefined;
                readonly evidence?: readonly {
                    readonly reference: string;
                    readonly locator?: string | undefined;
                    readonly checksum?: string | undefined;
                }[] | undefined;
                readonly validFrom?: string | undefined;
                readonly validUntil?: string | undefined;
                readonly recordedAt?: string | undefined;
                readonly attributedTo?: string | undefined;
                readonly derivedFrom?: readonly string[] | undefined;
                readonly rule?: {
                    readonly id: string;
                    readonly version: string;
                } | undefined;
                readonly reason?: string | undefined;
            } | undefined;
        }[] | undefined;
        readonly reviewAfter?: string | undefined;
        readonly relations: {
            readonly buildsOn: readonly string[];
            readonly supersedes: readonly string[];
            readonly contradicts: readonly string[];
            readonly relatedTo: readonly string[];
            readonly implements: readonly string[];
            readonly constrains: readonly string[];
            readonly motivatedBy: readonly string[];
            readonly validatedBy: readonly string[];
        };
        readonly category: "investigations";
    }> & Pick<import("../../lib/types.ts").ReadObject, "assurance">)[];
    diagnostics: Record<string, unknown>[];
    source: {
        offset: number;
        maxScan: number;
        scanned: number;
        total: number | null;
        complete: boolean;
        exhausted: boolean;
        continuation: {
            offset: number;
        } | null;
        issues: SyncIssue[];
        issueCount: number;
        diagnosticCount: number;
        diagnosticsTruncated: boolean;
        snapshot: boolean;
    };
}>;
export type ScannedMemory = Awaited<ReturnType<typeof scanMemorySources>>["memories"][number];
export declare function memoryReference(stored: ScannedMemory): {
    id: string;
    checksum: string;
    path: string;
};
