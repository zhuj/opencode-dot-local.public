import type { ObjectFacade } from "../../../lib/types.ts";
import type { TaskContract } from "./contracts.ts";
/** Set only by a trusted application host, never from task tool arguments. */
export declare function configureTaskProjectRoot(facade: ObjectFacade, projectRoot: string): void;
export declare function getTaskProjectRoot(facade: ObjectFacade): string | undefined;
export declare function readTaskProject(facade: ObjectFacade, id: string, signal?: AbortSignal): Promise<{
    partial?: false;
    type: string;
    body: string;
    path: string;
    checksum: string;
    assurance?: import("../../../lib/types.ts").SourceIdentityAssurance;
    object: import("../../../lib/types.ts").BaseObject & {
        readonly id: string;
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
        readonly viewLinks?: readonly {
            readonly id: string;
            readonly modelId: string;
            readonly viewId: string;
            readonly label?: string | undefined;
        }[] | undefined;
        readonly relations: {
            readonly partOf: string | null;
        };
    };
}>;
export declare function readTaskMembership(facade: ObjectFacade, task: Pick<TaskContract, "queueId">, signal?: AbortSignal): Promise<{
    queue: {
        partial?: false;
        type: string;
        body: string;
        path: string;
        checksum: string;
        assurance?: import("../../../lib/types.ts").SourceIdentityAssurance;
        object: import("../../../lib/types.ts").BaseObject & {
            readonly name: string;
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
            readonly title: string;
            readonly status: "active" | "archived";
            readonly relations: {
                readonly project: string;
            };
        };
    };
    project: {
        partial?: false;
        type: string;
        body: string;
        path: string;
        checksum: string;
        assurance?: import("../../../lib/types.ts").SourceIdentityAssurance;
        object: import("../../../lib/types.ts").BaseObject & {
            readonly id: string;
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
            readonly viewLinks?: readonly {
                readonly id: string;
                readonly modelId: string;
                readonly viewId: string;
                readonly label?: string | undefined;
            }[] | undefined;
            readonly relations: {
                readonly partOf: string | null;
            };
        };
    };
}>;
