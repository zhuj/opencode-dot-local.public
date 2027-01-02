import { type RepairOptions, type RepairResult } from "../lib/json-repair/index.ts";
import type { ObjectMutationChange } from "../lib/mutation-types.ts";
import { ObjectRegistry } from "../lib/registry.ts";
import type { BaseObject, FrameworkConfig, ObjectDefinition, ObjectFacade, ReadObject, SourceGraphSnapshot, SyncIssue } from "../lib/types.ts";
import { OWNER_BOUND_STORAGE } from "../lib/vault/owner-storage.ts";
import { type PlanningNodeCreationGuard, type PlanningRelationsWriteGuard } from "../subsystems/progress/mutations.ts";
import { type TaskCreationGuard } from "../subsystems/progress/queue/mutations.ts";
import type { TaskCreateRequest } from "../subsystems/progress/queue/requests.ts";
import type { PlanningNodeCreateRequest, PlanningRelationsUpdateRequest } from "../subsystems/progress/requests.ts";
import { type ModeledIntentReader } from "../subsystems/workflows/intent-target-reader.ts";
interface SourceRecordsObservation {
    readonly objects: readonly ReadObject[];
    readonly complete: boolean;
    readonly issues: readonly SyncIssue[];
}
export interface SourceObservation extends SourceRecordsObservation {
    readonly graph: SourceGraphSnapshot;
}
export interface DiagramSourceOptions {
    readonly readIntentTarget?: ModeledIntentReader;
    readonly config: FrameworkConfig;
    readonly projectRoot: string;
    readonly definitions: readonly ObjectDefinition[];
    /** The MCP host retains ownership of its already-started native runtime. */
    readonly facade?: ObjectFacade;
    /** Internal only: a supplied writer must have a factory-owned identity witness. */
    readonly [OWNER_BOUND_STORAGE]?: true;
}
export declare function repairRegisteredSource(registry: ObjectRegistry, request: {
    readonly type: string;
    readonly input: string | object;
    readonly options?: RepairOptions;
    readonly prepare?: (value: unknown) => unknown | Promise<unknown>;
}): Promise<RepairResult>;
type DiagramAdmission = Omit<DiagramSourceOptions, "definitions">;
/** Staged host preflight; does not start, transfer or publish through the supplied writer. */
export declare function preflightOwnerBoundDiagramSource(options: DiagramAdmission): Promise<void>;
/** Synchronous repository gate, before mount/bootstrap effects. */
export declare function assertOwnerBoundDiagramSource(options: DiagramAdmission): void;
export declare function createDiagramSource(options: DiagramSourceOptions): Promise<{
    config: FrameworkConfig;
    definitions: readonly ObjectDefinition<BaseObject>[];
    catalog: import("./source-catalog.ts").NativeSourceCatalog;
    definition: (type: string) => import("./source-catalog.ts").NativeSourceDefinition | undefined;
    encode: (type: string, value: unknown) => Record<string, unknown>;
    decode: (type: string, value: unknown) => BaseObject;
    prepare: (type: string, value: unknown, current?: BaseObject) => BaseObject;
    preview: (type: string, value: unknown) => Promise<BaseObject>;
    /** A no-write projection input, not a native receipt. The guarded writer remains authoritative. */
    candidate(type: string, value: unknown, body: string, existingPath?: string): {
        type: string;
        object: BaseObject;
        body: string;
        raw: string;
        path: string;
    };
    supportsLifecycle: (type: string) => boolean;
    repair: (type: string, input: string | object) => Promise<RepairResult>;
    sourceObservation: (types?: readonly string[], signal?: AbortSignal) => Promise<{
        objects: readonly ReadObject[];
        complete: boolean;
        issues: readonly SyncIssue[];
        graph: SourceGraphSnapshot;
    }>;
    sourceRecords: (types?: readonly string[], signal?: AbortSignal) => Promise<SourceRecordsObservation>;
    observeSearchSources: (type: string, signal?: AbortSignal) => Promise<import("../lib/types.ts").SearchSourceObservation>;
    sourceGraph(signal?: AbortSignal, types?: readonly string[]): Promise<SourceGraphSnapshot>;
    get: (type: string, id: string, signal?: AbortSignal) => Promise<ReadObject>;
    assertWritable(): void;
    /** Joint source transactions share the native writer's cross-process lease. */
    withMutationLock<T>(work: () => Promise<T>): Promise<T>;
    /** Reuse native lifecycle, claim, task and append-only guards before journal publication. */
    guardChange(type: string, id: string, expectedChecksum: string, change: ObjectMutationChange, now: Date): Promise<ObjectMutationChange>;
    create(type: string, object: unknown, body?: string, signal?: AbortSignal): Promise<import("../lib/types.ts").StoredObject<BaseObject>>;
    createTask: (request: TaskCreateRequest, beforeCreate?: TaskCreationGuard) => Promise<import("../lib/mutation-types.ts").ObjectMutationResult>;
    createPlanningNode: (request: PlanningNodeCreateRequest, beforeCreate?: PlanningNodeCreationGuard) => Promise<import("../lib/mutation-types.ts").ObjectMutationResult>;
    updatePlanningRelations: (request: PlanningRelationsUpdateRequest, beforeWrite?: PlanningRelationsWriteGuard) => Promise<import("../lib/mutation-types.ts").ObjectMutationResult>;
    replace(request: {
        readonly type: string;
        readonly id: string;
        readonly object: unknown;
        readonly body: string;
        readonly expectedChecksum: string;
    }): Promise<import("../lib/types.ts").StoredObject<BaseObject>>;
    delete(type: string, id: string, expectedChecksum: string): Promise<void>;
    search: (request: import("../lib/types.ts").SearchRequest, signal?: AbortSignal, fieldFilters?: readonly import("../lib/types.ts").SearchFieldFilter[]) => Promise<import("../lib/types.ts").SearchResponse>;
    resync: (signal?: AbortSignal) => Promise<import("../lib/types.ts").SyncReport>;
    status: () => Record<string, unknown>;
    close(): Promise<void>;
}>;
export type DiagramSource = Awaited<ReturnType<typeof createDiagramSource>>;
export {};
