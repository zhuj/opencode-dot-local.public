import type { ObjectMutationReceipt } from "../../lib/mutation-types.ts";
import type { TaskCreateRequest } from "../../subsystems/progress/queue/requests.ts";
import type { PlanningNodeCreateRequest, PlanningRelationsUpdateRequest } from "../../subsystems/progress/requests.ts";
import type { Diagnostic, ModelSnapshot, ModelSummary } from "../contracts.js";
export type { PlanningNodeCreateRequest } from "../../subsystems/progress/requests.ts";
export { PlanningNodeCreateRequestSchema } from "../../subsystems/progress/requests.ts";
export interface StorageSummary extends ModelSummary {
    storagePath: string;
    storageKind: "dot-local";
}
export interface SourceTypeSummary {
    name: string;
    directory: string;
    description: string;
    group: string;
}
export interface SourceObject {
    type: string;
    id: string;
    entityId: string;
    object: Record<string, unknown>;
    body: string;
    path: string;
    checksum: string;
    partial: boolean;
    issues?: readonly {
        code: string;
        message: string;
    }[];
}
export interface SourceList {
    objects: SourceObject[];
    total: number;
    offset: number;
    limit: number;
    /** Native observation token pinning one snapshot across pages (R4-E1). */
    observationToken?: string;
}
export interface SourceInput {
    type: string;
    object: Record<string, unknown>;
    body?: string;
}
export interface SourceUpdate {
    object: Record<string, unknown>;
    body: string;
    expectedChecksum: string;
}
export interface SourcePatch {
    patch: Record<string, unknown>;
    body?: string;
    expectedChecksum: string;
}
export interface BlockedProjection {
    committed: true;
    projection: {
        status: "blocked";
        code: string;
        message: string;
    };
    snapshot?: never;
}
export type SourceMutationResult = {
    source: SourceObject;
    snapshot: ModelSnapshot;
} | (BlockedProjection & {
    receipt: Pick<SourceObject, "type" | "id" | "checksum">;
    source?: never;
});
export type PlanningTaskMutationResult = SourceMutationResult & {
    mutationReceipt: ObjectMutationReceipt;
};
export type PlanningNodeMutationResult = SourceMutationResult & {
    mutationReceipt: ObjectMutationReceipt;
};
export type PlanningRelationsMutationResult = SourceMutationResult & {
    mutationReceipt: ObjectMutationReceipt;
};
export type SourceDeletionResult = {
    deleted: true;
} & ({
    snapshot: ModelSnapshot;
} | BlockedProjection);
export interface StorageStatus {
    id: string;
    path: string;
    sourceOfTruth: "filesystem";
    configPath: string;
    viewsPath: string;
    index: Record<string, unknown>;
    upstream: Record<string, unknown>;
    git: Record<string, unknown>;
    issues: Diagnostic[];
    restartRequired: boolean;
}
export interface IndexQuery {
    table: string;
    columns?: string[];
    where?: readonly {
        field: string;
        op: string;
        value?: unknown;
        path?: (string | number)[];
    }[];
    limit?: number;
    offset?: number;
}
export interface StorageBackend {
    listStorages(): Promise<StorageSummary[]>;
    storageStatus(storageId: string): Promise<StorageStatus>;
    sourceTypes(storageId: string): Promise<SourceTypeSummary[]>;
    sourceSchema(storageId: string, type: string): Promise<Record<string, unknown>>;
    listSources(storageId: string, options?: {
        type?: string;
        text?: string;
        limit?: number;
        offset?: number;
    }): Promise<SourceList>;
    getSource(storageId: string, type: string, id: string): Promise<SourceObject>;
    createSource(storageId: string, input: SourceInput): Promise<SourceMutationResult>;
    createPlanningTask?(storageId: string, request: TaskCreateRequest): Promise<PlanningTaskMutationResult>;
    createPlanningNode?(storageId: string, request: PlanningNodeCreateRequest): Promise<PlanningNodeMutationResult>;
    updatePlanningRelations?(storageId: string, request: PlanningRelationsUpdateRequest): Promise<PlanningRelationsMutationResult>;
    updateSource(storageId: string, type: string, id: string, input: SourceUpdate): Promise<SourceMutationResult>;
    patchSource(storageId: string, type: string, id: string, input: SourcePatch): Promise<SourceMutationResult>;
    /** Reviewed native changes guard the entire observed model and the owning source under one lease. */
    patchSourceGuarded?(storageId: string, type: string, id: string, input: SourcePatch & {
        expectedRevision: number;
        expectedModelChecksum: string;
        unsetPaths?: string[][];
    }): Promise<SourceMutationResult & {
        before: ModelSnapshot;
    }>;
    deleteSource(storageId: string, type: string, id: string, expectedChecksum: string): Promise<SourceDeletionResult>;
    previewSource(storageId: string, type: string, input: unknown, repair?: boolean): Promise<Record<string, unknown>>;
    searchStorage(storageId: string, request: {
        query: string;
        mode?: "fulltext" | "semantic" | "hybrid";
        types?: string[];
        topN?: number;
    }): Promise<Record<string, unknown>>;
    indexTables(storageId: string): Promise<unknown[]>;
    queryIndex(storageId: string, query: IndexQuery): Promise<Record<string, unknown>>;
    rebuildIndex(storageId: string): Promise<StorageStatus>;
}
