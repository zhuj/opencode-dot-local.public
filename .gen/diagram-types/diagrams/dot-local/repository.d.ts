import { type DiagramSourceOptions } from "../../app/diagram-source.ts";
import { type SearchReranker } from "../../lib/search-rerank.ts";
import type { FrameworkConfig } from "../../lib/types.ts";
import type { TaskCreateRequest } from "../../subsystems/progress/queue/requests.ts";
import type { PlanningNodeCreateRequest, PlanningRelationsUpdateRequest } from "../../subsystems/progress/requests.ts";
import { type ChangeSet, type Diagnostic, type ModelDocument, type ModelRepository, type ModelSnapshot, type ModelSourceScope, type ModelTransactionOptions, type Operation, type PreparedChangeDetails, type PreparedChangeInput, type PreparedChangeOptions, type PreparedChangePreview, type PreparedChangeReadOptions, type PreparedChangeReceipt, type PreparedChangeResult, type PreviewResult, type Profile, type ViewSourceObservation } from "../contracts.js";
import type { ObjectMergePlan, ObjectMergeRequest } from "../object-merge/contracts.js";
import type { NativePreparedMerge } from "../object-merge/native-contracts.js";
import { ProfileRegistry } from "../profiles.js";
import { type SourcePerformanceReporter } from "./performance.js";
import { type SourceChange, SourceFiles } from "./source-files.js";
import type { IndexQuery, PlanningNodeMutationResult, PlanningRelationsMutationResult, PlanningTaskMutationResult, SourceDeletionResult, SourceInput, SourceList, SourceMutationResult, SourceObject, SourcePatch, SourceReadOptions, SourceUpdate, StorageBackend, StorageSearchRequest, StorageStatus, StorageSummary } from "./storage-contracts.js";
export interface DotLocalRepositoryOptions {
    /** May tighten, never expand, the diagram document's projection limits. */
    projectionLimits?: {
        entities?: number;
        relationships?: number;
    };
    storageParent?: string;
    primarySource?: Omit<DiagramSourceOptions, "definitions">;
    /** Project-owned semantic sources live under objects/graph, shared across models. */
    objectRoot?: string;
    /** Open only existing, operator-selected legacy manifests and honor their runtime settings. */
    trustLegacyStorage?: boolean;
    /** Optional structured stage timings; OBJECT_MCP_TRACE_PERFORMANCE=1 logs them to stderr. */
    onPerformance?: SourcePerformanceReporter;
    /** Diagram source commits acknowledge before rebuilding disposable query tables. */
    deferIndex?: boolean;
    /** Quiet interval before optional derived-index publication; zero is useful for hosts/tests. */
    indexIdleMs?: number;
    /** Trusted host injection only; never resolved from a storage manifest. */
    searchReranker?: SearchReranker;
}
/** Filesystem writes are authoritative; reads include committed data while derived SQLite work waits. */
export declare class DotLocalRepository implements ModelRepository, StorageBackend {
    readonly registry: ProfileRegistry;
    private readonly options;
    private readonly mounts;
    private readonly nativeReadBatches;
    private readonly discoveredMountPaths;
    private readonly listeners;
    private readonly ready;
    private readonly configuredPaths;
    private readonly explicitMountPaths;
    private readonly parent;
    private primary?;
    private profilelessConversion?;
    private explicitParentPath?;
    private closed;
    private closing?;
    private readonly active;
    private readonly background;
    private readonly creating;
    private openingIssues;
    private discoveryIssues;
    private discovery?;
    private readonly performanceTrace;
    private readonly parsedSources;
    constructor(paths: readonly string[], registry?: ProfileRegistry, options?: DotLocalRepositoryOptions);
    private initialize;
    private withModelParent;
    /** Reopen app-created children of the configured parent; arbitrary sibling projects stay explicit mounts. */
    private discoverCreatedStorages;
    private mount;
    private resyncPeers;
    private availableProfiles;
    resolveProfiles(): Profile[];
    resolveModelProfiles(modelId: string): Profile[];
    resolveModelProfile(document: ModelDocument): Profile;
    /** Keep resources alive through publication, not just the native call inside it. */
    private admitted;
    private usingMount;
    private withJointNativeLease;
    private mountedChildAdmission;
    /** Across MCP and HTTP processes, take the primary diagram lock before a shared model lock. */
    private withWriteLock;
    /** One recoverable journal covers shared domain records and the requesting model's layout. */
    private ownedChanges;
    private commitSources;
    private validateSourceChanges;
    /** A semantic write must be valid for every projection sharing its source domain. */
    private checkDomainSourcePeers;
    /** Foreground intent postpones optional derivation; reads never call this. */
    noteActivity(id: string): void;
    /** Browser activity is advisory and expires even if the client disconnects without an idle event. */
    noteEditorActivity(id: string, clientId: string, active: boolean): void;
    private indexDueAt;
    private touchIndexActivity;
    private armDeferredIndex;
    private clearDeferredIndex;
    private runDeferredIndex;
    private drainDeferredIndex;
    /** Explicit query/maintenance barrier. Ordinary model reads use committed data immediately. */
    flushDerivedIndex(id: string): Promise<void>;
    private mounted;
    private readManifest;
    private observe;
    private sameObservationInputs;
    /** Independent source rows remain repairable even when graph validation/capacity fails. */
    private publishNativeObservation;
    private syncNativeProjection;
    private pendingNativeIndex;
    private parseFile;
    /** Every reader and writer projects the same normalized observation; it never edits source data. */
    private project;
    private buildProjection;
    get(id: string): Promise<ModelSnapshot>;
    getViewSourceSnapshot(id: string): Promise<ViewSourceObservation>;
    /** Explicit consistency barrier for maintenance and deterministic external-edit workflows. */
    reconcile(id: string): Promise<ModelSnapshot>;
    private committedAtRead;
    private readProjection;
    private readPublished;
    list(): Promise<StorageSummary[]>;
    listStorages(): Promise<StorageSummary[]>;
    /**
     * Mount paths independent of projection success (retired-primary
     * migration reads). R3-E3: discovery only — never awaits `ready`,
     * whose rejection by a failed projection would hide every mount.
     */
    listStoragePaths(): Promise<readonly {
        readonly id: string;
        readonly path: string;
        readonly sourceRoot?: string;
    }[]>;
    /** Internal migration handoff; do not reconstruct a writer from an unadmitted manifest. */
    conversionSourceOwner(id: string): {
        path: string;
        config: FrameworkConfig;
        files: SourceFiles;
        objectFiles: SourceFiles;
        ownerBound?: true;
        withDiagramLease: <T>(work: () => Promise<T>) => Promise<T>;
        checkDiagramTargets: (paths: readonly string[]) => Promise<void>;
        commit: (changes: readonly SourceChange[]) => Promise<void>;
    } | undefined;
    private scanStorages;
    getIssues(): Diagnostic[];
    create(input: ModelDocument, sourceScope?: ModelSourceScope): Promise<ModelSnapshot>;
    private createStorage;
    private pendingIndex;
    /** Called under the source lock, including publication, for both writes and filesystem events. */
    private projectAndPublish;
    private observationFingerprints;
    private projectionInput;
    private syncProjection;
    private indexReady;
    private publishObserved;
    /** Independent promises: SQLite never holds a transaction across source file I/O. */
    private commitPreparedProjection;
    private commitThenDeferProjection;
    /** Project exact bytes prepared for a durable commit, retaining all unchanged source observations. */
    private projectChanges;
    private projectNativeChange;
    private transactionBase;
    private rejectChangedSource;
    /** Include retained placements while planning. Visibility filtering is only a read projection. */
    private rawMergeViews;
    private nativeMergeReadSet;
    assertEvolutionArtifactWrite(id: string): Promise<void>;
    private mergeNativeObservation;
    private mergeSourceChanges;
    private jointMergeChanges;
    /** Canonical native fields, Markdown, authored objects and every shared model view use one reviewed journal. */
    prepareObjectMerge(id: string, input: ObjectMergeRequest): Promise<{
        plan: ObjectMergePlan;
        prepared?: NativePreparedMerge;
        proposedChecksum?: string;
    }>;
    /** Check older reviewed plans against today's route policy before the outer journal links intent. */
    checkPreparedObjectMergePublication(id: string, prepared: NativePreparedMerge): Promise<void>;
    private assertPreparedObjectMergeIdentity;
    /** Apply only the stored exact bytes. Never rerun a merge or a view query during publication. */
    applyPreparedObjectMerge(id: string, request: {
        prepared: NativePreparedMerge;
        planId: string;
        requestId: string;
    }): Promise<{
        before: ModelSnapshot;
        snapshot: ModelSnapshot;
        receipt: {
            requestId: string;
            payloadHash: string;
            changeSetId: string;
            workspaceId: string;
            modelId: string;
            operationsDigest: string;
            validationDigest: string;
            baseRevision: number;
            baseChecksum: string;
            revision: number;
            checksum: string;
            recordedAt: string;
            source: "committed";
            viewIds?: string[];
            omittedViewIds?: number;
            peers: {
                modelId: string;
                baseChecksum: string;
                checksum: string;
                revision: number;
            }[];
        };
        replayed: boolean;
        projection: {
            status: "unknown";
            revision?: undefined;
            checksum?: undefined;
        };
    } | {
        before: ModelSnapshot;
        snapshot: ModelSnapshot;
        receipt: {
            requestId: string;
            payloadHash: string;
            changeSetId: string;
            workspaceId: string;
            modelId: string;
            operationsDigest: string;
            validationDigest: string;
            baseRevision: number;
            baseChecksum: string;
            revision: number;
            checksum: string;
            recordedAt: string;
            source: "committed";
            viewIds?: string[];
            omittedViewIds?: number;
            peers: {
                modelId: string;
                baseChecksum: string;
                checksum: string;
                revision: number;
            }[];
        };
        replayed: boolean;
        projection: {
            status: "fresh" | "pending" | "unknown";
            revision: number;
            checksum: string;
        };
    }>;
    private assertTypeConversionSafety;
    private prepareTransaction;
    previewTransaction(id: string, expectedRevision: number, expectedChecksum: string, transform: (document: ModelDocument) => ModelDocument, options?: ModelTransactionOptions): Promise<PreviewResult>;
    transact(id: string, expectedRevision: number, expectedChecksum: string, transform: (document: ModelDocument) => ModelDocument, options?: ModelTransactionOptions): Promise<ModelSnapshot>;
    prepareChanges(id: string, change: ChangeSet, transform: (document: ModelDocument) => ModelDocument, options?: PreparedChangeOptions): Promise<PreparedChangePreview>;
    private preparedForMount;
    getPreparedChange(id: string, changeSetId: string, options?: PreparedChangeReadOptions): Promise<PreparedChangeDetails>;
    getPreparedChangeInput(id: string, changeSetId: string): Promise<PreparedChangeInput>;
    getChangeReceipt(id: string, requestId: string): Promise<PreparedChangeReceipt | null>;
    applyPreparedChanges(id: string, request: {
        changeSetId: string;
        requestId: string;
    }, transform: (document: ModelDocument, operations: Operation[]) => ModelDocument): Promise<PreparedChangeResult & {
        snapshot?: ModelSnapshot;
    }>;
    watchChanges(callback: (id: string, snapshot?: ModelSnapshot) => void): Promise<() => void>;
    storageStatus(storageId: string): Promise<StorageStatus>;
    private mountedStatus;
    private statusAtObservation;
    /** Source scopes are mounted independently of graph publication health. */
    sourceStorageIds(): Promise<string[]>;
    sourceTypes(storageId: string, ordinaryNative?: boolean): Promise<import("./storage-contracts.js").SourceTypeSummary[]>;
    private sourceProfile;
    private domainSources;
    private requireDomainSource;
    sourceSchema(storageId: string, type: string): Promise<Record<string, unknown>>;
    private mountedSchema;
    private source;
    private unavailableNativeRead;
    private observeNativeRead;
    private readNativeObservation;
    private nativeReadsForType;
    private readCurrentNative;
    private conflictingNativeRead;
    private committedSourceRead;
    private mixedReadAuthoredSources;
    private currentSourcePage;
    getSource(storageId: string, type: string, id: string, options?: SourceReadOptions): Promise<SourceObject>;
    listSources(storageId: string, options?: NonNullable<Parameters<StorageBackend["listSources"]>[1]>): Promise<SourceList>;
    private mountedSources;
    createSource(storageId: string, input: SourceInput): Promise<SourceMutationResult>;
    /** Create one canonical queued task; planning membership is a separate guarded graph edit. */
    createPlanningTask(storageId: string, request: TaskCreateRequest): Promise<PlanningTaskMutationResult>;
    /** Create one native planning record; diagram placement is a separate guarded graph edit. */
    createPlanningNode(storageId: string, request: PlanningNodeCreateRequest): Promise<PlanningNodeMutationResult>;
    /** Replace-set native dependencies/readiness write; synthesized planning links re-derive on projection. */
    updatePlanningRelations(storageId: string, request: PlanningRelationsUpdateRequest): Promise<PlanningRelationsMutationResult>;
    updateSource(storageId: string, type: string, id: string, input: SourceUpdate): Promise<SourceMutationResult>;
    /** Explicit field patches preserve every omitted namespace and the latest Markdown body. */
    patchSource(storageId: string, type: string, id: string, input: SourcePatch): Promise<SourceMutationResult>;
    /** Native recipes use this path so a reviewed model cannot be silently rebased onto other edits. */
    patchSourceGuarded(storageId: string, type: string, id: string, input: SourcePatch & {
        expectedRevision: number;
        expectedModelChecksum: string;
        unsetPaths?: string[][];
    }): Promise<SourceMutationResult & {
        before: ModelSnapshot;
    }>;
    /** Historical artifacts belong to the admitted workspace, outside parsed semantic source directories. */
    evolutionArtifactDirectory(): Promise<string>;
    private updateMountedSource;
    deleteSource(storageId: string, type: string, id: string, expectedChecksum: string): Promise<SourceDeletionResult>;
    private writeDomainSource;
    /** An addressable view becomes an edge endpoint without adding a visual occurrence. */
    private materializeViewEndpoints;
    /** The deterministic endpoint is adapter state; only an unused exact canonical pointer may be removed with its target. */
    private viewSourceDeletionOperations;
    private writeViewSource;
    private preflightSource;
    /** Native workflow guards own the source outcome; a speculative DB update is independent. */
    private commitNativeProjection;
    private publishNativeCommit;
    private sourceReceipt;
    private blockedProjection;
    /** A shared record may have diagram relationships or reserved IDs in a different model. */
    private checkSourcePeers;
    private assertNoDiagramReferences;
    previewSource(storageId: string, type: string, input: unknown, repair?: boolean): Promise<Record<string, unknown>>;
    private previewNativeSource;
    private verifyStorageSearchHit;
    searchStorage(storageId: string, request: StorageSearchRequest, signal?: AbortSignal): Promise<Record<string, unknown>>;
    indexTables(storageId: string): Promise<unknown[]>;
    queryIndex(storageId: string, query: IndexQuery): Promise<Record<string, unknown>>;
    rebuildIndex(storageId: string): Promise<StorageStatus>;
    private closeMounts;
    close(): Promise<void>;
}
