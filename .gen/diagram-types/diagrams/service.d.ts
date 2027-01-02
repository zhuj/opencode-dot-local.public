import { z } from "zod";
import { type ChangeSet, type Diagnostic, type ModelDocument, type ModelRepository, type ModelSnapshot, type Operation, type PlatformService, type PreparedChangeDetails, type PreparedChangePreview, type PreparedChangeReadOptions, type PreparedChangeReceipt, type PreparedChangeResult, type PreviewResult, type Profile, type RelationshipOption, type RelationshipPorts, type SafeCopyRequest, type SafeCopyResult, type ViewSource } from "./contracts.js";
import { type SourcePerformanceReporter } from "./dot-local/performance.js";
import { type GraphQueryRequest, type GraphQueryResult, type GraphQuerySelection } from "./graph-query.js";
import { ProfileRegistry } from "./profiles.js";
import { type SnapshotReceipt } from "./snapshot-delta.js";
import { type SnapshotVersion } from "./snapshot-order.js";
import type { ViewReconciliationApplyRequest, ViewReconciliationRequest } from "./view-evolution/contracts.js";
import { type ViewQueryRunner } from "./view-source-evaluation.js";
export interface ModelServiceOptions {
    geometryFlushDelayMs?: number;
    preparedChangeTtlMs?: number;
    queryRunner?: ViewQueryRunner;
    /** @deprecated Retained for caller compatibility; source refresh is explicit and these options have no effect. */
    dynamicViews?: boolean;
    dynamicViewIdleMs?: number;
    dynamicViewChangeDelayMs?: number;
    onPerformance?: SourcePerformanceReporter;
}
export type ModelQueryResult = GraphQueryResult & {
    modelId: string;
    revision: number;
    checksum: string;
};
export declare class ModelService implements PlatformService {
    readonly repository: ModelRepository;
    readonly registry: ProfileRegistry;
    private readonly listeners;
    private readonly metadataListeners;
    private readonly receiptBases;
    private readonly observed;
    private readonly notifications;
    private readonly projectedNotifications;
    private stopWatching?;
    private readonly geometry;
    private readonly performanceTrace;
    private readonly preparedChangeTtlMs?;
    private readonly queryRunner;
    private readonly refreshes;
    private readonly lifetime;
    private readonly sourceBackground;
    private readonly viewEvolution;
    private disposed;
    constructor(repository: ModelRepository, registry?: ProfileRegistry, options?: ModelServiceOptions);
    profiles(): Profile[];
    getProfile(id: string, version?: string): Profile;
    getModelProfile(document: ModelDocument): Profile;
    listModels(): Promise<import("./contracts.js").ModelSummary[]>;
    storageIssues(): Diagnostic[];
    noteEditorActivity(id: string, clientId: string, active: boolean): void;
    /** Read-only proposals cannot enqueue automatic view evolution. */
    getModelForPreview(id: string): Promise<ModelSnapshot>;
    getModel(id: string): Promise<ModelSnapshot>;
    planViewReconciliation(id: string, input: ViewReconciliationRequest, options?: {
        signal?: AbortSignal;
    }): Promise<import("./view-evolution/contracts.js").ViewReconciliationPlan>;
    applyViewReconciliation(id: string, input: ViewReconciliationApplyRequest): Promise<import("./view-evolution/contracts.js").ViewReconciliationApplied>;
    viewEvolutionStatus(id: string, viewIds?: readonly string[]): Promise<import("./view-evolution/contracts.js").ViewEvolutionStatus[]>;
    listViewUpdateReceipts(id: string, limit?: number): Promise<import("./view-evolution/contracts.js").ViewReconciliationActivity[]>;
    getViewUpdateReceipt(id: string, requestId: string): Promise<import("./view-evolution/contracts.js").ViewReconciliationReceipt | null>;
    revertViewReconciliation(id: string, input: {
        receiptId: string;
        requestId: string;
    }): Promise<import("./view-evolution/contracts.js").ViewReconciliationApplied>;
    private rememberReceiptBase;
    /** Negotiated HTTP optimization; cache misses keep the ordinary full receipt. */
    applyDelta(id: string, input: ChangeSet, publicationKey?: string): Promise<SnapshotReceipt>;
    queryModel(id: string, input: GraphQueryRequest, viewId?: string, options?: {
        signal?: AbortSignal;
    }): Promise<ModelQueryResult>;
    querySchema(id: string, options?: {
        cardOffset?: number;
        cardLimit?: number;
    }): Promise<{
        engine: {
            language: "jq";
            version: "1.8.2";
            packageVersion: "3.0.0-jq-1.8.2";
            contractVersion: 1;
            wasmSha256: "27d493c06601e9cbc7112ef4198ee71a0dc3e9c9a4a1754e73888841da6c450a";
        };
        limits: {
            expressionCharacters: 1048576;
            sourceExpressionCharacters: 65536;
            inputBytes: number;
            outputBytes: number;
            diagnosticBytes: number;
            results: 250000;
            memoryBytes: number;
            timeoutMs: 15000;
            maximumTimeoutMs: 60000;
            queue: 16;
        };
        requestSchema: z.core.ZodStandardJSONSchemaPayload<z.ZodObject<{
            expression: z.ZodString;
            resultKind: z.ZodOptional<z.ZodEnum<{
                json: "json";
                selection: "selection";
            }>>;
            parameters: z.ZodOptional<z.ZodPipe<z.ZodUnknown, z.ZodTransform<import("./contracts.js").ObjectMetadata, unknown>>>;
            language: z.ZodOptional<z.ZodLiteral<"jq">>;
            outputFormat: z.ZodOptional<z.ZodEnum<{
                json: "json";
                yaml: "yaml";
            }>>;
            context: z.ZodOptional<z.ZodObject<{
                now: z.ZodNumber;
            }, z.core.$strict>>;
        }, z.core.$strict>>;
        inputSchema: {
            $schema: string;
            $id: string;
            type: string;
            required: string[];
            $defs: {
                json: {
                    anyOf: ({
                        type: string[];
                        items?: undefined;
                        additionalProperties?: undefined;
                    } | {
                        type: string;
                        items: {
                            $ref: string;
                        };
                        additionalProperties?: undefined;
                    } | {
                        items?: undefined;
                        type: string;
                        additionalProperties: {
                            $ref: string;
                        };
                    })[];
                };
            };
            properties: {
                contractVersion: {
                    const: number;
                };
                model: {
                    type: string;
                    required: string[];
                    properties: {
                        id: {
                            type: string;
                        };
                        name: {
                            type: string;
                        };
                        revision: {
                            type: string;
                            minimum: number;
                        };
                    };
                };
                scope: {
                    type: string;
                    required: string[];
                    properties: {
                        kind: {
                            enum: string[];
                        };
                        viewId: {
                            type: string;
                        };
                    };
                };
                context: {
                    type: string;
                    required: string[];
                    properties: {
                        now: {
                            type: string;
                            description: string;
                        };
                    };
                };
                nodes: {
                    type: string;
                    items: {
                        type: string;
                        required: string[];
                        properties: {
                            id: {
                                type: string;
                                description: string;
                            };
                            type: {
                                type: string;
                            };
                            title: {
                                type: string;
                                description: string;
                            };
                            label: {
                                type: string;
                            };
                            subsystem: {
                                type: string;
                            };
                            properties: {
                                type: string;
                                additionalProperties: {
                                    $ref: string;
                                };
                            };
                            metadata: {
                                type: string;
                                additionalProperties: {
                                    $ref: string;
                                };
                            };
                            tags: {
                                type: string;
                                additionalProperties: {
                                    type: string;
                                };
                            };
                            flex: {
                                type: string;
                                items: {
                                    type: string;
                                    required: string[];
                                    properties: {
                                        type: {
                                            type: string;
                                        };
                                        card: {
                                            type: string;
                                            additionalProperties: {
                                                $ref: string;
                                            };
                                        };
                                        schemaVersion: {
                                            type: string;
                                            minimum: number;
                                        };
                                        updatedAt: {
                                            type: string;
                                        };
                                    };
                                };
                            };
                            text: {
                                type: string;
                                items: {
                                    type: string;
                                };
                                description: string;
                            };
                            source: {
                                type: string;
                                required: string[];
                                properties: {
                                    systemId: {
                                        type: string;
                                    };
                                    kind: {
                                        type: string;
                                    };
                                };
                            };
                            kind: {
                                const: string;
                            };
                            ports: {
                                type: string;
                                items: {
                                    type: string;
                                };
                            };
                        };
                    };
                };
                edges: {
                    type: string;
                    items: {
                        type: string;
                        required: string[];
                        properties: {
                            id: {
                                type: string;
                                description: string;
                            };
                            type: {
                                type: string;
                            };
                            title: {
                                type: string;
                                description: string;
                            };
                            label: {
                                type: string;
                            };
                            subsystem: {
                                type: string;
                            };
                            properties: {
                                type: string;
                                additionalProperties: {
                                    $ref: string;
                                };
                            };
                            metadata: {
                                type: string;
                                additionalProperties: {
                                    $ref: string;
                                };
                            };
                            tags: {
                                type: string;
                                additionalProperties: {
                                    type: string;
                                };
                            };
                            flex: {
                                type: string;
                                items: {
                                    type: string;
                                    required: string[];
                                    properties: {
                                        type: {
                                            type: string;
                                        };
                                        card: {
                                            type: string;
                                            additionalProperties: {
                                                $ref: string;
                                            };
                                        };
                                        schemaVersion: {
                                            type: string;
                                            minimum: number;
                                        };
                                        updatedAt: {
                                            type: string;
                                        };
                                    };
                                };
                            };
                            text: {
                                type: string;
                                items: {
                                    type: string;
                                };
                                description: string;
                            };
                            source: {
                                type: string;
                                required: string[];
                                properties: {
                                    systemId: {
                                        type: string;
                                    };
                                    kind: {
                                        type: string;
                                    };
                                };
                            };
                            kind: {
                                const: string;
                            };
                            sourceId: {
                                type: string;
                            };
                            targetId: {
                                type: string;
                            };
                            sourcePortId: {
                                type: string;
                            };
                            targetPortId: {
                                type: string;
                            };
                        };
                    };
                };
                flexCardTypes: {
                    type: string;
                    additionalProperties: {
                        type: string;
                    };
                    description: string;
                };
            };
        };
        sourceRulesSchema: z.core.ZodStandardJSONSchemaPayload<z.ZodArray<z.ZodObject<{
            id: z.ZodString;
            name: z.ZodOptional<z.ZodString>;
            viewTypeId: z.ZodOptional<z.ZodString>;
            enabled: z.ZodOptional<z.ZodBoolean>;
            nodeFilters: z.ZodOptional<z.ZodArray<z.ZodObject<{
                field: z.ZodEnum<{
                    expression: "expression";
                    flex: "flex";
                    id: "id";
                    metadata: "metadata";
                    properties: "properties";
                    tags: "tags";
                    text: "text";
                    title: "title";
                    type: "type";
                }>;
                path: z.ZodOptional<z.ZodArray<z.ZodString>>;
                operator: z.ZodEnum<{
                    contains: "contains";
                    equals: "equals";
                    exists: "exists";
                    gt: "gt";
                    gte: "gte";
                    lt: "lt";
                    lte: "lte";
                    matches: "matches";
                    notContains: "notContains";
                    notEquals: "notEquals";
                    notExists: "notExists";
                }>;
                value: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>>;
                caseSensitive: z.ZodOptional<z.ZodBoolean>;
            }, z.core.$strict>>>;
            edgeFilters: z.ZodOptional<z.ZodArray<z.ZodObject<{
                field: z.ZodEnum<{
                    expression: "expression";
                    flex: "flex";
                    id: "id";
                    metadata: "metadata";
                    properties: "properties";
                    tags: "tags";
                    text: "text";
                    title: "title";
                    type: "type";
                }>;
                path: z.ZodOptional<z.ZodArray<z.ZodString>>;
                operator: z.ZodEnum<{
                    contains: "contains";
                    equals: "equals";
                    exists: "exists";
                    gt: "gt";
                    gte: "gte";
                    lt: "lt";
                    lte: "lte";
                    matches: "matches";
                    notContains: "notContains";
                    notEquals: "notEquals";
                    notExists: "notExists";
                }>;
                value: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodNull]>>;
                caseSensitive: z.ZodOptional<z.ZodBoolean>;
            }, z.core.$strict>>>;
            expression: z.ZodOptional<z.ZodString>;
            recipe: z.ZodOptional<z.ZodObject<{
                id: z.ZodString;
                version: z.ZodNumber;
                parameters: z.ZodPreprocess<z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodString, z.ZodNumber, z.ZodBoolean, z.ZodArray<z.ZodString>, z.ZodNull]>>, unknown>;
                nodeTypeIds: z.ZodArray<z.ZodString>;
                edgeTypeIds: z.ZodArray<z.ZodString>;
                queryDigest: z.ZodOptional<z.ZodString>;
            }, z.core.$strict>>;
        }, z.core.$strict>>>;
        selectionSchema: {
            type: string;
            required: string[];
            additionalProperties: boolean;
            properties: {
                nodeIds: {
                    type: string;
                    items: {
                        type: string;
                    };
                };
                edgeIds: {
                    type: string;
                    items: {
                        type: string;
                    };
                };
            };
        };
        semantics: {
            identities: string;
            selection: string;
            sources: string;
            attributes: string;
            environment: string;
        };
        examples: ({
            name: string;
            expression: string;
            resultKind: string;
            parameters?: undefined;
        } | {
            name: string;
            expression: string;
            parameters: {
                team: string;
                owner?: undefined;
            };
            resultKind: string;
        } | {
            name: string;
            expression: string;
            parameters: {
                team?: undefined;
                owner: string;
            };
            resultKind: string;
        })[];
        profile: {
            id: string;
            version: string;
            nodeTypes: {
                id: string;
                label: string;
                systemId: string;
            }[];
            edgeTypes: {
                id: string;
                label: string;
                systemId: string;
            }[];
            viewTypes: {
                id: string;
                label: string;
            }[];
        };
        cardTypeNames: string[];
        flexCardTypes: {
            [k: string]: import("./contracts.js").FlexCardType;
        };
        cardTypesPage: {
            offset: number;
            limit: number;
            total: number;
            nextOffset: number | null;
        };
        modelId: string;
        revision: number;
        checksum: string;
    }>;
    queryQuick(id: string, quick: {
        text?: string;
        type?: string;
        kind?: "node" | "edge";
    }, viewId?: string, options?: {
        signal?: AbortSignal;
    }): Promise<{
        snapshot: ModelSnapshot;
        profile: Profile;
        result: GraphQueryResult & {
            selection: GraphQuerySelection;
        };
    }>;
    setViewSources(id: string, viewId: string, request: Pick<ChangeSet, "expectedRevision" | "expectedChecksum"> & {
        sources: ViewSource[];
    }, options?: {
        signal?: AbortSignal;
    }): Promise<ModelSnapshot>;
    /** Refresh only the requested view; concurrent callers for that view share guarded derived work. */
    refreshViewSources(id: string, viewId: string, options?: {
        signal?: AbortSignal;
    }): Promise<ModelSnapshot>;
    private observeViewSources;
    private evaluateOperations;
    private sourceNoop;
    private assertEvaluationProfile;
    private runSourceRefresh;
    createModel(input: Parameters<PlatformService["createModel"]>[0]): Promise<ModelSnapshot>;
    copyWithUnifiedSafe(sourceId: string, input: SafeCopyRequest): Promise<SafeCopyResult>;
    preview(id: string, input: ChangeSet): Promise<PreviewResult>;
    apply(id: string, input: ChangeSet, options?: {
        signal?: AbortSignal;
        reviewProfileDigest?: string;
    }): Promise<ModelSnapshot>;
    private queueChange;
    prepareChanges(id: string, input: ChangeSet, options?: {
        maxBytes?: number;
        reviewProfileDigest?: string;
    }): Promise<PreparedChangePreview>;
    applyPreparedChanges(id: string, request: {
        changeSetId: string;
        requestId: string;
    }): Promise<PreparedChangeResult>;
    getPreparedChange(id: string, changeSetId: string, options?: PreparedChangeReadOptions): Promise<PreparedChangeDetails>;
    getChangeReceipt(id: string, requestId: string): Promise<PreparedChangeReceipt | null>;
    private commit;
    flushGeometry(id?: string): Promise<void>;
    withMandatoryWrite<T>(id: string, work: () => Promise<T>): Promise<T>;
    private reviewedSnapshotTransform;
    /** Prepare the already-reviewed result, retaining repository source guards and exact-byte receipts. */
    prepareReviewedSnapshot(id: string, input: {
        before: ModelSnapshot;
        proposed: ModelDocument;
        profileDigest: string;
        operations: Operation[];
    }): Promise<PreparedChangePreview>;
    /** Apply a private frozen review through the repository's existing idempotent prepared writer. */
    applyReviewedSnapshotChanges(id: string, request: {
        changeSetId: string;
        requestId: string;
    }, input: {
        before: ModelSnapshot;
        proposed: ModelDocument;
        profileDigest: string;
        operations: Operation[];
    }): Promise<PreparedChangeResult>;
    /** Internal frozen-state commit for reviewed authored plans. No public request accepts a replacement document. */
    commitReviewedSnapshot(id: string, input: {
        before: ModelSnapshot;
        proposed: ModelDocument;
        profileDigest: string;
    }): Promise<ModelSnapshot>;
    close(): Promise<void>;
    private applyModelOperations;
    private assertExpected;
    validate(id: string): Promise<Diagnostic[]>;
    allowedTargets(id: string, edgeType: string, sourceId: string, sourcePortId?: string): Promise<{
        targetId: string;
        allowed: boolean;
        reason?: string;
    }[]>;
    checkRelationship(id: string, edgeType: string, sourceId: string, targetId: string, ports?: RelationshipPorts): Promise<{
        allowed: boolean;
        reason?: string;
    }>;
    relationshipOptions(id: string, sourceId: string, targetId: string, ports?: RelationshipPorts): Promise<RelationshipOption[]>;
    subscribe(listener: (id: string, snapshot: ModelSnapshot) => void): () => void;
    subscribeMetadata(listener: (id: string, version: SnapshotVersion, persistence?: ModelSnapshot["persistence"]) => void): () => void;
    private publish;
    startWatching(): Promise<void>;
    dispose(): void;
}
export declare function loadProfileDirectory(registry: ProfileRegistry, directory?: string): Promise<void>;
