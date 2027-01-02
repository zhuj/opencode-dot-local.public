import { AsyncResource } from "node:async_hooks";
import { realpath } from "node:fs/promises";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { setTimeout as yieldTurn } from "node:timers/promises";
import {
  assertOwnerBoundDiagramSource,
  createDiagramSource,
  type DiagramSource,
  type DiagramSourceOptions,
  type SourceObservation,
} from "../../app/diagram-source.ts";
import { isObjectHidden } from "../../lib/object-visibility.ts";
import { ParsedContentCache } from "../../lib/parsed-content-cache.ts";
import {
  rerankCandidateLimit,
  rerankCandidates,
  type SearchReranker,
} from "../../lib/search-rerank.ts";
import {
  createSearchSourceReader,
  type SearchSourceIdentity,
  type SearchSourceReader,
  verifiedSearchSource,
} from "../../lib/search-source-verification.ts";
import { prepareConfiguredDatabasePath } from "../../lib/storage-initialization.ts";
import type { FrameworkConfig } from "../../lib/types.ts";
import type { ConfinedDirectory } from "../../lib/vault/confined-directory.ts";
import { OWNER_BOUND_STORAGE } from "../../lib/vault/owner-storage.ts";
import type { WatchSource } from "../../lib/vault/watcher.ts";
import { withLogTimestamp } from "../../logging.js";
import { mergeSourcePatch } from "../../subsystems/domain-objects/patch.ts";
import { domainObjectSchema, prepareDomainObject } from "../../subsystems/domain-objects/schema.ts";
import {
  classifyObjectSourcePath,
  domainSourceDirectories,
  domainSourceDirectory,
  isDomainObjectSourcePath,
  isRelationAnnotationSourcePath,
  isSharedSemanticSourcePath,
  objectSourceDirectories,
  relationAnnotationDirectory,
  relationAnnotationSourceDirectories,
} from "../../subsystems/domain-objects/storage.ts";
import { resolveStoragePath } from "../../subsystems/file-storage.ts";
import { readMemoryFilesConfig } from "../../subsystems/memory/files/config.ts";
import { readProgressFilesConfig } from "../../subsystems/progress/files/config.ts";
import type { TaskCreateRequest } from "../../subsystems/progress/queue/requests.ts";
import type {
  PlanningNodeCreateRequest,
  PlanningRelationsUpdateRequest,
} from "../../subsystems/progress/requests.ts";
import { composeModelProfile } from "../composition.js";
import {
  type ChangeSet,
  type Diagnostic,
  DomainError,
  type Entity,
  invalidPreview,
  type JsonValue,
  ModelCreatedProjectionError,
  type ModelDocument,
  type ModelRepository,
  type ModelSnapshot,
  type ModelSourceScope,
  type ModelTransactionOptions,
  type ObjectMetadata,
  type Operation,
  type PreparedChangeDetails,
  type PreparedChangeInput,
  type PreparedChangeOptions,
  type PreparedChangePreview,
  type PreparedChangeReadOptions,
  type PreparedChangeReceipt,
  type PreparedChangeResult,
  type PreviewResult,
  type Profile,
  type Relationship,
  type Scalar,
  type ViewSourceObservation,
} from "../contracts.js";
import { applyOperations, parseDocument, validateDocument } from "../domain.js";
import { hiddenSourcePreservingViewIds } from "../dynamic-views.js";
import { changedNativeFlexCardDiagnostics, flexCardsSchema } from "../flex-cards.js";
import { MAX_MODEL_ENTITIES, MAX_MODEL_RELATIONSHIPS } from "../model-limits.js";
import { objectMetadataSchema, objectTagsSchema } from "../object-attributes.js";
import { repairConvertedReferences } from "../object-conversion/references.js";
import { mergedIdentityAliases, resolveEntityAlias } from "../object-merge/aliases.js";
import type {
  ObjectMergeChange,
  ObjectMergeConflict,
  ObjectMergePlan,
  ObjectMergeRequest,
} from "../object-merge/contracts.js";
import type {
  NativePeerMergePreview,
  NativePreparedMerge,
  NativeSourceMergeChange,
  NativeSourceMergePreview,
  NativeViewMergePreview,
} from "../object-merge/native-contracts.js";
import {
  insideMergeRoot,
  nativeMergeOwnership,
  projectMergeOwnership,
} from "../object-merge/native-ownership.js";
import { nativeRelationshipAliases, planNativeSources } from "../object-merge/native-sources.js";
import { planObjectMerge } from "../object-merge/planner.js";
import { repairRelationshipObjectReferences } from "../object-merge/references.js";
import { repairMergedSources } from "../object-merge/sources.js";
import { repairMergedViews } from "../object-merge/views.js";
import {
  assertPreparedId,
  assertRequestId,
  makePreparedChange,
  preparedDetails,
  preparedPreview,
  preparedRequestHash,
  preparedValidationDigest,
  type StoredPreparedChange,
} from "../prepared-changes.js";
import { ProfileRegistry, propertyValueMatches } from "../profiles.js";
import {
  isRelationObjectId,
  isRelationObjectType,
  projectRelationObjects,
} from "../relation-objects.js";
import { assertSafeId } from "../storage.js";
import { allowsEdgeType, allowsNodeType } from "../view-eligibility.js";
import { evolutionDigest } from "../view-evolution/state.js";
import {
  isCanonicalViewReferenceId,
  viewReferenceAddress,
  viewReferenceDiagnostics,
  viewReferenceId,
} from "../view-references.js";
import { DOT_LOCAL_SYSTEM_ID, isDotLocalSourceType } from "./catalog.js";
import {
  discoveredStorageConfig,
  isolatedFrameworkConfig,
  newStorageConfig,
  parseSourceData,
  parseStorageConfig,
  type SourceScopeBinding,
  STORAGE_CONFIG_FILE,
  type StorageConfig,
  storagePath,
} from "./config.js";
import {
  convertedTypeReferences,
  sourceConversionReferenceDiagnostics,
} from "./conversion-references.js";
import { DiagramVaultPublication } from "./diagram-vault-publication.js";
import {
  domainSourceDefinition,
  domainSourceDefinitions,
  domainSourceObjects,
  domainSourceOperations,
  domainSourceSchema,
  isAuthoredSourceType,
  isDomainSourceType,
  parseDomainSourceObject,
} from "./domain-sources.js";
import {
  type ExplicitAdmission,
  missingStorageManifest,
  preflightExplicitStorages,
  storageAdmissionChanged,
} from "./explicit-admission.js";
import { projectKnowledgeRelations } from "./generic-relations.js";
import { BackgroundGitSync } from "./git-sync.js";
import { liveSourceProfiles, sourceOwnerSystem } from "./live-profiles.js";
import {
  admitNewModel,
  assertChildSourceScope,
  discoveryIssue,
  inventoryModelParent,
  modelQuota,
  modelQuotaMessage,
} from "./model-admission.js";
import { bootstrapModelSources, modelSourceDirectories } from "./model-bootstrap.js";
import { modeledIntentReader } from "./modeled-intent.js";
import {
  assertSeparateStudioCache,
  invalidStoragePath,
  openModelDirectory,
  prepareLegacyDiagramDirectory,
  prepareLegacyStudioCache,
  withModelChild,
} from "./mount-paths.js";
import {
  coreDefinitions,
  FrameworkError,
  projectSourceGraph,
  type ReadObject,
  type SourceGraphSnapshot,
} from "./native.js";
import { type SourcePerformanceReporter, SourcePerformanceTrace } from "./performance.js";
import { ProjectionReconciliation } from "./projection-reconciliation.js";
import { nativeDisplayProperties, nativeRelationDisplay } from "./safe-display.js";
import { reconcileSourceAnnotations, sourceAnnotationSchema } from "./source-annotations.js";
import { hashSource, type SourceChange, type SourceEntry, SourceFiles } from "./source-files.js";
import { sourceFieldGuidance } from "./source-guidance.js";
import { nativeDependencyDiscriminator, nativeEdgeId, nativeId } from "./source-identities.js";
import { ProjectionSourceInventory, projectionSourceKey } from "./source-inventory.js";
import { ownsDiagramSource, ownsProjectModelSource } from "./source-ownership.js";
import {
  requireSameModelAdmission,
  type StagedModelAdmission,
  stagedModelAdmission,
  stagedModelScopeMismatch,
} from "./staged-model-admission.js";
import type {
  BlockedProjection,
  IndexQuery,
  PlanningNodeMutationResult,
  PlanningRelationsMutationResult,
  PlanningTaskMutationResult,
  SourceDeletionResult,
  SourceInput,
  SourceList,
  SourceListOptions,
  SourceMutationResult,
  SourceObject,
  SourcePatch,
  SourceReadOptions,
  SourceUpdate,
  StorageBackend,
  StorageSearchRequest,
  StorageStatus,
  StorageSummary,
} from "./storage-contracts.js";
import {
  StructuredIndex,
  type StructuredIndexQuery,
  type StructuredIndexSource,
  type StructuredReadProjection,
} from "./structured-index.js";
import {
  allLayoutKey,
  assertRelationObjectReferences,
  type ParsedFile,
  planModelChanges,
  preparedSourceData,
} from "./transaction-preparation.js";
import { retainedViewSources } from "./view-source-retention.js";
import {
  parseViewSourceObject,
  VIEW_SOURCE_TYPE,
  viewSourceSchema,
  viewSourceType,
} from "./view-sources.js";
import { projectWorkRelations } from "./work-relations.js";

interface ObservedStorage {
  snapshot: ModelSnapshot;
  config: StorageConfig;
  profile: Profile;
  files: ParsedFile[];
  sources: StructuredIndexSource[];
  graph: SourceGraphSnapshot;
  native: SourceObservation;
  nativeNodes: Set<string>;
  nativeEdges: Set<string>;
  issues: Diagnostic[];
  /** Valid only for reusing this observation inside the current guarded write. */
  nativePublicationToken?: string;
}
type ProjectionVersion = NonNullable<ReturnType<StructuredIndex["publicationVersion"]>>;
interface CommittedProjection {
  readonly observed: ObservedStorage;
  readonly expectedVersion?: ProjectionVersion;
  snapshot: ModelSnapshot;
}
interface MountedStorage {
  id: string;
  path: string;
  files: SourceFiles;
  /** Canonical objects live at the project state root, independently of model presentation. */
  objectFiles: SourceFiles;
  /** A custom native vault may be a sibling of model state inside the admitted project. */
  mergeFiles: SourceFiles;
  bootConfig: StorageConfig;
  readonly stagedAdmission: StagedModelAdmission | undefined;
  runtimeSignature: string;
  framework: DiagramSource;
  sourceProfiles: readonly Profile[];
  sourceBase: string;
  index: StructuredIndex;
  git: BackgroundGitSync;
  lifecycle: ProjectionReconciliation;
  inventory: ProjectionSourceInventory;
  watcher?: WatchSource;
  fingerprint?: string;
  optimisticFingerprint?: string;
  issues: Diagnostic[];
  indexError?: string;
  indexPending: boolean;
  nativeIndexPending?: boolean;
  nativeIndexError?: string;
  repair?: ReturnType<typeof setTimeout>;
  restartRequired: boolean;
  trustRuntime: boolean;
  readonly admission: "child" | "direct";
  committedProjection?: CommittedProjection;
  deferredProjection?: CommittedProjection;
  indexTimer?: ReturnType<typeof setTimeout>;
  indexWork?: Promise<void>;
  indexAbort?: AbortController;
  indexForced?: boolean;
  indexQuietUntil: number;
  /** Expiring per-editor leases prevent one idle client from clearing another's activity. */
  readonly editorActivity: Map<string, number>;
  foregroundWrites: number;
}
export interface DotLocalRepositoryOptions {
  /** May tighten, never expand, the diagram document's projection limits. */
  projectionLimits?: { entities?: number; relationships?: number };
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

function indexAuthoredSearchSources(sources: readonly SourceObject[]) {
  const identities = new Map<string, SourceObject | undefined>();
  for (const source of sources) {
    const key = `${source.type}/${source.id}`;
    identities.set(key, identities.has(key) ? undefined : source);
  }
  return identities;
}
interface MountOptions {
  readonly initial?: ReturnType<typeof bootstrapModelSources>;
  readonly onSourceCommitted?: () => void;
  readonly primarySource?: DotLocalRepositoryOptions["primarySource"];
  readonly admittedChild?: AdmittedChild;
  readonly explicitAdmission?: ExplicitAdmission;
  readonly admitNewChild?: (
    prepare: (child: AdmittedChild) => Promise<PreparedMount>,
  ) => Promise<PreparedMount>;
}
interface AdmittedChild {
  readonly id: string;
  readonly directory: ConfinedDirectory;
}
interface PreparedMount {
  readonly files: SourceFiles;
  readonly config: StorageConfig;
  readonly stagedAdmission: StagedModelAdmission | undefined;
}
const issue = (
  code: string,
  message: string,
  severity: Diagnostic["severity"] = "warning",
  ...elementIds: string[]
): Diagnostic => ({ code, message, severity, elementIds });
const signature = (config: StorageConfig) =>
  JSON.stringify({
    root: config.root,
    sqlite: config.sqlite,
    embeddings: config.embeddings,
    sync: config.sync,
    chunking: config.chunking,
    search: config.search,
    mcp: config.mcp,
    writes: config.writes,
    journalRetention: config.journalRetention,
    modeler: {
      sourceScope: config.modeler.sourceScope,
      debounceMs: config.modeler.debounceMs,
      rescanIntervalMs: config.modeler.rescanIntervalMs,
    },
    git: config.git,
  });
const bound = (value: unknown, fallback: string, maximum = 256) =>
  typeof value === "string" && value.trim() ? value.slice(0, maximum) : fallback;
const logicalPath = (root: string, path: string) => relative(root, path).split(sep).join("/");
const sameProjectionVersion = (
  left: ProjectionVersion | undefined,
  right: ProjectionVersion | undefined,
) =>
  !!left &&
  !!right &&
  left.epoch === right.epoch &&
  left.generation === right.generation &&
  left.sourceFingerprint === right.sourceFingerprint;

function frameworkError(error: unknown): never {
  if (error instanceof FrameworkError) {
    const status =
      error.code === "NOT_FOUND" ? 404 : /CONFLICT|BUSY|CHECKSUM/.test(error.code) ? 409 : 422;
    throw new DomainError(error.code, error.message, [], status);
  }
  throw error;
}

/** Filesystem writes are authoritative; reads include committed data while derived SQLite work waits. */
export class DotLocalRepository implements ModelRepository, StorageBackend {
  private readonly mounts = new Map<string, MountedStorage>();
  private readonly nativeReadBatches = new WeakMap<
    NonNullable<SourceReadOptions["nativeReadBatch"]>,
    Map<MountedStorage, Map<string, Promise<readonly ReadObject[]>>>
  >();
  private readonly discoveredMountPaths = new Map<
    string,
    {
      readonly path: string;
      readonly config: FrameworkConfig;
      readonly files: SourceFiles;
      readonly objectFiles: SourceFiles;
      readonly ownerBound?: true;
    }
  >();
  private readonly listeners = new Set<(id: string, snapshot?: ModelSnapshot) => void>();
  private readonly ready: Promise<void>;
  private readonly configuredPaths: string[];
  private readonly explicitMountPaths = new Set<string>();
  private readonly parent: string;
  private primary?: MountedStorage;
  private profilelessConversion?: { readonly id: string; readonly mergeFiles: SourceFiles };
  private explicitParentPath?: string;
  private closed = false;
  private closing?: Promise<void>;
  private readonly active = new Set<Promise<unknown>>();
  // Timer/file events can be requested while a foreground lease is held. Run
  // their independent work in the host context, not the requesting lease scope.
  private readonly background = new AsyncResource("DiagramRepositoryBackground");
  private readonly creating = new Set<string>();
  private openingIssues: Diagnostic[] = [];
  private discoveryIssues: Diagnostic[] = [];
  private discovery?: Promise<Diagnostic[]>;
  private readonly performanceTrace: SourcePerformanceTrace;
  // Keep old/new parses for a supported model without a small entry cap evicting
  // every unchanged file between the two guarded observations. The byte budget
  // remains authoritative and entries are allocated only for observed content.
  private readonly parsedSources = new ParsedContentCache<Pick<ParsedFile, "key" | "data">>(
    2 * (MAX_MODEL_ENTITIES + MAX_MODEL_RELATIONSHIPS),
    128 * 1024 * 1024,
  );

  constructor(
    paths: readonly string[],
    readonly registry = new ProfileRegistry(),
    private readonly options: DotLocalRepositoryOptions = {},
  ) {
    if (!paths.length)
      throw new DomainError("STORAGE_REQUIRED", "At least one storage path is required.", [], 400);
    this.configuredPaths = [...new Set(paths.map(storagePath))];
    this.parent = storagePath(options.storageParent ?? dirname(this.configuredPaths[0]));
    if (options.primarySource && this.parent !== dirname(this.configuredPaths[0]))
      throw invalidStoragePath();
    if (options.primarySource?.[OWNER_BOUND_STORAGE]) {
      assertOwnerBoundDiagramSource(options.primarySource);
      if (this.configuredPaths.length !== 1)
        throw new DomainError(
          "VAULT_PUBLICATION_REFUSED",
          "Owner-bound diagram startup admits one project primary and its shared children only.",
          [],
          409,
        );
    }
    if (options.primarySource && options.trustLegacyStorage)
      throw new DomainError(
        "INVALID_STORAGE_OPTIONS",
        "Choose either a managed project or trusted legacy storages.",
        [],
        400,
      );
    if (
      options.indexIdleMs !== undefined &&
      (!Number.isSafeInteger(options.indexIdleMs) || options.indexIdleMs < 0)
    )
      throw new DomainError(
        "INVALID_STORAGE_OPTIONS",
        "The index quiet interval must be a nonnegative integer.",
        [],
        400,
      );
    this.performanceTrace = new SourcePerformanceTrace(options.onPerformance);
    this.ready = this.initialize();
  }

  private async initialize(): Promise<void> {
    try {
      const primary = this.options.primarySource;
      if (primary?.[OWNER_BOUND_STORAGE]) {
        const vault = new DiagramVaultPublication(primary.config);
        const state = storagePath(this.options.objectRoot ?? dirname(this.parent));
        const model = this.configuredPaths[0];
        if ((await realpath(primary.config.root)) !== primary.config.root)
          throw new DomainError(
            "VAULT_PUBLICATION_REFUSED",
            "This diagram journal cannot admit a native vault reached through an alias.",
            [],
            409,
          );
        await vault.assertArtifactsOutside(state, ".transactions");
        await vault.assertArtifactsOutside(this.parent, basename(model));
        await vault.assertArtifactsOutside(model, ".cache");
        await assertSeparateStudioCache(
          join(model, ".cache", "studio.sqlite"),
          model,
          primary.config,
          true,
        );
        for (const adapter of [
          readMemoryFilesConfig(primary.config, primary.projectRoot),
          readProgressFilesConfig(primary.config, primary.projectRoot),
        ]) {
          if (!adapter.enabled) continue;
          const routes = [adapter.root];
          for (const cache of [adapter.cachePath, adapter.cacheLockPath])
            for (const suffix of ["", "-journal", "-wal", "-shm"]) routes.push(cache + suffix);
          for (const route of routes) {
            const physical = await resolveStoragePath(route, primary.projectRoot, true);
            await vault.assertDisjointRoute(physical);
          }
        }
      }
      const explicit = this.options.trustLegacyStorage
        ? await preflightExplicitStorages(this.configuredPaths)
        : undefined;
      for (const [index, path] of this.configuredPaths.entries()) {
        const primarySource = index === 0 ? this.options.primarySource : undefined;
        const explicitAdmission = explicit?.[index];
        const mount = await this.mount(explicitAdmission?.path ?? path, {
          primarySource,
          explicitAdmission,
        });
        this.explicitMountPaths.add(mount.path);
        if (primarySource) this.primary = mount;
        else if (index === 0)
          this.explicitParentPath =
            this.options.storageParent === undefined
              ? dirname(mount.path)
              : await realpath(this.parent);
      }
      this.discoveryIssues = await this.discoverCreatedStorages();
    } catch (error) {
      const profileless =
        this.options.primarySource?.[OWNER_BOUND_STORAGE] &&
        error instanceof DomainError &&
        error.code === "profile_not_found"
          ? [...this.mounts.values()].find(({ path }) => path === this.configuredPaths[0])
          : undefined;
      await this.closeMounts();
      // A retired profile may prevent projection without revoking the already-admitted source journal.
      if (profileless)
        this.profilelessConversion = { id: profileless.id, mergeFiles: profileless.mergeFiles };
      throw error;
    }
  }

  private async withModelParent<T>(work: (directory: ConfinedDirectory) => Promise<T>): Promise<T> {
    const parent = await openModelDirectory(this.explicitParentPath ?? this.parent);
    try {
      return await work(parent);
    } finally {
      await parent.close();
    }
  }

  /** Reopen app-created children of the configured parent; arbitrary sibling projects stay explicit mounts. */
  private discoverCreatedStorages(fresh = false): Promise<Diagnostic[]> {
    if (this.discovery)
      return fresh ? this.discovery.then(() => this.discoverCreatedStorages(true)) : this.discovery;
    this.discovery = this.withModelParent(async (parent) => {
      const inventory = await inventoryModelParent(parent, {
        primaryId: this.primary?.id,
        explicitPaths: this.explicitMountPaths,
      });
      const issues = [...inventory.issues];
      let occupied = this.explicitMountPaths.size;
      for (const candidate of inventory.candidates) {
        if (
          candidate.state === "reserved" ||
          this.mounts.get(candidate.id)?.path === candidate.path
        )
          occupied++;
      }
      const limited =
        inventory.candidates.length > Math.max(0, modelQuota - this.explicitMountPaths.size);
      for (const candidate of inventory.candidates) {
        const { id, path, state } = candidate;
        if (state === "reserved" || this.mounts.get(id)?.path === path) continue;
        if (this.creating.has(id)) {
          issues.push(
            issue(
              "STORAGE_ADMISSION_PENDING",
              "A persisted model is still opening. Retry after admission finishes.",
              "warning",
              id,
            ),
          );
          continue;
        }
        if (occupied >= modelQuota) continue;
        occupied++;
        try {
          await withModelChild(parent, { id }, async (directory) => {
            await this.mount(directory.absolute, { admittedChild: { id, directory } });
          });
        } catch (error) {
          issues.push(discoveryIssue(error, id));
        }
      }
      if (limited) issues.push(issue("STORAGE_DISCOVERY_LIMIT", modelQuotaMessage));
      return issues;
    })
      .catch((error: unknown) => {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
        return [
          issue("STORAGE_DISCOVERY_FAILED", "Cannot safely open the configured model parent."),
        ];
      })
      .finally(() => {
        this.discovery = undefined;
      });
    return this.discovery;
  }

  private async mount(
    path: string,
    {
      initial,
      onSourceCommitted,
      primarySource,
      admittedChild,
      explicitAdmission,
      admitNewChild,
    }: MountOptions,
  ): Promise<MountedStorage> {
    const trustRuntime = explicitAdmission !== undefined;
    const admission = admittedChild || admitNewChild ? "child" : "direct";
    const presentationOwnership = nativeMergeOwnership(ownsDiagramSource);
    const stagedPrimary = this.options.primarySource;
    const ownerVault = stagedPrimary?.[OWNER_BOUND_STORAGE] ? stagedPrimary.config : undefined;
    const managedGraphState = ownerVault
      ? storagePath(this.options.objectRoot ?? dirname(this.parent))
      : undefined;
    const prepare = async (child?: AdmittedChild): Promise<PreparedMount> => {
      const location = child?.directory.absolute ?? path;
      if (!primarySource && !child && !explicitAdmission)
        await prepareLegacyDiagramDirectory(location);
      await child?.directory.verify();
      await explicitAdmission?.verify();
      const files = new SourceFiles(location, {
        existing: true,
        ownsSource: presentationOwnership.owns,
        ...(ownerVault && managedGraphState ? { ownerVault, managedGraphState } : {}),
        onPerformance: this.options.onPerformance,
      });
      if ((primarySource || child || explicitAdmission) && files.root !== location)
        throw invalidStoragePath();
      if (ownerVault && !primarySource) {
        const contents = await files.read(STORAGE_CONFIG_FILE);
        const selected =
          contents === undefined
            ? initial?.config
            : parseStorageConfig(contents, files.root, false);
        if (selected && selected.modeler.sourceScope?.kind !== "project")
          throw new DomainError(
            "VAULT_PUBLICATION_REFUSED",
            "An isolated model needs its own owner admission; the staged project writer cannot open it.",
            [],
            409,
          );
      }
      const { config, stagedAdmission } = await files.withLock(
        async () => {
          await child?.directory.verify();
          await explicitAdmission?.verify();
          const contents = await files.read(STORAGE_CONFIG_FILE);
          if (
            explicitAdmission &&
            (contents === undefined || hashSource(contents) !== explicitAdmission.manifestChecksum)
          )
            throw storageAdmissionChanged();
          if (initial && contents !== undefined)
            throw new DomainError(
              "ALREADY_EXISTS",
              "This storage already has a configuration.",
              [],
              409,
            );
          if (child && !initial && contents === undefined) throw missingStorageManifest();
          const config =
            contents === undefined
              ? (initial?.config ?? newStorageConfig(primarySource ? dirname(dirname(path)) : path))
              : child
                ? discoveredStorageConfig(contents, files.root, child.id)
                : parseStorageConfig(contents, files.root, trustRuntime);
          if (!config || (child && config.modeler.id !== child.id)) throw invalidStoragePath();
          if (primarySource && config.modeler.id !== basename(path)) throw invalidStoragePath();
          const binding = config.modeler.sourceScope;
          if (ownerVault && !primarySource && binding?.kind !== "project")
            throw new DomainError(
              "VAULT_PUBLICATION_REFUSED",
              "An isolated model needs its own owner admission; the staged project writer cannot open it.",
              [],
              409,
            );
          assertChildSourceScope(config, child ? this.primary?.id : undefined);
          if (binding && primarySource)
            throw new DomainError(
              "SOURCE_SCOPE_MISMATCH",
              "A primary model cannot declare a child source binding.",
              [],
              409,
            );
          if (this.mounts.has(config.modeler.id))
            throw new DomainError(
              "DUPLICATE_STORAGE_ID",
              "Two registered storages use the same modeler.id. Give each storage a distinct ID in model.yaml.",
              [],
              409,
            );
          let admittedManifest = contents;
          if (contents === undefined) {
            const { manifest, layout, alternateLayoutPath, sources } =
              initial ?? bootstrapModelSources(config);
            admittedManifest = manifest.contents ?? undefined;
            const changes: SourceChange[] = [manifest];
            if (initial && binding?.kind === "project") {
              // Only the serialized bootstrap was preflighted. Never adopt ambient diagram files.
              for (const [directory] of modelSourceDirectories)
                if ((await files.scan(directory, [".yaml", ".yml", ".json"])).length)
                  throw new DomainError(
                    "ALREADY_EXISTS",
                    "The prospective shared model directory already contains diagram sources.",
                    [],
                    409,
                  );
              changes.push(layout);
            } else if (
              (await files.read(layout.path)) === undefined &&
              (await files.read(alternateLayoutPath)) === undefined
            ) {
              changes.push(layout);
            }
            changes.push(...sources);
            const owner = binding?.kind === "project" ? this.primary?.objectFiles : undefined;
            if (owner && owner !== files) {
              const prefix = logicalPath(owner.root, files.root);
              await owner.commit(
                changes.map((change) => ({
                  ...change,
                  path: isSharedSemanticSourcePath(change.path)
                    ? change.path
                    : `${prefix}/${change.path}`,
                })),
              );
            } else await files.commit(changes);
            if (initial) onSourceCommitted?.();
          }
          return {
            config,
            stagedAdmission:
              ownerVault && admittedManifest !== undefined
                ? stagedModelAdmission(admittedManifest, files.root)
                : undefined,
          };
        },
        { recover: false },
      );
      return { files, config, stagedAdmission };
    };
    const { files, config, stagedAdmission } = await (admitNewChild
      ? admitNewChild(prepare)
      : prepare(admittedChild));
    path = files.root;
    let mounted: MountedStorage | undefined;
    const shared = config.modeler.sourceScope?.kind === "project" ? this.primary : undefined;
    const objectOwnership = nativeMergeOwnership(ownsProjectModelSource);
    const objectFiles =
      shared?.objectFiles ??
      (primarySource
        ? new SourceFiles(storagePath(this.options.objectRoot ?? dirname(dirname(path))), {
            existing: true,
            ownsSource: objectOwnership.owns,
            ...(ownerVault && managedGraphState ? { ownerVault, managedGraphState } : {}),
            onPerformance: this.options.onPerformance,
          })
        : files);
    const confinedSourceConfig =
      shared?.framework.config ??
      primarySource?.config ??
      isolatedFrameworkConfig(config, path, trustRuntime);
    objectFiles.journalRetention = confinedSourceConfig.journalRetention;
    const indexFile = join(path, ".cache", "studio.sqlite");
    if (ownerVault)
      await new DiagramVaultPublication(ownerVault).assertArtifactsOutside(path, ".cache");
    await assertSeparateStudioCache(indexFile, path, confinedSourceConfig, !!ownerVault);
    const framework =
      shared?.framework ??
      (await createDiagramSource({
        ...primarySource,
        config: confinedSourceConfig,
        projectRoot: primarySource?.projectRoot ?? dirname(path),
        definitions: coreDefinitions,
        readIntentTarget: modeledIntentReader({
          model: (id) =>
            this.usingMount(id, async (mount) => {
              // A native writer can be validating while its SQL projection is marked
              // speculative. Resolve intent from confined source reads, not that cache.
              const observed = await this.observe(mount);
              return {
                snapshot: observed.snapshot,
                profile: observed.profile,
                sources: [
                  ...domainSourceObjects(observed.files, observed.profile),
                  ...observed.native.objects.map((source) => this.source(mount, source)),
                ],
                partial:
                  !observed.native.complete ||
                  !observed.graph.complete ||
                  observed.issues.some((issue) => issue.severity === "error") ||
                  Object.values(observed.snapshot.document.entities).some(
                    (entity) => entity.properties.sourcePartial === true,
                  ),
              };
            }),
          source: (modelId, type, id) => this.getSource(modelId, type, id),
        }),
      }));
    presentationOwnership.admit(files.root, framework.config.root, framework.definitions);
    objectOwnership.admit(objectFiles.root, framework.config.root, framework.definitions);
    let mergeFiles = shared?.mergeFiles ?? objectFiles;
    if (
      !shared &&
      primarySource &&
      !insideMergeRoot(objectFiles.root, framework.config.root) &&
      insideMergeRoot(primarySource.projectRoot, objectFiles.root) &&
      insideMergeRoot(primarySource.projectRoot, framework.config.root)
    ) {
      const ownership = projectMergeOwnership(
        primarySource.projectRoot,
        objectFiles.root,
        framework.config.root,
        framework.definitions,
      );
      mergeFiles = new SourceFiles(primarySource.projectRoot, {
        existing: true,
        ownsSource: ownership.owns,
        ...(ownerVault && managedGraphState ? { ownerVault, managedGraphState } : {}),
        journalRetention: confinedSourceConfig.journalRetention,
        onPerformance: this.options.onPerformance,
      });
    }
    const sourceProfiles =
      shared?.sourceProfiles ?? liveSourceProfiles(framework.catalog.definitions);
    let index: StructuredIndex;
    try {
      // Studio owns only its projection tables. Keep native FTS/vectors, object recovery,
      // and custom cache paths outside this independently rebuildable database.
      const indexPath = ownerVault
        ? await prepareConfiguredDatabasePath(indexFile, [path])
        : await prepareLegacyStudioCache(path, indexFile);
      if (ownerVault && indexPath !== indexFile) throw invalidStoragePath();
      await assertSeparateStudioCache(indexFile, path, confinedSourceConfig, !!ownerVault);
      index = new StructuredIndex({
        ...confinedSourceConfig.sqlite,
        path: indexPath,
        modelId: config.modeler.id,
        sourceDefinitions: framework.catalog.definitions,
      });
    } catch (error) {
      if (!shared) await framework.close();
      throw error;
    }
    const git = new BackgroundGitSync(objectFiles.root, config.git, {
      ...(objectFiles === files ? {} : { isSourcePath: ownsProjectModelSource }),
      withSourceLock: (task) =>
        this.background.runInAsyncScope(() =>
          mounted
            ? this.withWriteLock(mounted, task, true)
            : objectFiles.withLock(task, { recover: false }),
        ),
    });
    const inventory = new ProjectionSourceInventory({
      diagramRoot: path,
      objectRoot: objectFiles.root,
      watchNative: !shared,
      native: {
        root: framework.config.root,
        directories: framework.definitions.map((definition) => definition.directory),
        maxFileBytes: framework.config.sync.maxFileBytes,
        confinement: framework.config.sync.confinement,
        ...(framework.config.sync.allowedSymlinkRoots === undefined
          ? {}
          : { allowedSymlinkRoots: framework.config.sync.allowedSymlinkRoots }),
      },
    });
    const lifecycle = new ProjectionReconciliation(
      {
        schedule: (work, signal) =>
          this.background.runInAsyncScope(async () => {
            signal.throwIfAborted();
            if (this.closed || !mounted)
              throw new DomainError(
                "REPOSITORY_CLOSED",
                "Source reconciliation is closed.",
                [],
                503,
              );
            return this.withWriteLock(
              mounted,
              async () => {
                signal.throwIfAborted();
                return work();
              },
              true,
            );
          }),
        inventory: (signal) => inventory.inventory(signal),
        fingerprint: (key, signal) => inventory.fingerprint(key, signal),
        // A confirmed source write is already a valid read-set baseline even
        // while its disposable SQL projection waits for idle time. Own watcher
        // notifications need not trigger another complete source observation.
        published: () =>
          mounted?.committedProjection
            ? {
                generation: index!.status().generation,
                fingerprints: this.observationFingerprints(mounted.committedProjection.observed),
                pendingSourceWrite: false,
              }
            : index!.publishedSources(),
        startupFallback: () => {
          const previous = index!.readModel();
          if (!previous) return;
          mounted!.indexPending = true;
          return {
            generation: previous.generation,
            inventorySize: index!.publishedSources()?.fingerprints.size ?? 0,
          };
        },
        refresh: async (signal) => {
          const storage = mounted!;
          try {
            if (storage.repair) {
              clearTimeout(storage.repair);
              storage.repair = undefined;
            }
            const before = index!.status().generation;
            const observed = await this.observe(storage, undefined, signal);
            signal.throwIfAborted();
            this.projectAndPublish(storage, observed, false, false);
            if (storage.indexPending || storage.nativeIndexPending)
              throw new DomainError(
                "PROJECTION_PENDING",
                "The source projection could not be published. The last valid projection was retained.",
                [],
                503,
              );
            const generation = index!.status().generation;
            return { changed: before !== generation, generation };
          } catch (error) {
            if (!signal.aborted && !this.closed) this.pendingIndex(storage, error, false);
            throw error;
          }
        },
      },
      {
        watcher: inventory.watcher,
        debounceMs: config.modeler.debounceMs,
        rescanIntervalMs: config.modeler.rescanIntervalMs,
        onChange: () => {
          git.noteChange();
          if (primarySource) this.resyncPeers(framework, mounted);
        },
        onComplete: async () => {
          if (!this.closed && mounted === this.primary)
            this.discoveryIssues = await this.background.runInAsyncScope(() =>
              this.discoverCreatedStorages(),
            );
        },
        onError: (warning) => {
          if (this.closed) return;
          if (mounted) {
            mounted.indexPending = true;
            mounted.indexError ??= warning.message;
          }
          console.warn(JSON.stringify(withLogTimestamp(warning)));
        },
      },
    );
    mounted = {
      id: config.modeler.id,
      path,
      files,
      objectFiles,
      mergeFiles,
      bootConfig: config,
      stagedAdmission,
      runtimeSignature: signature(config),
      framework,
      sourceProfiles,
      sourceBase: shared?.sourceBase ?? primarySource?.projectRoot ?? path,
      index,
      git,
      lifecycle,
      inventory,
      watcher: inventory.watcher,
      issues: [],
      indexPending: true,
      restartRequired: false,
      trustRuntime,
      admission,
      indexQuietUntil: 0,
      editorActivity: new Map(),
      foregroundWrites: 0,
    };
    this.mounts.set(mounted.id, mounted);
    this.discoveredMountPaths.set(mounted.id, {
      path: mounted.path,
      config: mounted.framework.config,
      files: mounted.files,
      objectFiles: mounted.objectFiles,
      ...(ownerVault ? { ownerBound: true } : {}),
    });
    await lifecycle.start();
    git.start();
    return mounted;
  }

  private resyncPeers(framework: DiagramSource, origin?: MountedStorage): void {
    for (const peer of this.mounts.values())
      if (peer !== origin && peer.framework === framework) peer.lifecycle.requestResync();
  }

  private availableProfiles(mount: Pick<MountedStorage, "sourceProfiles">): Profile[] {
    // Composition deduplicates wire IDs and versions; later profiles supply the
    // native source vocabulary from this mount instead of the historical one.
    return [...this.registry.list(), ...mount.sourceProfiles];
  }

  resolveProfiles(): Profile[] {
    if (!this.primary) return this.registry.list();
    return this.resolveModelProfiles(this.primary.id).filter(
      (profile) => profile.id !== DOT_LOCAL_SYSTEM_ID,
    );
  }

  resolveModelProfiles(modelId: string): Profile[] {
    const mount = this.mounts.get(modelId);
    if (!mount) return this.registry.list();
    const versions = new Map(
      this.availableProfiles(mount).map((profile) => [
        JSON.stringify([profile.id, profile.version]),
        profile,
      ]),
    );
    return structuredClone([...versions.values()]);
  }

  resolveModelProfile(document: ModelDocument): Profile {
    const mount = this.mounts.get(document.id);
    return composeModelProfile(
      document,
      mount ? this.availableProfiles(mount) : this.registry.list(),
    );
  }

  /** Keep resources alive through publication, not just the native call inside it. */
  private admitted<T>(work: () => Promise<T>): Promise<T> {
    if (this.closed)
      return Promise.reject(
        new DomainError("NOT_FOUND", "The model repository is closed.", [], 404),
      );
    const pending = this.performanceTrace.measure("repository", work);
    this.active.add(pending);
    return pending.finally(() => this.active.delete(pending));
  }

  private usingMount<T>(id: string, work: (mount: MountedStorage) => Promise<T>): Promise<T> {
    return this.admitted(async () => work(await this.mounted(id)));
  }

  private withJointNativeLease<T>(mount: MountedStorage, work: () => Promise<T>): Promise<T> {
    mount.framework.assertWritable();
    return mount.mergeFiles.withNativePublication(work, () =>
      mount.framework.withMutationLock(work),
    );
  }

  private mountedChildAdmission(mount: MountedStorage): (() => Promise<void>) | undefined {
    const binding = mount.bootConfig.modeler.sourceScope;
    if (!this.options.primarySource?.[OWNER_BOUND_STORAGE] || binding?.kind !== "project") return;
    const primary = this.primary;
    return async () => {
      if (
        !primary ||
        primary.id !== binding.primaryModelId ||
        primary.framework !== mount.framework
      )
        throw stagedModelScopeMismatch(
          "The mounted child no longer has its admitted project primary.",
        );
      for (const model of [primary, mount]) {
        await model.files.verifyWriterLease();
        const contents = await model.files.read(STORAGE_CONFIG_FILE);
        if (contents === undefined || !model.stagedAdmission)
          throw stagedModelScopeMismatch("An admitted mounted model manifest is missing.");
        requireSameModelAdmission(
          stagedModelAdmission(contents, model.files.root),
          model.stagedAdmission,
        );
      }
    };
  }

  /** Across MCP and HTTP processes, take the primary diagram lock before a shared model lock. */
  private withWriteLock<T>(
    mount: MountedStorage,
    work: () => Promise<T>,
    background = false,
  ): Promise<T> {
    const primary = this.primary;
    const verifyCommitAdmission = this.mountedChildAdmission(mount);
    if (!background) {
      mount.foregroundWrites++;
      this.touchIndexActivity(mount);
    }
    const pending = this.performanceTrace.queue(
      "source.lease",
      (start) => {
        const locked = () =>
          mount.files.withLock(start, {
            recover: false,
            ...(verifyCommitAdmission ? { verifyCommitAdmission } : {}),
          });
        const presentationLocked = () =>
          primary && mount !== primary && mount.framework === primary.framework
            ? primary.files.withLock(locked, { recover: false })
            : locked();
        const objectsLocked = () =>
          mount.objectFiles !== mount.files && mount.objectFiles !== primary?.files
            ? mount.objectFiles.withLock(presentationLocked, { recover: false })
            : presentationLocked();
        return mount.mergeFiles !== mount.objectFiles
          ? mount.mergeFiles.withLock(objectsLocked, { recover: false })
          : objectsLocked();
      },
      work,
    );
    return background
      ? pending
      : pending.finally(() => {
          mount.foregroundWrites--;
          this.touchIndexActivity(mount);
        });
  }

  /** One recoverable journal covers shared domain records and the requesting model's layout. */
  private ownedChanges(
    mount: Pick<MountedStorage, "files" | "objectFiles" | "path">,
    changes: readonly SourceChange[],
  ): SourceChange[] {
    if (mount.objectFiles === mount.files) return [...changes];
    const prefix = logicalPath(mount.objectFiles.root, mount.path);
    return changes.map((change) => ({
      ...change,
      path: isSharedSemanticSourcePath(change.path) ? change.path : `${prefix}/${change.path}`,
    }));
  }

  private async commitSources(
    mount: MountedStorage,
    changes: readonly SourceChange[],
    receipt?: PreparedChangeReceipt,
  ): Promise<void> {
    await mount.objectFiles.commit(this.ownedChanges(mount, changes), receipt);
    if (changes.some((change) => isSharedSemanticSourcePath(change.path))) {
      this.resyncPeers(mount.framework, mount);
      if (this.primary?.framework === mount.framework) this.primary.git.noteChange();
    }
  }

  private validateSourceChanges(
    mount: MountedStorage,
    changes: readonly SourceChange[],
  ): Promise<void> {
    return mount.objectFiles.validateChanges(this.ownedChanges(mount, changes));
  }

  /** A semantic write must be valid for every projection sharing its source domain. */
  private async checkDomainSourcePeers(
    mount: MountedStorage,
    current: ObservedStorage,
    changes: readonly SourceChange[],
    proposed?: ObservedStorage,
  ): Promise<void> {
    const semantic = changes.filter((change) => isSharedSemanticSourcePath(change.path));
    const removedViews = new Set(
      changes
        .filter((change) => change.contents === null)
        .flatMap((change) =>
          current.files
            .filter(
              (file) =>
                file.path === change.path && file.kind === "view" && file.key !== allLayoutKey,
            )
            .map((file) => file.key),
        ),
    );
    if (!semantic.length && !removedViews.size) return;
    const next = proposed ?? this.projectChanges(mount, current, changes);
    const retypedNodes = Object.keys(current.snapshot.document.entities).filter(
      (id) =>
        next.snapshot.document.entities[id] &&
        current.snapshot.document.entities[id]!.type !== next.snapshot.document.entities[id]!.type,
    );
    const retypedEdges = Object.keys(current.snapshot.document.relationships).filter(
      (id) =>
        next.snapshot.document.relationships[id] &&
        current.snapshot.document.relationships[id]!.type !==
          next.snapshot.document.relationships[id]!.type,
    );
    const removedNodes = new Set(
      Object.keys(current.snapshot.document.entities).filter(
        (id) => !Object.hasOwn(next.snapshot.document.entities, id),
      ),
    );
    const removedEdges = new Set(
      Object.keys(current.snapshot.document.relationships).filter(
        (id) => !Object.hasOwn(next.snapshot.document.relationships, id),
      ),
    );
    const assertRemainingReferences = (owner: MountedStorage, projected: ObservedStorage) => {
      if (!removedNodes.size && !removedEdges.size) return;
      // Inspect authored records after the delta. Projection can hide a retained relationship when its other endpoint is unavailable.
      for (const file of projected.files) {
        if (!file.data || typeof file.data !== "object") continue;
        if (file.kind === "view" && file.key !== allLayoutKey) {
          const value = file.data as {
            nodes?: Record<string, { entityId?: string }>;
            edges?: Record<string, { relationshipId?: string }>;
          };
          if (
            Object.values(value.nodes ?? {}).some(
              (node) => node.entityId && removedNodes.has(node.entityId),
            ) ||
            Object.values(value.edges ?? {}).some(
              (edge) => edge.relationshipId && removedEdges.has(edge.relationshipId),
            )
          )
            throw new DomainError(
              "SOURCE_OBJECT_IN_USE",
              `Remove this object's occurrences from model ${owner.id} before deleting its shared source.`,
              [],
              409,
            );
        }
        if (
          file.kind === "relationship" &&
          (removedNodes.has(String(Reflect.get(file.data, "sourceId"))) ||
            removedNodes.has(String(Reflect.get(file.data, "targetId"))))
        )
          throw new DomainError(
            "SOURCE_RELATIONSHIPS_EXIST",
            `Model ${owner.id} still has a relationship to this shared object.`,
            [],
            409,
          );
      }
    };
    assertRemainingReferences(mount, next);
    const projections: ObservedStorage[] = [next];
    await this.checkSourcePeers(mount, current, (peerMount, peer) => {
      if (peerMount === mount) return;
      const projected = this.projectChanges(peerMount, peer, semantic);
      const unavailable = [
        ...retypedNodes.filter(
          (id) => peer.snapshot.document.entities[id] && !projected.snapshot.document.entities[id],
        ),
        ...retypedEdges.filter(
          (id) =>
            peer.snapshot.document.relationships[id] &&
            !projected.snapshot.document.relationships[id],
        ),
      ];
      if (unavailable.length)
        throw new DomainError(
          "OBJECT_CONVERSION_PEER_TYPE",
          `The converted types are unavailable in model ${peerMount.id}. Add its required vocabulary or create related copies.`,
          [
            issue(
              "OBJECT_CONVERSION_PEER_TYPE",
              `Model ${peerMount.id} would lose shared objects from its projection.`,
              "error",
              ...unavailable,
            ),
          ],
          409,
        );
      assertRemainingReferences(peerMount, projected);
      this.assertTypeConversionSafety(peerMount, peer, projected);
      projections.push(projected);
      const errors = validateDocument(projected.snapshot.document, projected.profile).filter(
        (issue) => issue.severity === "error",
      );
      if (errors.length)
        throw new DomainError(
          "SHARED_SOURCE_INVALID",
          `The change would invalidate model ${peerMount.id}: ${errors[0].message}`,
          errors,
          409,
        );
    });
    const targets = new Map(
      projections.map((observed) => [observed.snapshot.document.id, observed.snapshot.document]),
    );
    for (const observed of projections) {
      const errors = viewReferenceDiagnostics(
        observed.snapshot.document,
        observed.profile,
        targets,
      );
      if (errors.length)
        throw new DomainError(
          removedViews.size ? "VIEW_REFERENCED" : "VIEW_REFERENCE_NOT_FOUND",
          removedViews.size
            ? "Remove references to this view before deleting its source."
            : "A referenced view is unavailable in this shared source scope.",
          errors,
          409,
        );
    }
  }

  /** Foreground intent postpones optional derivation; reads never call this. */
  noteActivity(id: string): void {
    const mount = this.mounts.get(id);
    if (mount && !this.closed) this.touchIndexActivity(mount);
  }

  /** Browser activity is advisory and expires even if the client disconnects without an idle event. */
  noteEditorActivity(id: string, clientId: string, active: boolean): void {
    if (
      typeof clientId !== "string" ||
      !/^[A-Za-z0-9_-]{1,128}$/.test(clientId) ||
      typeof active !== "boolean"
    )
      throw new DomainError(
        "INVALID_ACTIVITY",
        "Editor activity requires a bounded client identifier and a boolean active flag.",
        [],
        422,
      );
    const mount = this.mounts.get(id);
    if (!mount || this.closed) return;
    const now = Date.now();
    this.indexDueAt(mount, now);
    if (active) {
      if (!mount.editorActivity.has(clientId) && mount.editorActivity.size >= 128)
        throw new DomainError(
          "ACTIVITY_LIMIT",
          "Too many active editor sessions for this model.",
          [],
          429,
        );
      mount.editorActivity.set(clientId, now + 2_000);
    } else mount.editorActivity.delete(clientId);
    this.touchIndexActivity(mount);
  }

  private indexDueAt(mount: MountedStorage, now = Date.now()): number {
    let due = mount.indexQuietUntil;
    for (const [client, expires] of mount.editorActivity) {
      if (expires <= now) mount.editorActivity.delete(client);
      else due = Math.max(due, expires);
    }
    return due;
  }

  private touchIndexActivity(mount: MountedStorage): void {
    mount.indexQuietUntil = Date.now() + (this.options.indexIdleMs ?? 250);
    if (!mount.indexForced) mount.indexAbort?.abort();
    if (mount.indexTimer) {
      clearTimeout(mount.indexTimer);
      mount.indexTimer = undefined;
    }
    this.armDeferredIndex(mount);
  }

  private armDeferredIndex(mount: MountedStorage): void {
    if (
      this.closed ||
      !mount.deferredProjection ||
      mount.indexTimer ||
      mount.indexWork ||
      mount.foregroundWrites
    )
      return;
    mount.indexTimer = setTimeout(
      () => {
        mount.indexTimer = undefined;
        void this.runDeferredIndex(mount).catch((error) => this.pendingIndex(mount, error));
      },
      Math.max(0, this.indexDueAt(mount) - Date.now()),
    );
    mount.indexTimer.unref();
  }

  private clearDeferredIndex(mount: MountedStorage): void {
    if (mount.indexTimer) clearTimeout(mount.indexTimer);
    mount.indexTimer = undefined;
    mount.deferredProjection = undefined;
    mount.indexAbort?.abort();
  }

  private async runDeferredIndex(mount: MountedStorage, force = false): Promise<void> {
    if (mount.indexWork) {
      await mount.indexWork;
      return;
    }
    if (!mount.deferredProjection || (this.closed && !force)) return;
    if (!force && (mount.foregroundWrites || Date.now() < this.indexDueAt(mount))) {
      this.armDeferredIndex(mount);
      return;
    }
    if (mount.indexTimer) {
      clearTimeout(mount.indexTimer);
      mount.indexTimer = undefined;
    }
    const job = mount.deferredProjection;
    const abort = new AbortController();
    mount.indexAbort = abort;
    mount.indexForced = force;
    let needsResync = false;
    const work = this.background.runInAsyncScope(async () => {
      try {
        await yieldTurn(0, undefined, { signal: abort.signal });
        if (mount.deferredProjection !== job) return;
        const input = this.projectionInput(mount, job.observed);
        // This uses an owned committed snapshot and holds no source lease. A
        // foreground request can cancel it between CPU slices and take the
        // source lock without waiting for derived preparation to finish.
        const prepared = await this.performanceTrace.measure("index.prepare", () =>
          mount.index.preparePublication(input, abort.signal),
        );
        await yieldTurn(0, undefined, { signal: abort.signal });
        await this.withWriteLock(
          mount,
          async () => {
            abort.signal.throwIfAborted();
            if (mount.deferredProjection !== job) return;
            if (!sameProjectionVersion(mount.index.publicationVersion(), job.expectedVersion)) {
              // A peer or a cache replacement won publication. Reobserve source
              // through the normal barrier instead of overwriting that generation.
              mount.deferredProjection = undefined;
              needsResync = true;
              return;
            }
            this.performanceTrace.measure("index.sync", () =>
              mount.index.publishPrepared(prepared, {
                expectedGeneration: job.expectedVersion!.generation,
                expectedEpoch: job.expectedVersion!.epoch,
              }),
            );
            this.indexReady(mount);
            this.publishObserved(mount, job.observed, true, true);
          },
          true,
        );
      } catch (error) {
        if (abort.signal.aborted) return;
        // Keep serving the confirmed source result if disposable publication
        // fails. Recovery never retries the already committed source mutation.
        mount.deferredProjection = undefined;
        this.pendingIndex(mount, error);
        if (force) throw error;
      }
    });
    mount.indexWork = work;
    try {
      await work;
    } finally {
      if (mount.indexWork === work) mount.indexWork = undefined;
      if (mount.indexAbort === abort) {
        mount.indexAbort = undefined;
        mount.indexForced = false;
      }
      this.armDeferredIndex(mount);
    }
    if (needsResync && !this.closed) {
      if (force) await mount.lifecycle.resync();
      else mount.lifecycle.requestResync();
    }
  }

  private async drainDeferredIndex(mount: MountedStorage): Promise<void> {
    if (mount.indexTimer) {
      clearTimeout(mount.indexTimer);
      mount.indexTimer = undefined;
    }
    if (mount.indexWork) await mount.indexWork;
    if (mount.deferredProjection) await this.runDeferredIndex(mount, true);
  }

  /** Explicit query/maintenance barrier. Ordinary model reads use committed data immediately. */
  async flushDerivedIndex(id: string): Promise<void> {
    return this.usingMount(id, async (mount) => {
      await this.drainDeferredIndex(mount);
      if (mount.indexPending) await mount.lifecycle.resync();
      if (mount.indexPending)
        throw new DomainError(
          "PROJECTION_PENDING",
          "The query projection is still pending.",
          [],
          503,
        );
    });
  }

  private async mounted(id: string): Promise<MountedStorage> {
    await this.ready;
    assertSafeId(id);
    if (!this.mounts.has(id)) {
      const issues = await this.discoverCreatedStorages();
      const blocked = issues.find(
        ({ code, elementIds }) =>
          [
            "SOURCE_SCOPE_MISMATCH",
            "EXPLICIT_STORAGE_REQUIRED",
            "SOURCE_RECOVERY_REQUIRED",
          ].includes(code) && elementIds.includes(id),
      );
      if (blocked) throw new DomainError(blocked.code, blocked.message, [blocked], 409);
    }
    const mounted = this.mounts.get(id);
    if (!mounted)
      throw new DomainError(
        "NOT_FOUND",
        "Storage is not registered. Start the server with --storage for its path.",
        [],
        404,
      );
    return mounted;
  }

  private async readManifest(
    mount: MountedStorage,
  ): Promise<{ config: StorageConfig; contents: string }> {
    if (mount.bootConfig.modeler.sourceScope?.kind === "project" && this.primary)
      await this.readManifest(this.primary);
    const contents = await mount.files.read(STORAGE_CONFIG_FILE);
    let config: StorageConfig;
    try {
      if (contents === undefined)
        throw new DomainError(
          "MISSING_STORAGE_CONFIG",
          "The storage model.yaml is missing. Restore it and restart before editing.",
        );
      const parsed =
        mount.admission === "child"
          ? discoveredStorageConfig(contents, mount.path, mount.id)
          : parseStorageConfig(contents, mount.path, mount.trustRuntime);
      if (!parsed && parseStorageConfig(contents, mount.path, false).modeler.id === mount.id)
        throw new DomainError(
          "STORAGE_RESTART_REQUIRED",
          "This child is no longer marked as app-managed. Restore its manifest and restart, or open the trusted storage explicitly with --storage.",
          [],
          409,
        );
      if (!parsed || parsed.modeler.id !== mount.id)
        throw new DomainError(
          "STORAGE_ID_CHANGED",
          "The storage ID changed. Restart the server to register its new identity.",
          [],
          409,
        );
      config = parsed;
    } catch (error) {
      mount.restartRequired = true;
      void mount.git.close().catch(() => undefined);
      throw error;
    }
    mount.restartRequired ||= signature(config) !== mount.runtimeSignature;
    if (mount.restartRequired) {
      // Stop an old Git schedule as soon as changed runtime settings are observed.
      void mount.git.close().catch(() => undefined);
      throw new DomainError(
        "STORAGE_RESTART_REQUIRED",
        "Storage runtime settings changed. Restart the server to apply them before editing.",
        [],
        409,
      );
    }
    return { config, contents };
  }

  private async observe(
    mount: MountedStorage,
    observation?: SourceObservation,
    signal?: AbortSignal,
    reuse?: ObservedStorage,
  ): Promise<ObservedStorage> {
    return this.performanceTrace.measure("observe", async () => {
      signal?.throwIfAborted();
      const { config, contents } = await this.performanceTrace.measure("observe.manifest", () =>
        this.readManifest(mount),
      );
      // Native and diagram inputs are independent reads under this observation.
      // Acquire both afresh, draining all work before an error can release the
      // source lease. Native failures retain their earlier error precedence.
      const [nativeResult, diagramResult] = await Promise.allSettled([
        observation
          ? Promise.resolve(observation)
          : this.performanceTrace.measure(
              "observe.native",
              () => mount.framework.sourceObservation(undefined, signal).catch(frameworkError),
              (result) => ({ objects: result.objects.length, issues: result.issues.length }),
            ),
        this.performanceTrace.measure(
          "observe.diagram-files",
          async () => {
            const directories = [
              ...objectSourceDirectories,
              ...relationAnnotationSourceDirectories,
              ["views", "view"],
            ] as const;
            // These read-only scans are independent. Drain every scan before releasing
            // the observation/lease on failure, then preserve directory and file order.
            const scanned = await Promise.allSettled(
              directories.map(async ([directory]) => {
                signal?.throwIfAborted();
                const owner =
                  domainSourceDirectories.some(([root]) => root === directory) ||
                  directory === relationAnnotationDirectory
                    ? mount.objectFiles
                    : mount.files;
                return owner.scan(directory, [".yaml", ".yml", ".json"]);
              }),
            );
            const files: ParsedFile[] = [];
            for (const [index, [, kind]] of directories.entries()) {
              const result = scanned[index];
              if (result.status === "rejected") throw result.reason;
              for (const entry of result.value) files.push(this.parseFile(entry, kind, mount.path));
            }
            return files;
          },
          (files) => ({ files: files.length + 1 }),
        ),
      ]);
      if (nativeResult.status === "rejected") throw nativeResult.reason;
      signal?.throwIfAborted();
      const native = nativeResult.value;
      // A successful native observation remains independently repairable even
      // if a diagram source cannot be read or parsed.
      if (diagramResult.status === "rejected") {
        this.publishNativeObservation(mount, native, signal === undefined);
        throw diagramResult.reason;
      }
      const files: ParsedFile[] = [
        {
          path: STORAGE_CONFIG_FILE,
          contents,
          checksum: hashSource(contents),
          kind: "config",
          key: mount.id,
          data: config,
        },
        ...diagramResult.value,
      ];
      signal?.throwIfAborted();
      // Both observations still acquire every input afresh with the same confined
      // reads, hashes, parsing/error checks and drained scans. Only redundant
      // derivation is reusable, never source acquisition or an incomplete scan.
      const unchanged =
        reuse &&
        this.performanceTrace.measure("transaction.read-set.compare", () =>
          this.sameObservationInputs(reuse, files, native),
        );
      let reuseNativePublication = false;
      if (unchanged && !mount.nativeIndexPending && reuse.nativePublicationToken) {
        try {
          reuseNativePublication =
            mount.index.nativeObservationToken() === reuse.nativePublicationToken;
        } catch {
          /* Republish through the normal repairable path below. */
        }
      }
      const nativePublicationToken = reuseNativePublication
        ? reuse?.nativePublicationToken
        : this.publishNativeObservation(mount, native, signal === undefined);
      if (unchanged)
        return this.performanceTrace.measure(
          "projection.reuse",
          () => ({ ...reuse, nativePublicationToken }),
          () => ({ projections: 1, nativePublications: Number(reuseNativePublication) }),
        );
      return { ...this.project(mount, config, files, native), nativePublicationToken };
    });
  }

  private sameObservationInputs(
    previous: ObservedStorage,
    files: readonly ParsedFile[],
    native: SourceObservation,
  ): boolean {
    if (
      !native.complete ||
      !native.graph.complete ||
      !previous.native.complete ||
      !previous.graph.complete ||
      files.length !== previous.files.length ||
      native.objects.length !== previous.native.objects.length ||
      native.objects.some((source) => source.partial) ||
      previous.native.objects.some((source) => source.partial)
    )
      return false;
    // Arrays preserve duplicate identities/paths; a Map could conceal a conflict.
    // Exact bytes determine decoded headers/bodies with this mount's fixed catalog.
    const fileKeys = (values: readonly ParsedFile[]) =>
      values.map((file) => JSON.stringify([file.path, file.kind, file.key, file.checksum])).sort();
    const nativeKeys = (value: SourceObservation) =>
      value.objects
        .map((source) =>
          JSON.stringify([source.type, source.object.id, source.path, source.checksum]),
        )
        .sort();
    const graphKeys = (value: SourceObservation) =>
      value.graph.nodes
        .map((node) =>
          JSON.stringify([
            node.type,
            node.id,
            node.source.path,
            node.source.checksum,
            node.partial,
            node.references,
          ]),
        )
        .sort();
    const equal = (left: readonly string[], right: readonly string[]) =>
      left.length === right.length && left.every((entry, index) => entry === right[index]);
    return (
      equal(fileKeys(previous.files), fileKeys(files)) &&
      equal(nativeKeys(previous.native), nativeKeys(native)) &&
      equal(graphKeys(previous.native), graphKeys(native)) &&
      JSON.stringify(previous.native.issues) === JSON.stringify(native.issues) &&
      JSON.stringify(previous.graph.issues) === JSON.stringify(native.graph.issues)
    );
  }

  /** Independent source rows remain repairable even when graph validation/capacity fails. */
  private publishNativeObservation(
    mount: MountedStorage,
    native: SourceObservation,
    scheduleRepair: boolean,
  ): string | undefined {
    try {
      const publication = this.syncNativeProjection(mount, native);
      mount.nativeIndexPending = false;
      mount.nativeIndexError = undefined;
      return publication.observationToken;
    } catch (error) {
      this.pendingNativeIndex(mount, error, scheduleRepair);
    }
  }

  private syncNativeProjection(mount: MountedStorage, native: SourceObservation) {
    const objects = native.objects.map((source) => this.source(mount, source));
    const visiblePaths = new Set(
      native.graph.nodes.map((node) =>
        logicalPath(mount.sourceBase, resolve(mount.framework.config.root, node.source.path)),
      ),
    );
    const generation = mount.index.nativeStatus()?.generation ?? 0;
    return this.performanceTrace.measure("index.native", () =>
      mount.index.publishNative(
        {
          modelId: mount.id,
          objects,
          fingerprints: new Map(objects.map((source) => [source.path, source.checksum])),
          observedAt: native.graph.observedAt,
          complete: native.complete,
          visiblePaths,
        },
        { expectedGeneration: generation },
      ),
    );
  }

  private pendingNativeIndex(mount: MountedStorage, error: unknown, scheduleRepair = true): void {
    const message = error instanceof Error ? error.message : "Native source projection failed.";
    if (mount.nativeIndexError !== message)
      console.warn(
        JSON.stringify(
          withLogTimestamp({
            component: "model-studio",
            level: "warning",
            context: "native source projection",
            modelId: mount.id,
            code:
              error instanceof DomainError || error instanceof FrameworkError
                ? error.code
                : "NATIVE_PROJECTION_FAILED",
            message,
          }),
        ),
      );
    mount.nativeIndexPending = true;
    mount.nativeIndexError = message;
    if (scheduleRepair && !this.closed) mount.lifecycle.requestResync();
  }

  private parseFile(
    entry: SourceEntry,
    kind: Exclude<ParsedFile["kind"], "config">,
    namespace: string,
  ): ParsedFile {
    // Acquisition and confinement checks have already read these exact bytes.
    // Only parsing is reusable; fresh checksums and every read-set guard remain.
    // Keep bounded old/new versions so preparing a hypothetical edit does not
    // evict the unchanged bytes needed by the second authoritative observation.
    const cacheKey = `${namespace}\0${kind}\0${entry.path}\0${entry.checksum}`;
    const cached = this.parsedSources.get(cacheKey, entry.contents);
    if (cached) return { ...entry, kind, ...cached };
    return this.performanceTrace.measure(
      "source.parse",
      () => {
        const data = parseSourceData(entry.contents, entry.path) as Record<string, unknown>;
        if (!data || typeof data !== "object" || Array.isArray(data))
          throw new DomainError("INVALID_SOURCE_FILE", `${entry.path} must contain an object.`);
        if (kind === "annotation" && !sourceAnnotationSchema.safeParse(data).success)
          throw new DomainError(
            "INVALID_SOURCE_ANNOTATION",
            `${entry.path} must contain a valid model-local source annotation.`,
            [],
            422,
          );
        const key =
          kind === "view" && data.kind === "all-layout" ? allLayoutKey : String(data.id ?? "");
        if (key !== allLayoutKey) assertSafeId(key);
        this.parsedSources.set(cacheKey, entry.contents, { key, data });
        return { ...entry, kind, key, data };
      },
      () => ({ bytes: Buffer.byteLength(entry.contents, "utf8") }),
    );
  }

  /** Every reader and writer projects the same normalized observation; it never edits source data. */
  private project(
    mount: Pick<MountedStorage, "id" | "framework" | "sourceProfiles" | "sourceBase">,
    config: StorageConfig,
    files: ParsedFile[],
    native: SourceObservation,
  ): ObservedStorage {
    return this.performanceTrace.measure(
      "projection",
      () => this.buildProjection(mount, config, files, native),
      (result) => ({
        nodes: Object.keys(result.snapshot.document.entities).length,
        edges: Object.keys(result.snapshot.document.relationships).length,
        files: result.sources.length,
      }),
    );
  }

  private buildProjection(
    mount: Pick<MountedStorage, "id" | "framework" | "sourceProfiles" | "sourceBase">,
    config: StorageConfig,
    files: ParsedFile[],
    native: SourceObservation,
  ): ObservedStorage {
    const { graph } = native;
    const issues: Diagnostic[] = graph.issues.map((entry) =>
      issue(
        entry.code,
        entry.message,
        /DUPLICATE|CONFLICT|DISCOVERY/.test(entry.code) ? "error" : "warning",
      ),
    );
    const entities: Record<string, Entity> = {};
    const relationships: Record<string, Relationship> = {};
    const views: ModelDocument["views"] = {};
    let allLayout: ModelDocument["allLayout"];
    for (const { kind, key, data: raw } of files) {
      if (kind === "config" || kind === "annotation") continue;
      const data = structuredClone(raw) as Record<string, unknown>;
      const all = kind === "view" && data.kind === "all-layout";
      if (all) {
        if (
          allLayout ||
          Object.keys(data).some(
            (key) => !["kind", "nodes", "edges", "layout", "nodeHints"].includes(key),
          )
        )
          throw new DomainError(
            "INVALID_ALL_VIEW",
            "All-model layout may contain presentation only and must have exactly one source file. Membership and filters are computed.",
          );
        const { kind: _kind, ...layout } = data;
        allLayout = layout as unknown as ModelDocument["allLayout"];
      } else {
        const collection =
          kind === "entity" ? entities : kind === "relationship" ? relationships : views;
        if (Object.hasOwn(collection, key))
          throw new DomainError(
            "DUPLICATE_SOURCE_ID",
            `Multiple source files claim the same diagram ID: ${key}`,
            [],
            409,
          );
        (collection as Record<string, unknown>)[key] = data;
      }
    }
    const profile = this.performanceTrace.measure("projection.profile", () =>
      composeModelProfile(
        {
          ...config.modeler,
          entities,
          relationships,
          views,
          nativeSourceTypes: graph.nodes
            .filter((node) => mount.framework.definition(node.type)?.group === "safe")
            .map((node) => node.type),
        },
        this.availableProfiles(mount),
      ),
    );
    // Stored semantic types are fully qualified. Model-local profile IDs are
    // presentation aliases only (a primary system historically uses short IDs).
    const sourceByIdentity = new Map(files.map((file) => [`${file.kind}:${file.key}`, file]));
    for (const [kind, collection, types] of [
      ["entity", entities, profile.nodeTypes],
      ["relationship", relationships, profile.edgeTypes],
    ] as const) {
      for (const value of Object.values(collection)) {
        const type =
          types.find(
            (type) =>
              `${type.systemId ?? profile.id}:${type.localTypeId ?? type.id}` === value.type,
          ) ?? types.find((type) => type.id === value.type);
        const source = sourceByIdentity.get(`${kind}:${value.id}`);
        if (
          kind === "entity" &&
          (isRelationObjectId(value.id) || isRelationObjectType(type, profile.id))
        )
          throw new DomainError(
            "RELATION_OBJECT_SOURCE_FORBIDDEN",
            "Relationship objects must be projected from their canonical edge; a separate node file is not permitted.",
            [],
            409,
          );
        if (source && isDomainObjectSourcePath(source.path)) {
          if (!source.path.startsWith(`${domainSourceDirectory(kind, value, profile)}/`))
            throw new DomainError(
              "DOMAIN_SOURCE_OWNER_MISMATCH",
              `Source ${source.path} belongs to a different subsystem. Move it to its canonical domain before editing.`,
              [],
              409,
            );
          // Only known retired artifacts can enter the explicit planning conversion flow.
          if (
            !type &&
            (kind === "entity"
              ? /^dependencies:(task|milestone)$/.test(value.type)
              : /^(dependencies:dependsOn|planning:precedes|planning:requires)$/.test(value.type))
          )
            continue;
          try {
            domainObjectSchema(kind, value.type, profile, {
              allowLegacyPresentation: true,
              allowLegacyPortPresentation: true,
            }).parse(value);
          } catch (error) {
            throw new DomainError(
              "INVALID_DOMAIN_OBJECT",
              `Invalid canonical source ${source.path}: ${error instanceof Error ? error.message : "schema validation failed"}`,
              [],
              422,
            );
          }
        }
        if (type) value.type = type.id;
        if (kind === "entity")
          for (const port of (value as Entity).ports ?? []) {
            // Runtime diagrams keep a complete presentation shape; source ports are semantic.
            if (port.side === undefined) port.side = "right";
            if (port.edgeTypes)
              port.edgeTypes = port.edgeTypes.map(
                (id) =>
                  (
                    profile.edgeTypes.find(
                      (type) =>
                        `${type.systemId ?? profile.id}:${type.localTypeId ?? type.id}` === id,
                    ) ?? profile.edgeTypes.find((type) => type.id === id)
                  )?.id ?? id,
              );
          }
      }
    }
    const sources: StructuredIndexSource[] = files.map((file) => ({
      path: file.path,
      checksum: file.checksum,
      kind: file.kind,
      data: file.data as Record<string, unknown>,
      objectId: file.key,
    }));
    const nativeNodes = new Set<string>();
    const nativeEdges = new Set<string>();
    const nativeByPath = new Map(native.objects.map((source) => [source.path, source]));
    const typeMap = new Map(
      profile.nodeTypes
        .filter(isDotLocalSourceType)
        .map((type) => [`${type.systemId}:${type.localTypeId}`, type]),
    );
    const edgeMap = new Map(
      profile.edgeTypes
        .filter(isDotLocalSourceType)
        .map((type) => [`${type.systemId}:${type.localTypeId}`, type]),
    );
    const identities = new Map<string, number>();
    for (const node of graph.nodes)
      identities.set(
        nativeId(node.type, node.id),
        (identities.get(nativeId(node.type, node.id)) ?? 0) + 1,
      );
    for (const node of graph.nodes) {
      const id = nativeId(node.type, node.id);
      const definition = mount.framework.definition(node.type);
      if (!definition) continue;
      const type = typeMap.get(`${sourceOwnerSystem(definition.group)}:${node.type}`);
      if (!type) continue;
      if (identities.get(id)! > 1) {
        issues.push(
          issue(
            "SOURCE_IDENTITY_CONFLICT",
            `Multiple source files claim ${node.type}/${node.id}`,
            "error",
          ),
        );
        continue;
      }
      if (Object.hasOwn(entities, id) || Object.hasOwn(relationships, id))
        throw new DomainError(
          "SOURCE_ID_COLLISION",
          "A diagram object uses a reserved source-derived ID.",
          [],
          409,
        );
      const record = nativeByPath.get(node.source.path)!;
      const path = logicalPath(
        mount.sourceBase,
        resolve(mount.framework.config.root, node.source.path),
      );
      const header = node.partial
        ? (node.header as Record<string, unknown>)
        : mount.framework.encode(node.type, node.header);
      const properties: Record<string, Scalar> = {
        ...(!node.partial ? nativeDisplayProperties(definition, node.header) : {}),
        sourceType: node.type,
        sourceId: node.id,
        sourcePath: path,
        sourceChecksum: node.source.checksum,
        sourcePartial: node.partial,
      };
      for (const [key, spec] of Object.entries(type.properties ?? {})) {
        if (key.startsWith("source")) continue;
        const value = header[key];
        if (
          (typeof value === "string" ||
            typeof value === "number" ||
            typeof value === "boolean" ||
            value === null) &&
          propertyValueMatches(spec, value)
        ) {
          properties[key] = typeof value === "string" ? value.slice(0, 4096) : value;
        }
      }
      const metadata =
        header.metadata === undefined ? undefined : objectMetadataSchema.safeParse(header.metadata);
      const tags = header.tags === undefined ? undefined : objectTagsSchema.safeParse(header.tags);
      const flex = header.flex === undefined ? undefined : flexCardsSchema.safeParse(header.flex);
      if (metadata?.success === false || tags?.success === false || flex?.success === false)
        issues.push(
          issue(
            "SOURCE_ATTRIBUTES_PARTIAL",
            `Object ${node.type}/${node.id} has invalid metadata, tags or card envelopes; repair its native source to expose those fields.`,
            "warning",
            id,
          ),
        );
      // Native typed dependencies/readiness are nested objects and cannot ride
      // scalar entity properties; the planning builder reads them from entity
      // metadata (synthesized here from the decoded source, never authored).
      const headerRelations =
        header.relations !== null && typeof header.relations === "object"
          ? (header.relations as Record<string, unknown>)
          : undefined;
      const synthesizedMetadata: ObjectMetadata = {};
      if (
        !node.partial &&
        (node.type === "work_item" ||
          node.type === "planning_milestone" ||
          node.type === "planning_sync_point") &&
        Array.isArray(headerRelations?.dependencies)
      )
        synthesizedMetadata.planningDependencies = structuredClone(
          headerRelations.dependencies,
        ) as JsonValue;
      if (
        !node.partial &&
        node.type === "planning_sync_point" &&
        Array.isArray(header.readinessInputs)
      )
        synthesizedMetadata.readinessInputs = structuredClone(header.readinessInputs) as JsonValue;
      const entityMetadata: ObjectMetadata = {
        ...(metadata?.success ? metadata.data : {}),
        ...synthesizedMetadata,
      };
      entities[id] = {
        id,
        type: type.id,
        label: bound(header.title, bound(header.name, node.id)),
        properties,
        ...(Object.keys(entityMetadata).length ? { metadata: entityMetadata } : {}),
        ...(tags?.success ? { tags: tags.data } : {}),
        ...(flex?.success ? { flex: flex.data } : {}),
        ...(type.ports ? { ports: structuredClone(type.ports) } : {}),
      };
      nativeNodes.add(id);
      sources.push({
        path,
        checksum: node.source.checksum,
        kind: "dot-local",
        objectType: node.type,
        objectId: node.id,
        entityId: id,
        data: header,
        body: record.body,
      });
    }
    for (const node of graph.nodes) {
      const sourceId = nativeId(node.type, node.id);
      const definition = mount.framework.definition(node.type);
      if (!definition || !nativeNodes.has(sourceId)) continue;
      const dependencyOccurrences = new Map<string, number>();
      for (const reference of node.references) {
        const targetId = nativeId(reference.target.type, reference.target.id);
        const dependencyKey = `${reference.field}:${reference.target.type}:${reference.target.id.toLowerCase()}`;
        const dependencyOccurrence = dependencyOccurrences.get(dependencyKey) ?? 0;
        dependencyOccurrences.set(dependencyKey, dependencyOccurrence + 1);
        const relation = definition.relations.find(({ path }) => path === reference.field);
        const type =
          relation && edgeMap.get(`${sourceOwnerSystem(definition.group)}:${relation.edgeId}`);
        if (!type || !relation) continue;
        if (!nativeNodes.has(targetId)) {
          issues.push(
            issue(
              "SOURCE_RELATION_TARGET_MISSING",
              `${node.type}/${node.id}: ${reference.field} refers to an unavailable ${reference.target.type}/${reference.target.id}.`,
              "warning",
              sourceId,
            ),
          );
          continue;
        }
        const id = nativeEdgeId(
          node.type,
          node.id,
          reference.field,
          reference.target.type,
          reference.target.id,
          reference.field === "dependencies"
            ? nativeDependencyDiscriminator(
                node.header,
                reference.target.type,
                reference.target.id,
                dependencyOccurrence,
              )
            : undefined,
        );
        if (Object.hasOwn(relationships, id) || Object.hasOwn(entities, id))
          throw new DomainError(
            "SOURCE_ID_COLLISION",
            "A relationship uses a reserved source-derived ID.",
            [],
            409,
          );
        relationships[id] = {
          id,
          type: type.id,
          sourceId,
          targetId,
          sourcePortId: relation.portId,
          properties:
            !node.partial && entities[targetId]?.properties.sourcePartial === false
              ? nativeRelationDisplay(
                  definition,
                  relation,
                  mount.framework.definition(reference.target.type),
                )
              : {},
        };
        nativeEdges.add(id);
      }
    }
    const workLinks = projectWorkRelations({
      graph,
      modelId: mount.id,
      profile,
      entities,
      relationships,
    });
    issues.push(...workLinks.issues);
    for (const entity of workLinks.entities) {
      if (Object.hasOwn(relationships, entity.id))
        throw new DomainError(
          "SOURCE_ID_COLLISION",
          "A view reference uses a reserved source identity.",
          [],
          409,
        );
      entities[entity.id] = entity;
      nativeNodes.add(entity.id);
    }
    for (const edge of workLinks.relationships) {
      if (Object.hasOwn(relationships, edge.id) || Object.hasOwn(entities, edge.id))
        throw new DomainError(
          "SOURCE_ID_COLLISION",
          "A work link uses a reserved source-derived ID.",
          [],
          409,
        );
      relationships[edge.id] = edge;
      nativeEdges.add(edge.id);
    }
    const generic = projectKnowledgeRelations({
      graph,
      definitions: mount.framework.definitions,
      profile,
      entities,
    });
    issues.push(...generic.issues);
    for (const edge of generic.relationships) {
      if (Object.hasOwn(relationships, edge.id) || Object.hasOwn(entities, edge.id))
        throw new DomainError(
          "SOURCE_ID_COLLISION",
          "A relationship uses a reserved source-derived ID.",
          [],
          409,
        );
      relationships[edge.id] = edge;
      nativeEdges.add(edge.id);
    }
    for (const { annotation } of reconcileSourceAnnotations(
      files.filter((file) => file.kind === "annotation"),
    )) {
      const target = relationships[annotation.id];
      if (!nativeEdges.has(annotation.id) || !target) {
        issues.push(
          issue(
            "ORPHAN_SOURCE_ANNOTATION",
            "Relationship attributes refer to a missing source-derived edge. The attributes are retained for restoration.",
            "warning",
            annotation.id,
          ),
        );
        continue;
      }
      const { id: _id, kind: _kind, ...attributes } = annotation;
      Object.assign(target, attributes);
    }
    const relationObjects = projectRelationObjects({
      relationships,
      entities,
      views,
      allLayout,
      profile,
    });
    issues.push(...relationObjects.issues);
    for (const node of relationObjects.entities) {
      entities[node.id] = node;
      nativeNodes.add(node.id);
    }
    for (const id of relationObjects.unavailableRelationshipIds) delete relationships[id];
    // Removed/hidden source records disappear from projections. Their source/view files are not rewritten on read.
    for (const [id, edge] of Object.entries(relationships)) {
      if (!entities[edge.sourceId] || !entities[edge.targetId]) {
        issues.push(
          issue(
            "ORPHAN_DIAGRAM_RELATIONSHIP",
            "A relationship refers to a missing or hidden object. Its source file is retained for repair or restoration.",
            "warning",
            id,
            edge.sourceId,
            edge.targetId,
          ),
        );
        delete relationships[id];
      }
    }
    for (const view of Object.values(views)) {
      if (!view.nodes || !view.edges) continue;
      for (const [id, occurrence] of Object.entries(view.nodes))
        if (!entities[occurrence.entityId]) {
          delete view.nodes[id];
          if (view.nodeHints) delete view.nodeHints[id];
          issues.push(
            issue(
              "ORPHAN_VIEW_OCCURRENCE",
              "A view occurrence refers to a missing source object.",
              "warning",
              id,
            ),
          );
        }
      for (const [id, occurrence] of Object.entries(view.edges))
        if (
          !relationships[occurrence.relationshipId] ||
          !view.nodes[occurrence.sourceOccurrenceId] ||
          !view.nodes[occurrence.targetOccurrenceId]
        )
          delete view.edges[id];
      if (view.sourceMembership) {
        view.sourceMembership.nodeIds = view.sourceMembership.nodeIds.filter((id) =>
          Object.hasOwn(view.nodes, id),
        );
        view.sourceMembership.edgeIds = view.sourceMembership.edgeIds.filter((id) =>
          Object.hasOwn(view.edges, id),
        );
      }
    }
    if (allLayout) {
      for (const id of Object.keys(allLayout.nodes ?? {}))
        if (!entities[id]) delete allLayout.nodes[id];
      for (const id of Object.keys(allLayout.edges ?? {}))
        if (!relationships[id]) delete allLayout.edges[id];
      for (const id of Object.keys(allLayout.nodeHints ?? {}))
        if (!entities[id]) delete allLayout.nodeHints![id];
    }
    for (const [kind, entries, maximum] of [
      ["entities", entities, MAX_MODEL_ENTITIES],
      ["relationships", relationships, MAX_MODEL_RELATIONSHIPS],
    ] as const) {
      const limit = Math.min(maximum, this.options.projectionLimits?.[kind] ?? maximum);
      const count = Object.keys(entries).length;
      if (count > limit) {
        const message = `Model ${mount.id} projects ${count} ${kind}; the diagram limit is ${limit}. Inspect or repair native records independently.`;
        throw new DomainError(
          "PROJECTION_CAPACITY",
          message,
          [issue("PROJECTION_CAPACITY", message, "error", mount.id)],
          413,
        );
      }
    }
    const document = this.performanceTrace.measure("projection.validate", () =>
      parseDocument({
        schemaVersion: 1,
        id: mount.id,
        name: config.modeler.name,
        revision: config.modeler.revision,
        profile: config.modeler.profile,
        systems: profile.systems,
        ...(config.modeler.flexCardTypes ? { flexCardTypes: config.modeler.flexCardTypes } : {}),
        ...(config.modeler.identityAliases
          ? { identityAliases: config.modeler.identityAliases }
          : {}),
        entities,
        relationships,
        views,
        ...(allLayout ? { allLayout } : {}),
      }),
    );
    const checksum = hashSource(
      JSON.stringify(
        sources
          .map((source) => [source.path, source.checksum])
          .sort((left, right) => left[0].localeCompare(right[0])),
      ),
    );
    issues.sort((left, right) => JSON.stringify(left).localeCompare(JSON.stringify(right)));
    return {
      snapshot: { document, checksum },
      config,
      profile,
      files,
      sources,
      graph,
      native,
      nativeNodes,
      nativeEdges,
      issues,
    };
  }

  async get(id: string): Promise<ModelSnapshot> {
    return this.usingMount(id, async (mount) => {
      const committed = this.committedAtRead(mount);
      return committed
        ? structuredClone(committed.snapshot)
        : this.readPublished(mount, () => mount.index.readSnapshot()).snapshot;
    });
  }

  async getViewSourceSnapshot(id: string): Promise<ViewSourceObservation> {
    return this.usingMount(id, async (mount) => {
      const committed = this.committedAtRead(mount);
      if (committed)
        return structuredClone({
          snapshot: committed.snapshot,
          retainedViews: retainedViewSources(
            committed.observed.files,
            committed.observed.snapshot.document,
          ),
        });
      const projected = this.readProjection(mount);
      return { snapshot: projected.snapshot, retainedViews: projected.retainedViews };
    });
  }

  /** Explicit consistency barrier for maintenance and deterministic external-edit workflows. */
  async reconcile(id: string): Promise<ModelSnapshot> {
    return this.usingMount(id, async (mount) => {
      await this.drainDeferredIndex(mount);
      await mount.lifecycle.resync();
      if (mount.indexPending || mount.nativeIndexPending)
        throw new DomainError(
          "PROJECTION_PENDING",
          mount.indexError ?? mount.nativeIndexError ?? "Source reconciliation is pending.",
          [],
          503,
        );
      return this.readProjection(mount).snapshot;
    });
  }

  private committedAtRead(mount: MountedStorage): CommittedProjection | undefined {
    const committed = mount.committedProjection;
    if (!committed) return;
    try {
      const version = mount.index.publicationVersion();
      if (sameProjectionVersion(version, committed.expectedVersion)) return committed;
      // A peer may have published a newer source observation. Never let a local
      // deferred job overwrite it, or keep serving an older local overlay.
      const published = mount.index.readModel();
      if (
        published &&
        !published.pendingSourceWrite &&
        published.snapshot.document.revision >= committed.snapshot.document.revision
      ) {
        this.clearDeferredIndex(mount);
        mount.committedProjection = undefined;
        mount.indexPending = false;
        return;
      }
      this.clearDeferredIndex(mount);
      if (!this.closed) mount.lifecycle.requestResync();
    } catch (error) {
      this.pendingIndex(mount, error);
    }
    return committed;
  }

  private readProjection(mount: MountedStorage): StructuredReadProjection {
    return this.readPublished(mount, () => mount.index.readModel());
  }

  private readPublished<T extends Pick<StructuredReadProjection, "pendingSourceWrite">>(
    mount: MountedStorage,
    read: () => T | undefined,
  ): T {
    return this.performanceTrace.measure("projection.read", () => {
      try {
        const projection = read();
        if (!projection)
          throw new DomainError(
            "PROJECTION_PENDING",
            "The source projection is not ready. Reconciliation has been requested.",
            [],
            503,
          );
        if (projection.pendingSourceWrite) mount.indexPending = true;
        return projection;
      } catch (error) {
        this.pendingIndex(mount, error);
        throw error;
      }
    });
  }

  async list(): Promise<StorageSummary[]> {
    return this.listStorages();
  }
  async listStorages(): Promise<StorageSummary[]> {
    return this.admitted(() => this.scanStorages());
  }

  /**
   * Mount paths independent of projection success (retired-primary
   * migration reads). R3-E3: discovery only — never awaits `ready`,
   * whose rejection by a failed projection would hide every mount.
   */
  async listStoragePaths(): Promise<
    readonly { readonly id: string; readonly path: string; readonly sourceRoot?: string }[]
  > {
    return [...this.discoveredMountPaths.entries()].map(([id, entry]) => ({
      id,
      path: entry.path,
      sourceRoot: entry.config.root,
    }));
  }

  /** Internal migration handoff; do not reconstruct a writer from an unadmitted manifest. */
  conversionSourceOwner(id: string) {
    const owner = this.discoveredMountPaths.get(id);
    if (this.closed || !owner) return;
    const { files, objectFiles } = owner;
    const withDiagramLease = <T>(work: () => Promise<T>) => {
      const locked = () => files.withLock(work, { recover: false });
      const objectsLocked = () =>
        files === objectFiles ? locked() : objectFiles.withLock(locked, { recover: false });
      if (!owner.ownerBound) return objectsLocked();
      return this.admitted(async () => {
        const mount = this.mounts.get(id);
        if (mount) return this.withWriteLock(mount, work);
        const profileless = this.profilelessConversion;
        if (profileless?.id !== id)
          throw new DomainError(
            "LOCK_UNAVAILABLE",
            "The staged conversion has no admitted diagram journal.",
            [],
            409,
          );
        // The original primary had no shared-model lock; preserve its project → object → model order.
        return profileless.mergeFiles === objectFiles
          ? objectsLocked()
          : profileless.mergeFiles.withLock(objectsLocked, { recover: false });
      });
    };
    return {
      ...owner,
      withDiagramLease,
      checkDiagramTargets: (paths: readonly string[]) =>
        withDiagramLease(() => objectFiles.checkPublicationTargets(paths)),
      commit: (changes: readonly SourceChange[]) =>
        withDiagramLease(() => objectFiles.commit(this.ownedChanges(owner, changes))),
    };
  }

  private async scanStorages(): Promise<StorageSummary[]> {
    await this.ready;
    const result: StorageSummary[] = [];
    const issues: Diagnostic[] = [...this.discoveryIssues];
    for (const mount of this.mounts.values()) {
      try {
        const { document } = await this.get(mount.id);
        result.push({
          id: document.id,
          name: document.name,
          profile: document.profile,
          systems: document.systems,
          revision: document.revision,
          entityCount: Object.keys(document.entities).length,
          relationshipCount: Object.keys(document.relationships).length,
          storagePath: mount.path,
          storageKind: "dot-local",
        });
      } catch (error) {
        issues.push(
          issue(
            error instanceof DomainError &&
              ["PROJECTION_CAPACITY", "SOURCE_RECOVERY_REQUIRED"].includes(error.code)
              ? error.code
              : "UNREADABLE_STORAGE",
            error instanceof DomainError
              ? error.message
              : "A registered storage could not be read.",
            "error",
            mount.id,
          ),
        );
      }
    }
    this.openingIssues = issues;
    return result;
  }
  getIssues(): Diagnostic[] {
    return structuredClone([
      ...this.openingIssues,
      ...[...this.mounts.values()].flatMap((mount) => mount.issues),
    ]);
  }

  create(input: ModelDocument, sourceScope?: ModelSourceScope): Promise<ModelSnapshot> {
    return this.admitted(() => this.createStorage(input, sourceScope));
  }

  private async createStorage(
    input: ModelDocument,
    requested?: ModelSourceScope,
  ): Promise<ModelSnapshot> {
    await this.ready;
    if (this.options.primarySource?.[OWNER_BOUND_STORAGE])
      throw new DomainError(
        "VAULT_PUBLICATION_REFUSED",
        "New model admission is not enabled for the staged owner-bound diagram host.",
        [],
        409,
      );
    const document = parseDocument(structuredClone(input));
    assertSafeId(document.id);
    if (this.mounts.has(document.id) || this.creating.has(document.id))
      throw new DomainError("ALREADY_EXISTS", "A storage with this ID already exists.", [], 409);
    if (document.revision !== 0)
      throw new DomainError("INVALID_REVISION", "New storages must start at revision zero.");
    const primary = this.primary;
    if (requested === "project" && !primary)
      throw new DomainError(
        "PROJECT_SOURCE_UNAVAILABLE",
        "Project source scope requires a project-managed native storage.",
        [],
        409,
      );
    const sourceScope: SourceScopeBinding | undefined =
      primary && requested !== "isolated"
        ? { version: 1, kind: "project", primaryModelId: primary.id }
        : requested
          ? { version: 1, kind: "isolated" }
          : undefined;
    const path = join(this.parent, document.id);
    const initial = bootstrapModelSources(newStorageConfig(path, document, sourceScope), document);
    let committed = false;
    this.creating.add(document.id);
    try {
      const mount = await this.mount(path, {
        initial,
        onSourceCommitted: () => {
          committed = true;
        },
        admitNewChild: (prepare) => {
          const reserve = async () => {
            if (primary && sourceScope?.kind === "project") {
              await this.readManifest(primary);
              const parent = await this.observe(primary);
              const native = parent.native;
              const { manifest, layout, sources } = initial;
              const config = parseStorageConfig(manifest.contents, path, false);
              this.project(
                {
                  id: document.id,
                  framework: primary.framework,
                  sourceBase: primary.sourceBase,
                  sourceProfiles: primary.sourceProfiles,
                },
                config,
                [
                  {
                    ...manifest,
                    kind: "config",
                    key: document.id,
                    data: config,
                    checksum: hashSource(manifest.contents),
                  },
                  ...parent.files.filter((file) => isSharedSemanticSourcePath(file.path)),
                  ...[layout, ...sources].map(({ kind, path: sourcePath, contents }) =>
                    this.parseFile(
                      { path: sourcePath, contents, checksum: hashSource(contents) },
                      kind,
                      path,
                    ),
                  ),
                ],
                native,
              );
            }
            return this.withModelParent((parent) =>
              admitNewModel(
                parent,
                {
                  id: document.id,
                  primaryId: primary?.id,
                  explicitPaths: this.explicitMountPaths,
                },
                (directory) => prepare({ id: document.id, directory }),
              ),
            );
          };
          // Shared peer checks already hold the primary lease. Always acquire it
          // before quota, then the new child lease; release all before runtime startup.
          if (!primary) return reserve();
          const locked = () => primary.files.withLock(reserve, { recover: false });
          return primary.objectFiles === primary.files
            ? locked()
            : primary.objectFiles.withLock(locked, { recover: false });
        },
      });
      return await mount.files.withObservation(async () =>
        this.projectAndPublish(mount, await this.observe(mount), true),
      );
    } catch (error) {
      if (committed)
        throw new ModelCreatedProjectionError(
          document.id,
          error instanceof DomainError || error instanceof FrameworkError
            ? error.code
            : "PROJECTION_UNAVAILABLE",
        );
      if (error instanceof FrameworkError && error.code === "PATH") throw invalidStoragePath();
      throw error;
    } finally {
      this.creating.delete(document.id);
    }
  }

  private pendingIndex(mount: MountedStorage, error: unknown, scheduleRepair = true): void {
    const previous = mount.indexError;
    mount.indexError = error instanceof Error ? error.message : "Index reconciliation failed.";
    mount.indexPending = true;
    if (previous !== mount.indexError) {
      const code =
        error instanceof DomainError || error instanceof FrameworkError
          ? error.code
          : "INDEX_RECONCILIATION_FAILED";
      console.warn(
        JSON.stringify(
          withLogTimestamp({
            component: "model-studio",
            level: "warning",
            context: "diagram projection",
            modelId: mount.id,
            code,
            message: mount.indexError,
            ...(error instanceof Error &&
            (code === "SOURCE_LOCK_REENTRY" || !(error instanceof DomainError))
              ? { stack: error.stack }
              : {}),
          }),
        ),
      );
    }
    // A committed source write is never rolled back or reported as an uncommitted
    // command because a derived cache failed. Retry even if no watcher event arrives.
    const needsSourceChange =
      error instanceof DomainError &&
      ["SOURCE_RECOVERY_REQUIRED", "PROJECTION_CAPACITY"].includes(error.code);
    if (scheduleRepair && !this.closed && !mount.repair && !needsSourceChange) {
      mount.repair = setTimeout(
        () => {
          mount.repair = undefined;
          mount.lifecycle.requestResync();
        },
        Math.max(500, mount.bootConfig.modeler.debounceMs),
      );
      mount.repair.unref();
    }
  }

  /** Called under the source lock, including publication, for both writes and filesystem events. */
  private projectAndPublish(
    mount: MountedStorage,
    observed: ObservedStorage,
    committed = false,
    scheduleRepair = true,
  ): ModelSnapshot {
    const completing = mount.committedProjection?.snapshot.checksum === observed.snapshot.checksum;
    mount.issues = observed.issues;
    try {
      this.syncProjection(mount, observed);
      this.indexReady(mount);
    } catch (error) {
      this.pendingIndex(mount, error, scheduleRepair);
    }
    // An unsuccessful background refresh keeps serving and broadcasting the
    // previous valid database generation. A confirmed source write has its own receipt.
    if ((mount.indexPending || mount.nativeIndexPending) && !committed) return observed.snapshot;
    return this.publishObserved(mount, observed, committed || completing, completing);
  }

  private observationFingerprints(observed: ObservedStorage): Map<string, string> {
    const mount = this.mounts.get(observed.snapshot.document.id);
    const sharedObjects = mount && mount.objectFiles !== mount.files;
    return new Map([
      ...observed.files.map(
        (file) =>
          [
            projectionSourceKey(
              sharedObjects && isSharedSemanticSourcePath(file.path) ? "object" : "diagram",
              file.path,
            ),
            file.checksum,
          ] as const,
      ),
      ...observed.native.objects.map(
        (source) => [projectionSourceKey("native", source.path), source.checksum] as const,
      ),
    ]);
  }

  private projectionInput(
    mount: MountedStorage,
    observed: ObservedStorage,
    pendingSourceWrite = false,
  ) {
    return {
      document: observed.snapshot.document,
      profile: observed.profile,
      sourceFingerprint: observed.snapshot.checksum,
      sources: observed.sources,
      issues: observed.issues,
      pendingSourceWrite,
      sourceFingerprints: this.observationFingerprints(observed),
      readProjection: {
        retainedViews: retainedViewSources(observed.files, observed.snapshot.document),
        sourceObjects: (() => {
          const visible = new Set(observed.graph.nodes.map((node) => node.source.path));
          return [
            ...observed.native.objects
              .filter((source) => visible.has(source.path))
              .map((source) => this.source(mount, source)),
            ...domainSourceObjects(observed.files, observed.profile),
          ];
        })(),
        sourceObservedAt: observed.graph.observedAt,
      },
    };
  }

  private syncProjection(
    mount: MountedStorage,
    observed: ObservedStorage,
    pendingSourceWrite = false,
  ) {
    const generation = mount.index.status().generation;
    return this.performanceTrace.measure("index.sync", () =>
      mount.index.sync(this.projectionInput(mount, observed, pendingSourceWrite), {
        expectedGeneration: generation,
      }),
    );
  }

  private indexReady(mount: MountedStorage): void {
    this.clearDeferredIndex(mount);
    mount.committedProjection = undefined;
    mount.indexError = undefined;
    mount.indexPending = false;
    if (mount.repair) {
      clearTimeout(mount.repair);
      mount.repair = undefined;
    }
  }

  private publishObserved(
    mount: MountedStorage,
    observed: ObservedStorage,
    committed: boolean,
    force = false,
  ): ModelSnapshot {
    return this.performanceTrace.measure(
      "publication.repository",
      () => {
        mount.issues = observed.issues;
        let publication: { epoch: string; generation: number } | undefined;
        if (!mount.indexPending) {
          try {
            const state = mount.index.publicationVersion();
            if (state?.sourceFingerprint === observed.snapshot.checksum) publication = state;
          } catch {
            /* A committed source receipt remains valid without a derived generation. */
          }
        }
        const snapshot: ModelSnapshot = {
          ...observed.snapshot,
          ...(publication
            ? { projectionEpoch: publication.epoch, projectionGeneration: publication.generation }
            : {}),
          ...(committed
            ? {
                persistence: {
                  source: "committed" as const,
                  index:
                    mount.indexPending || mount.nativeIndexPending
                      ? ("pending" as const)
                      : ("fresh" as const),
                  ...(mount.indexError || mount.nativeIndexError
                    ? { error: mount.indexError ?? mount.nativeIndexError }
                    : {}),
                },
              }
            : {}),
        };
        if (mount.committedProjection?.observed === observed)
          mount.committedProjection.snapshot = snapshot;
        if (committed) mount.git.noteChange();
        const rollback =
          mount.optimisticFingerprint !== undefined &&
          mount.optimisticFingerprint !== snapshot.checksum;
        mount.optimisticFingerprint = undefined;
        if (force || mount.fingerprint !== snapshot.checksum || rollback) {
          mount.fingerprint = snapshot.checksum;
          for (const listener of this.listeners) {
            try {
              listener(mount.id, structuredClone(snapshot));
            } catch {
              /* Observers cannot roll back source publication. */
            }
          }
        }
        return mount.committedProjection?.observed === observed
          ? structuredClone(snapshot)
          : snapshot;
      },
      () => ({ listeners: this.listeners.size }),
    );
  }

  /** Independent promises: SQLite never holds a transaction across source file I/O. */
  private async commitPreparedProjection(
    mount: MountedStorage,
    changes: readonly SourceChange[],
    observed: ObservedStorage,
    receipt?: PreparedChangeReceipt,
  ): Promise<ModelSnapshot> {
    if (this.options.deferIndex !== false)
      return this.commitThenDeferProjection(mount, changes, observed, receipt);
    await mount.objectFiles.checkPublicationTargets(
      this.ownedChanges(mount, changes).map(({ path }) => path),
    );
    const verifyAdmission = this.mountedChildAdmission(mount);
    await verifyAdmission?.();
    if (!verifyAdmission) mount.indexPending = true;
    const sourceWrite = Promise.resolve().then(() =>
      this.performanceTrace.measure(
        "source.commit",
        () => this.commitSources(mount, changes, receipt),
        () => ({ changedFiles: changes.length }),
      ),
    );
    // A staged child must pass admission at the actual source effects before declaring index effects.
    const databaseWrite = (verifyAdmission ? sourceWrite : Promise.resolve()).then(() => {
      mount.indexPending = true;
      const result = this.syncProjection(mount, observed, true);
      mount.optimisticFingerprint = observed.snapshot.checksum;
      return result;
    });
    const [sourceResult, databaseResult] = await Promise.allSettled([sourceWrite, databaseWrite]);
    if (sourceResult.status === "rejected") {
      this.pendingIndex(mount, sourceResult.reason);
      // The DB may lead the failed or interrupted source write. Do not confirm it,
      // retry the source write, or infer the outcome of an unfinished file journal.
      mount.lifecycle.requestResync();
      if (sourceResult.reason instanceof DomainError && sourceResult.reason.code === "CONFLICT") {
        let fresh: ObservedStorage;
        try {
          fresh = await this.observe(mount);
        } catch (error) {
          this.pendingIndex(mount, error);
          throw new DomainError(
            "PROJECTION_PENDING",
            "Source files changed and their read projection could not be refreshed. Reconciliation is pending.",
            [],
            503,
          );
        }
        this.rejectChangedSource(mount, fresh, sourceResult.reason.message);
      }
      throw sourceResult.reason;
    }
    if (databaseResult.status === "fulfilled") {
      try {
        mount.index.confirmSourceWrite(databaseResult.value.generation);
        this.indexReady(mount);
      } catch (error) {
        this.pendingIndex(mount, error);
      }
    } else this.pendingIndex(mount, databaseResult.reason);
    // A failed derived write cannot turn a successful source commit into a retry.
    return this.publishObserved(mount, observed, true);
  }

  private async commitThenDeferProjection(
    mount: MountedStorage,
    changes: readonly SourceChange[],
    observed: ObservedStorage,
    receipt?: PreparedChangeReceipt,
  ): Promise<ModelSnapshot> {
    let expectedVersion: ProjectionVersion | undefined;
    try {
      expectedVersion = mount.index.publicationVersion();
    } catch (error) {
      this.pendingIndex(mount, error);
    }
    try {
      await this.performanceTrace.measure(
        "source.commit",
        () => this.commitSources(mount, changes, receipt),
        () => ({ changedFiles: changes.length }),
      );
    } catch (error) {
      this.pendingIndex(mount, error);
      mount.lifecycle.requestResync();
      if (error instanceof DomainError && error.code === "CONFLICT") {
        let fresh: ObservedStorage;
        try {
          fresh = await this.observe(mount);
        } catch (observing) {
          this.pendingIndex(mount, observing);
          throw new DomainError(
            "PROJECTION_PENDING",
            "Source files changed and their read projection could not be refreshed. Reconciliation is pending.",
            [],
            503,
          );
        }
        this.rejectChangedSource(mount, fresh, error.message);
      }
      throw error;
    }
    this.clearDeferredIndex(mount);
    mount.indexPending = true;
    const committed: CommittedProjection = {
      observed,
      expectedVersion,
      snapshot: observed.snapshot,
    };
    mount.committedProjection = committed;
    if (expectedVersion) mount.deferredProjection = committed;
    else mount.lifecycle.requestResync();
    this.touchIndexActivity(mount);
    // The source outcome is durable. The isolated overlay supports immediate
    // GETs without blessing an older SQL generation or retrying this mutation.
    return this.publishObserved(mount, observed, true);
  }

  /** Project exact bytes prepared for a durable commit, retaining all unchanged source observations. */
  private projectChanges(
    mount: MountedStorage,
    current: ObservedStorage,
    changes: readonly SourceChange[],
  ): ObservedStorage {
    const files = new Map(current.files.map((file) => [file.path, file]));
    let config = current.config;
    for (const change of changes) {
      if (change.contents === null) {
        files.delete(change.path);
        continue;
      }
      const kind =
        files.get(change.path)?.kind ??
        classifyObjectSourcePath(change.path) ??
        (isRelationAnnotationSourcePath(change.path) ? "annotation" : "view");
      const entry = {
        path: change.path,
        contents: change.contents,
        checksum: hashSource(change.contents),
      };
      if (kind === "config") {
        config = parseStorageConfig(change.contents, mount.path, mount.trustRuntime);
        files.set(change.path, { ...entry, kind, key: config.modeler.id, data: config });
      } else {
        const prepared = preparedSourceData(change);
        if (prepared?.kind === kind) {
          files.set(
            change.path,
            this.performanceTrace.measure(
              "source.prepared-value",
              () => {
                this.parsedSources.set(
                  `${mount.path}\0${kind}\0${entry.path}\0${entry.checksum}`,
                  entry.contents,
                  { key: prepared.key, data: prepared.data },
                );
                return { ...entry, ...prepared };
              },
              () => ({ bytes: Buffer.byteLength(entry.contents, "utf8") }),
            ),
          );
        } else files.set(change.path, this.parseFile(entry, kind, mount.path));
      }
    }
    return this.project(
      mount,
      config,
      [...files.values()].sort((left, right) => left.path.localeCompare(right.path)),
      current.native,
    );
  }

  private projectNativeChange(
    mount: MountedStorage,
    current: ObservedStorage,
    type: string,
    id: string,
    stored?: ReadObject,
  ): ObservedStorage {
    const replaced = current.native.objects.filter(
      (record) => record.type === type && record.object.id === id,
    );
    const objects = current.native.objects.filter(
      (record) => record.type !== type || record.object.id !== id,
    );
    const previous = replaced[0];
    if (stored) objects.push(stored);
    else if (mount.framework.supportsLifecycle(type) && previous && !previous.partial) {
      // Guarded deletes retain a tombstone. Only its excluded identity is needed
      // here; hidden bytes/checksums are never published as visible source data.
      objects.push({ ...previous, object: { ...previous.object, deletedAt: new Date() } });
    }
    const paths = new Set([
      ...replaced.map((record) => record.path),
      ...(stored ? [stored.path] : []),
    ]);
    const issues = current.native.issues.filter((entry) => !paths.has(entry.path));
    const complete = current.native.complete;
    const graph = projectSourceGraph(objects, mount.framework.definitions, { complete, issues });
    const projected = this.project(mount, current.config, current.files, {
      objects,
      graph,
      complete,
      issues,
    });
    // Read projection can hide dangling links. A write must still respect every
    // authored reference, including records whose other endpoint is unavailable.
    const authoredRelationships = Object.fromEntries(
      current.files
        .filter((file) => file.kind === "relationship")
        .map((file) => [file.key, file.data as Relationship]),
    );
    const authoredViews = Object.fromEntries(
      current.files
        .filter((file) => file.kind === "view" && file.key !== allLayoutKey)
        .map((file) => [file.key, file.data as ModelDocument["views"][string]]),
    );
    assertRelationObjectReferences(current.snapshot.document, {
      ...projected.snapshot.document,
      relationships: { ...projected.snapshot.document.relationships, ...authoredRelationships },
      views: { ...current.snapshot.document.views, ...authoredViews },
    });
    return projected;
  }

  private async transactionBase(
    mount: MountedStorage,
    expectedRevision: number,
    expectedChecksum: string,
  ): Promise<ObservedStorage> {
    const current = await this.observe(mount);
    if (
      current.snapshot.document.revision !== expectedRevision ||
      current.snapshot.checksum !== expectedChecksum
    ) {
      // Repair the read model before the UI reloads/rebases this rejected edit.
      // The fresh observation is already required by the guarded write path.
      this.rejectChangedSource(
        mount,
        current,
        "Source files changed since they were read. Reload and review before retrying.",
      );
    }
    return current;
  }

  private rejectChangedSource(
    mount: MountedStorage,
    observed: ObservedStorage,
    message: string,
  ): never {
    this.projectAndPublish(mount, observed);
    if (mount.indexPending)
      throw new DomainError(
        "PROJECTION_PENDING",
        "Source files changed, but their refreshed read projection is still pending. Wait for reconciliation before retrying.",
        [],
        503,
      );
    throw new DomainError("CONFLICT", message, [], 409);
  }

  /** Include retained placements while planning. Visibility filtering is only a read projection. */
  private rawMergeViews(
    current: ObservedStorage,
    semantic = current.snapshot.document,
  ): ModelDocument {
    const document = structuredClone(semantic);
    for (const file of current.files)
      if (file.kind === "view") {
        if (file.key === allLayoutKey) {
          const { kind: _kind, ...layout } = structuredClone(file.data) as {
            kind: string;
          } & NonNullable<ModelDocument["allLayout"]>;
          document.allLayout = layout;
        } else
          document.views[file.key] = structuredClone(file.data) as ModelDocument["views"][string];
      }
    return document;
  }

  private nativeMergeReadSet(observed: SourceObservation): string {
    return evolutionDigest({
      complete: observed.complete,
      graphComplete: observed.graph.complete,
      issues: observed.issues,
      objects: observed.objects
        .map((value) => ({
          type: value.type,
          id: value.object.id,
          path: value.path,
          checksum: value.checksum,
          partial: !!value.partial,
        }))
        .sort((a, b) => a.path.localeCompare(b.path)),
    });
  }

  async assertEvolutionArtifactWrite(id: string): Promise<void> {
    return this.usingMount(id, async (mount) => {
      try {
        mount.framework.assertWritable();
      } catch (error) {
        frameworkError(error);
      }
    });
  }

  private mergeNativeObservation(
    mount: MountedStorage,
    current: SourceObservation,
    objects: readonly ReadObject[],
  ): SourceObservation {
    return {
      objects,
      complete: current.complete,
      issues: current.issues,
      graph: projectSourceGraph(objects, mount.framework.definitions, {
        complete: current.complete,
        issues: current.issues,
      }),
    };
  }

  private mergeSourceChanges(
    mount: MountedStorage,
    current: ObservedStorage,
    base: ObservedStorage,
    previous: ModelDocument,
    proposed: ModelDocument,
    relationshipAliases: Record<string, string | null>,
  ): SourceChange[] {
    const changes = planModelChanges(
      {
        storageId: mount.id,
        document: previous,
        profile: current.profile,
        issues: current.issues,
        files: base.files,
        format: current.config.modeler.format,
        nativeNodes: base.nativeNodes,
        nativeEdges: base.nativeEdges,
        retainedNodes: new Set(
          base.native.objects.map((value) => nativeId(value.type, value.object.id)),
        ),
      },
      () => proposed,
      {},
      this.performanceTrace,
    );
    // Retired derived edges no longer belong to the post-native read set, but their annotations still need exact disposal.
    for (const file of base.files)
      if (
        file.kind === "annotation" &&
        Object.hasOwn(relationshipAliases, file.key) &&
        relationshipAliases[file.key] !== file.key &&
        !proposed.relationships[file.key] &&
        !changes.some((change) => change.path === file.path)
      )
        changes.push({ path: file.path, expectedChecksum: file.checksum, contents: null });
    return changes;
  }

  private jointMergeChanges(
    mount: MountedStorage,
    primary: readonly SourceChange[],
    native: readonly NativeSourceMergeChange[],
    peers: readonly { mount: MountedStorage; changes: readonly SourceChange[] }[],
  ): SourceChange[] {
    const owned = (owner: MountedStorage, values: readonly SourceChange[]) =>
      this.ownedChanges(owner, values).map((change) => ({
        ...change,
        path:
          mount.mergeFiles === owner.objectFiles
            ? change.path
            : `${logicalPath(mount.mergeFiles.root, owner.objectFiles.root)}/${change.path}`,
      }));
    const changes = [
      ...owned(mount, primary),
      ...peers.flatMap((peer) => owned(peer.mount, peer.changes)),
      ...native.map((change) => ({
        path: logicalPath(mount.mergeFiles.root, resolve(mount.framework.config.root, change.path)),
        expectedChecksum: change.expectedChecksum,
        contents: change.contents,
      })),
    ];
    const byPath = new Map<string, SourceChange>();
    for (const change of changes) {
      const previous = byPath.get(change.path);
      if (
        previous &&
        (previous.expectedChecksum !== change.expectedChecksum ||
          previous.contents !== change.contents)
      )
        throw new DomainError(
          "OBJECT_MERGE_SHARED_CONFLICT",
          "Two models propose different changes to the same shared source. Resolve their annotations or view recipes first.",
          [],
          409,
        );
      byPath.set(change.path, change);
    }
    return [...byPath.values()].sort((a, b) => a.path.localeCompare(b.path));
  }

  /** Canonical native fields, Markdown, authored objects and every shared model view use one reviewed journal. */
  async prepareObjectMerge(
    id: string,
    input: ObjectMergeRequest,
  ): Promise<{ plan: ObjectMergePlan; prepared?: NativePreparedMerge; proposedChecksum?: string }> {
    return this.usingMount(id, (mount) =>
      this.withWriteLock(mount, () =>
        this.withJointNativeLease(mount, async () => {
          const current = await this.transactionBase(
            mount,
            input.expectedRevision,
            input.expectedChecksum,
          );
          const request: ObjectMergeRequest = {
            ...input,
            groups: input.groups.map((group) => ({
              ...group,
              survivorId: resolveEntityAlias(current.snapshot.document, group.survivorId),
              memberIds: group.memberIds.map((member) =>
                resolveEntityAlias(current.snapshot.document, member),
              ),
            })),
            resolutions: Object.fromEntries(
              Object.entries(input.resolutions ?? {}).filter(([key]) => !key.startsWith("peer.")),
            ),
          };
          const now = new Date();
          const sources = await planNativeSources({
            document: current.snapshot.document,
            profile: current.profile,
            native: current.native,
            framework: mount.framework,
            request,
            now,
          });
          const native = this.mergeNativeObservation(mount, current.native, sources.objects);
          const afterNative = this.project(mount, current.config, current.files, native);
          const projection = this.rawMergeViews(current, afterNative.snapshot.document);
          // A changed native endpoint can temporarily hide an authored edge. Preserve it for core rewiring.
          for (const edge of Object.values(current.snapshot.document.relationships))
            if (!current.nativeEdges.has(edge.id))
              projection.relationships[edge.id] = structuredClone(edge);
          for (const node of Object.values(current.snapshot.document.entities))
            if (isRelationObjectId(node.id)) projection.entities[node.id] = structuredClone(node);
          const relationshipAliases = nativeRelationshipAliases(
            current.snapshot.document,
            afterNative.snapshot.document,
            current.nativeEdges,
            sources.aliases,
          );
          const nativeDiagnostics = [...sources.diagnostics];
          const beforeIssues = new Set(
            current.issues.map((value) => JSON.stringify([value.code, value.message])),
          );
          for (const value of afterNative.issues)
            if (
              /TARGET_MISSING|INVALID/.test(value.code) &&
              !beforeIssues.has(JSON.stringify([value.code, value.message]))
            )
              nativeDiagnostics.push({ ...value, severity: "error" });
          for (const file of current.files)
            if (
              file.kind === "relationship" &&
              !current.snapshot.document.relationships[file.key]
            ) {
              const edge = file.data as Relationship;
              if (sources.aliases[edge.sourceId] || sources.aliases[edge.targetId])
                nativeDiagnostics.push(
                  issue(
                    "OBJECT_MERGE_HIDDEN_RELATIONSHIP",
                    "Restore or repair the other endpoint of a retained authored relationship before merging its source.",
                    "error",
                    edge.id,
                  ),
                );
            }
          const plan = planObjectMerge(current.snapshot.document, current.profile, request, {
            nativeProjection: {
              document: projection,
              relationshipAliases,
              conflicts: sources.conflicts,
              diagnostics: nativeDiagnostics,
              warnings: sources.warnings,
              preserveUnobservedViewMembers: true,
              changes: sources.summaries.map((value) => ({
                kind: "source",
                action: value.action === "update" ? "update" : "remove",
                id: nativeId(value.type, value.id),
                message: `${value.action} canonical ${value.type}/${value.id}; complete fields and Markdown are included in the preview.`,
              })),
            },
          });
          const publicPlan = plan as ObjectMergePlan & {
            nativeChanges: NativeSourceMergePreview[];
            retainedViewChanges: NativeViewMergePreview[];
            peerChanges: NativePeerMergePreview[];
          };
          publicPlan.nativeChanges = sources.summaries;
          publicPlan.retainedViewChanges = [];
          publicPlan.peerChanges = [];
          if (!plan.valid || !plan.changed) return { plan };
          try {
            plan.proposed.revision = current.snapshot.document.revision + 1;
            const baseline = this.rawMergeViews(current, afterNative.snapshot.document);
            for (const edge of Object.values(current.snapshot.document.relationships))
              if (!current.nativeEdges.has(edge.id))
                baseline.relationships[edge.id] = structuredClone(edge);
            const changes = this.mergeSourceChanges(
              mount,
              current,
              afterNative,
              baseline,
              plan.proposed,
              plan.relationshipAliases,
            );
            const final = this.projectChanges(mount, afterNative, changes);
            const errors = validateDocument(final.snapshot.document, final.profile).filter(
              (value) => value.severity === "error",
            );
            if (errors.length)
              throw new DomainError("OBJECT_MERGE_INVALID", errors[0]!.message, errors, 409);
            const rawChanges = (before: ObservedStorage, after: ObservedStorage) =>
              after.files
                .filter((file) => file.kind === "view")
                .flatMap((file) => {
                  const old = before.files.find((value) => value.path === file.path);
                  return old?.checksum === file.checksum
                    ? []
                    : [{ viewId: file.key, before: old?.data ?? null, after: file.data }];
                });
            publicPlan.retainedViewChanges = rawChanges(current, final);
            const peers: {
              mount: MountedStorage;
              current: ObservedStorage;
              observed: ObservedStorage;
              changes: SourceChange[];
            }[] = [];
            const peerObservations: { mount: MountedStorage; observed: ObservedStorage }[] = [];
            await this.checkSourcePeers(mount, current, (owner, observed) => {
              if (owner !== mount) peerObservations.push({ mount: owner, observed });
            });
            const sharedChanges = changes.filter((change) =>
              isSharedSemanticSourcePath(change.path),
            );
            for (const peer of peerObservations) {
              const base = this.project(
                peer.mount,
                peer.observed.config,
                peer.observed.files,
                native,
              );
              const semantic = this.projectChanges(peer.mount, base, sharedChanges);
              const previous = this.rawMergeViews(peer.observed, semantic.snapshot.document);
              previous.revision = peer.observed.snapshot.document.revision;
              const proposed = structuredClone(previous);
              const entityAliases = { ...plan.entityAliases },
                edgeAliases = { ...plan.relationshipAliases };
              const conflicts: ObjectMergeConflict[] = [],
                effects: ObjectMergeChange[] = [];
              const prefix = `peer.${encodeURIComponent(peer.mount.id)}.`;
              const resolutions = Object.fromEntries(
                Object.entries(input.resolutions ?? {})
                  .filter(([key]) => key.startsWith(prefix))
                  .map(([key, value]) => [key.slice(prefix.length), value]),
              );
              repairRelationshipObjectReferences(
                proposed,
                peer.observed.profile,
                entityAliases,
                edgeAliases,
                resolutions,
                conflicts,
              );
              repairMergedViews(
                peer.observed.snapshot.document,
                proposed,
                entityAliases,
                edgeAliases,
              );
              repairMergedSources(
                proposed,
                peer.observed.profile,
                entityAliases,
                edgeAliases,
                resolutions,
                conflicts,
                effects,
              );
              for (const conflict of conflicts) {
                conflict.id = prefix + conflict.id;
                conflict.message = `Model ${peer.mount.id}: ${conflict.message}`;
              }
              plan.conflicts.push(...conflicts);
              plan.unresolvedConflictIds.push(
                ...conflicts.filter((value) => !value.resolved).map((value) => value.id),
              );
              proposed.identityAliases = mergedIdentityAliases(
                peer.observed.snapshot.document.identityAliases,
                { entities: entityAliases, relationships: edgeAliases },
              );
              proposed.revision = peer.observed.snapshot.document.revision + 1;
              const peerChanges = this.mergeSourceChanges(
                peer.mount,
                peer.observed,
                semantic,
                previous,
                proposed,
                edgeAliases,
              );
              const observed = this.projectChanges(peer.mount, semantic, peerChanges);
              const errors = validateDocument(observed.snapshot.document, observed.profile).filter(
                (value) => value.severity === "error",
              );
              if (errors.length)
                throw new DomainError(
                  "OBJECT_MERGE_PEER_INVALID",
                  `Model ${peer.mount.id}: ${errors[0]!.message}`,
                  errors,
                  409,
                );
              peers.push({
                mount: peer.mount,
                current: peer.observed,
                observed,
                changes: peerChanges,
              });
              publicPlan.peerChanges.push({
                modelId: peer.mount.id,
                before: peer.observed.snapshot,
                proposed: observed.snapshot,
                viewChanges: rawChanges(peer.observed, observed),
                effects,
              });
            }
            if (plan.unresolvedConflictIds.length) {
              plan.valid = false;
              return { plan };
            }
            const joint = this.jointMergeChanges(mount, changes, sources.changes, peers);
            await mount.mergeFiles.validateChanges(joint);
            const verified = await this.observe(mount);
            if (
              verified.snapshot.checksum !== current.snapshot.checksum ||
              this.nativeMergeReadSet(verified.native) !== this.nativeMergeReadSet(current.native)
            )
              this.rejectChangedSource(
                mount,
                verified,
                "Source files changed while the merge was prepared. Review again.",
              );
            for (const peer of peers)
              if (
                (await this.observe(peer.mount, verified.native)).snapshot.checksum !==
                peer.current.snapshot.checksum
              )
                throw new DomainError(
                  "CONFLICT",
                  `Model ${peer.mount.id} changed during merge preparation. Review again.`,
                  [],
                  409,
                );
            plan.proposed = final.snapshot.document;
            const prepared: NativePreparedMerge = {
              version: 1,
              modelId: id,
              before: current.snapshot,
              proposed: final.snapshot,
              profileDigest: evolutionDigest(current.profile),
              workspaceId: mount.mergeFiles.workspaceId,
              preparedAt: now.toISOString(),
              nativeReadSetDigest: this.nativeMergeReadSet(current.native),
              nativeChanges: sources.changes,
              changes,
              peers: peers.map((peer) => ({
                modelId: peer.mount.id,
                before: peer.current.snapshot,
                proposed: peer.observed.snapshot,
                profileDigest: evolutionDigest(peer.current.profile),
                changes: peer.changes,
              })),
              digest: "",
            };
            prepared.digest = evolutionDigest({ ...prepared, digest: undefined });
            return { plan, prepared, proposedChecksum: final.snapshot.checksum };
          } catch (error) {
            if (!(error instanceof DomainError)) throw error;
            plan.valid = false;
            plan.diagnostics.push(
              ...(error.details.length
                ? error.details
                : [issue(error.code, error.message, "error")]),
            );
            return { plan };
          }
        }),
      ),
    );
  }

  /** Check older reviewed plans against today's route policy before the outer journal links intent. */
  async checkPreparedObjectMergePublication(
    id: string,
    prepared: NativePreparedMerge,
  ): Promise<void> {
    if (!this.options.primarySource?.[OWNER_BOUND_STORAGE]) return;
    this.assertPreparedObjectMergeIdentity(id, prepared);
    await this.usingMount(id, (mount) =>
      this.withWriteLock(mount, async () => {
        if (mount.mergeFiles.workspaceId !== prepared.workspaceId)
          throw new DomainError(
            "OBJECT_MERGE_WORKSPACE_CHANGED",
            "The reviewed merge belongs to a different source workspace.",
            [],
            409,
          );
        const peers = prepared.peers.map((peer) => {
          const peerMount = this.mounts.get(peer.modelId);
          if (!peerMount || peerMount.framework !== mount.framework)
            throw new DomainError(
              "OBJECT_MERGE_STALE",
              "A reviewed peer no longer shares this source workspace.",
              [],
              409,
            );
          return { mount: peerMount, changes: peer.changes };
        });
        const joint = this.jointMergeChanges(
          mount,
          prepared.changes,
          prepared.nativeChanges,
          peers,
        );
        await mount.mergeFiles.validateChanges(joint);
      }),
    );
  }

  private assertPreparedObjectMergeIdentity(id: string, prepared: NativePreparedMerge): void {
    if (
      prepared.version !== 1 ||
      prepared.modelId !== id ||
      prepared.digest !== evolutionDigest({ ...prepared, digest: undefined })
    )
      throw new DomainError(
        "OBJECT_MERGE_INTENT_INVALID",
        "The stored native merge intent failed its integrity guard.",
        [],
        409,
      );
  }

  /** Apply only the stored exact bytes. Never rerun a merge or a view query during publication. */
  async applyPreparedObjectMerge(
    id: string,
    request: { prepared: NativePreparedMerge; planId: string; requestId: string },
  ) {
    assertRequestId(request.requestId);
    const prepared = request.prepared;
    this.assertPreparedObjectMergeIdentity(id, prepared);
    const changeSetId = request.planId.replace(/^merge-/, "");
    assertPreparedId(changeSetId);
    return this.usingMount(id, async (mount) => {
      const result = await this.withWriteLock(mount, () =>
        this.withJointNativeLease(mount, async () => {
          if (mount.mergeFiles.workspaceId !== prepared.workspaceId)
            throw new DomainError(
              "OBJECT_MERGE_WORKSPACE_CHANGED",
              "The reviewed merge belongs to a different source workspace.",
              [],
              409,
            );
          const payloadHash = preparedRequestHash(mount.mergeFiles.workspaceId, id, changeSetId);
          const existing = await mount.mergeFiles.readChangeReceipt(request.requestId);
          if (existing) {
            if (
              existing.payloadHash !== payloadHash ||
              existing.modelId !== id ||
              existing.operationsDigest !== prepared.digest
            )
              throw new DomainError(
                "REQUEST_ID_CONFLICT",
                "This request ID already identifies a different native merge.",
                [],
                409,
              );
            return {
              before: prepared.before,
              snapshot: prepared.proposed,
              receipt: {
                ...existing,
                peers: prepared.peers.map((peer) => ({
                  modelId: peer.modelId,
                  baseChecksum: peer.before.checksum,
                  checksum: peer.proposed.checksum,
                  revision: peer.proposed.document.revision,
                })),
              },
              replayed: true,
              projection: { status: "unknown" as const },
            };
          }
          const current = await this.transactionBase(
            mount,
            prepared.before.document.revision,
            prepared.before.checksum,
          );
          if (
            evolutionDigest(current.profile) !== prepared.profileDigest ||
            this.nativeMergeReadSet(current.native) !== prepared.nativeReadSetDigest
          )
            throw new DomainError(
              "OBJECT_MERGE_STALE",
              "Native records or vocabulary changed after this merge was reviewed. Preview again.",
              [],
              409,
            );
          let objects = [...current.native.objects];
          for (const change of prepared.nativeChanges) {
            const before = objects.find(
              (value) => value.type === change.type && value.object.id === change.id,
            );
            if (
              !before ||
              before.path !== change.path ||
              before.checksum !== change.expectedChecksum
            )
              throw new DomainError(
                "OBJECT_MERGE_STALE",
                "A canonical source changed after the merge preview.",
                [],
                409,
              );
            const guarded = await mount.framework.guardChange(
              change.type,
              change.id,
              change.expectedChecksum,
              change.action === "delete"
                ? { delete: true }
                : {
                    object: mount.framework.decode(change.type, change.object),
                    body: change.body ?? "",
                  },
              new Date(prepared.preparedAt),
            );
            const candidate =
              "delete" in guarded
                ? undefined
                : mount.framework.candidate(change.type, guarded.object, guarded.body, change.path);
            if ((candidate?.raw ?? null) !== change.contents)
              throw new DomainError(
                "OBJECT_MERGE_POLICY_CHANGED",
                "Native workflow validation changed the reviewed result. Prepare and review again.",
                [],
                409,
              );
            objects = objects.filter((value) => value.path !== change.path);
            if (candidate) objects.push({ ...candidate, checksum: hashSource(candidate.raw) });
          }
          const native = this.mergeNativeObservation(mount, current.native, objects);
          const afterNative = this.project(mount, current.config, current.files, native);
          const observed = this.projectChanges(mount, afterNative, prepared.changes);
          if (
            observed.snapshot.checksum !== prepared.proposed.checksum ||
            evolutionDigest(observed.snapshot.document) !==
              evolutionDigest(prepared.proposed.document)
          )
            throw new DomainError(
              "OBJECT_MERGE_DIVERGED",
              "The exact source bytes no longer project to the reviewed result.",
              [],
              409,
            );
          const peerObservations: { mount: MountedStorage; observed: ObservedStorage }[] = [];
          await this.checkSourcePeers(mount, current, (owner, value) => {
            if (owner !== mount) peerObservations.push({ mount: owner, observed: value });
          });
          if (
            evolutionDigest(peerObservations.map((peer) => peer.mount.id).sort()) !==
            evolutionDigest(prepared.peers.map((peer) => peer.modelId).sort())
          )
            throw new DomainError(
              "OBJECT_MERGE_SCOPE_CHANGED",
              "The set of models sharing these records changed. Preview again.",
              [],
              409,
            );
          const peers: {
            mount: MountedStorage;
            current: ObservedStorage;
            observed: ObservedStorage;
            changes: SourceChange[];
          }[] = [];
          const sharedChanges = prepared.changes.filter((change) =>
            isSharedSemanticSourcePath(change.path),
          );
          for (const peer of prepared.peers) {
            const target = peerObservations.find((value) => value.mount.id === peer.modelId)!;
            if (
              target.observed.snapshot.checksum !== peer.before.checksum ||
              evolutionDigest(target.observed.profile) !== peer.profileDigest
            )
              throw new DomainError(
                "OBJECT_MERGE_STALE",
                `Model ${peer.modelId} changed after the preview. Review all affected views again.`,
                [],
                409,
              );
            const semantic = this.projectChanges(
              target.mount,
              this.project(target.mount, target.observed.config, target.observed.files, native),
              sharedChanges,
            );
            const after = this.projectChanges(target.mount, semantic, peer.changes);
            if (
              after.snapshot.checksum !== peer.proposed.checksum ||
              evolutionDigest(after.snapshot.document) !== evolutionDigest(peer.proposed.document)
            )
              throw new DomainError(
                "OBJECT_MERGE_DIVERGED",
                `The exact result for model ${peer.modelId} differs from its preview.`,
                [],
                409,
              );
            peers.push({
              mount: target.mount,
              current: target.observed,
              observed: after,
              changes: peer.changes,
            });
          }
          const joint = this.jointMergeChanges(
            mount,
            prepared.changes,
            prepared.nativeChanges,
            peers,
          );
          await mount.mergeFiles.validateChanges(joint);
          const verified = await this.observe(mount);
          if (
            verified.snapshot.checksum !== current.snapshot.checksum ||
            this.nativeMergeReadSet(verified.native) !== prepared.nativeReadSetDigest
          )
            this.rejectChangedSource(
              mount,
              verified,
              "Sources changed while the reviewed merge was checked. Preview again.",
            );
          for (const peer of peers)
            if (
              (await this.observe(peer.mount, verified.native)).snapshot.checksum !==
              peer.current.snapshot.checksum
            )
              throw new DomainError(
                "CONFLICT",
                `Model ${peer.mount.id} changed while the reviewed merge was checked.`,
                [],
                409,
              );
          const receipt: PreparedChangeReceipt = {
            requestId: request.requestId,
            payloadHash,
            changeSetId,
            workspaceId: prepared.workspaceId,
            modelId: id,
            operationsDigest: prepared.digest,
            validationDigest: prepared.profileDigest,
            baseRevision: prepared.before.document.revision,
            baseChecksum: prepared.before.checksum,
            revision: prepared.proposed.document.revision,
            checksum: prepared.proposed.checksum,
            recordedAt: new Date().toISOString(),
            source: "committed",
          };
          await mount.mergeFiles.commit(joint, receipt);
          let snapshot = prepared.proposed;
          for (const entry of [{ mount, observed }, ...peers]) {
            try {
              this.syncNativeProjection(entry.mount, native);
              entry.mount.nativeIndexPending = false;
              entry.mount.nativeIndexError = undefined;
              const published = this.projectAndPublish(entry.mount, entry.observed, true);
              if (entry.mount === mount) snapshot = published;
            } catch (error) {
              this.pendingIndex(entry.mount, error);
              entry.mount.committedProjection = {
                observed: entry.observed,
                snapshot: {
                  ...entry.observed.snapshot,
                  persistence: { source: "committed", index: "pending" },
                },
              };
              entry.mount.lifecycle.requestResync();
              if (entry.mount === mount) snapshot = entry.mount.committedProjection.snapshot;
            }
          }
          return {
            before: prepared.before,
            snapshot,
            receipt: {
              ...receipt,
              peers: prepared.peers.map((peer) => ({
                modelId: peer.modelId,
                baseChecksum: peer.before.checksum,
                checksum: peer.proposed.checksum,
                revision: peer.proposed.document.revision,
              })),
            },
            replayed: false,
            projection: {
              status: snapshot.persistence?.index ?? ("unknown" as "fresh" | "pending" | "unknown"),
              revision: snapshot.document.revision,
              checksum: snapshot.checksum,
            },
          };
        }),
      );
      if (!result.replayed && prepared.nativeChanges.length) {
        try {
          await mount.framework.resync();
          mount.nativeIndexPending = false;
          mount.nativeIndexError = undefined;
        } catch (error) {
          mount.nativeIndexPending = true;
          mount.nativeIndexError = error instanceof Error ? error.message : String(error);
          result.projection = {
            status: "pending",
            revision: prepared.proposed.document.revision,
            checksum: prepared.proposed.checksum,
          };
          mount.lifecycle.requestResync();
        }
      }
      return result;
    });
  }

  private assertTypeConversionSafety(
    mount: MountedStorage,
    current: ObservedStorage,
    proposed: ObservedStorage,
  ): void {
    const before = current.snapshot.document,
      after = proposed.snapshot.document;
    const changed = convertedTypeReferences(before, after, current.profile);
    if (!changed.size) return;
    const diagnostics = sourceConversionReferenceDiagnostics({
      modelId: mount.id,
      changed,
      complete: current.native.complete && current.native.graph.complete,
      sources: current.native.objects.map((source) => ({
        type: source.type,
        id: source.object.id,
        partial: !!source.partial || source.assurance?.complete === false,
        data: source.partial ? source.object : mount.framework.encode(source.type, source.object),
      })),
    });
    // Validate retained source-file occurrences as well as the visible projection.
    for (const file of proposed.files)
      if (file.kind === "view" && file.key !== allLayoutKey) {
        const view = file.data as ModelDocument["views"][string],
          type = view.viewTypeId ?? "general";
        for (const node of Object.values(view.nodes)) {
          const old = before.entities[node.entityId],
            next = after.entities[node.entityId];
          if (
            old &&
            next &&
            old.type !== next.type &&
            !allowsNodeType(proposed.profile, type, next.type)
          )
            diagnostics.push(
              issue(
                "OBJECT_CONVERSION_VIEW_NODE_TYPE",
                `Model ${mount.id}, saved view ${view.name}, cannot contain the converted node. Create a related copy or revise the view.`,
                "error",
                view.id,
                node.id,
                next.id,
              ),
            );
        }
        for (const edge of Object.values(view.edges)) {
          const old = before.relationships[edge.relationshipId],
            next = after.relationships[edge.relationshipId];
          if (
            old &&
            next &&
            old.type !== next.type &&
            !allowsEdgeType(proposed.profile, type, next.type)
          )
            diagnostics.push(
              issue(
                "OBJECT_CONVERSION_VIEW_EDGE_TYPE",
                `Model ${mount.id}, saved view ${view.name}, cannot contain the converted relationship. Create a related copy or revise the view.`,
                "error",
                view.id,
                edge.id,
                next.id,
              ),
            );
        }
      }
    const reviewed = structuredClone(after);
    repairConvertedReferences(before, reviewed, proposed.profile, diagnostics, []);
    if (
      evolutionDigest(reviewed.entities) !== evolutionDigest(after.entities) ||
      evolutionDigest(reviewed.relationships) !== evolutionDigest(after.relationships)
    )
      diagnostics.push(
        issue(
          "OBJECT_CONVERSION_REFERENCE_REVIEW",
          `Model ${mount.id} has declared typed references that also require conversion. Review the complete model or create related copies.`,
          "error",
          mount.id,
        ),
      );
    if (diagnostics.some((value) => value.severity === "error"))
      throw new DomainError(
        "OBJECT_CONVERSION_REFERENCE_REVIEW",
        "Changing these types would invalidate a saved view or a source-owned reference. Review the diagnostics or create related copies.",
        diagnostics,
        409,
      );
  }

  private prepareTransaction(
    mount: MountedStorage,
    current: ObservedStorage,
    transform: (document: ModelDocument) => ModelDocument,
    options: ModelTransactionOptions = {},
  ) {
    return this.performanceTrace.measure(
      "transaction.prepare",
      () => {
        const changes = this.performanceTrace.measure("transaction.plan", () =>
          planModelChanges(
            {
              storageId: mount.id,
              document: current.snapshot.document,
              profile: current.profile,
              issues: current.issues,
              files: current.files,
              format: current.config.modeler.format,
              nativeNodes: current.nativeNodes,
              nativeEdges: current.nativeEdges,
              retainedNodes: new Set(
                current.native.objects.map((record) => nativeId(record.type, record.object.id)),
              ),
            },
            transform,
            options,
            this.performanceTrace,
          ),
        );
        const observed = this.performanceTrace.measure("transaction.project-changes", () =>
          this.projectChanges(mount, current, changes),
        );
        this.assertTypeConversionSafety(mount, current, observed);
        // Restoring a missing endpoint can reveal retained edges absent from the transformed document.
        const diagnostics = this.performanceTrace.measure("transaction.validate", () =>
          validateDocument(observed.snapshot.document, observed.profile),
        );
        const errors = diagnostics.filter((entry) => entry.severity === "error");
        if (errors.length) throw new DomainError("model_invalid", errors[0].message, errors);
        return { changes, observed, diagnostics };
      },
      (result) => ({ changedFiles: result.changes.length }),
    );
  }

  async previewTransaction(
    id: string,
    expectedRevision: number,
    expectedChecksum: string,
    transform: (document: ModelDocument) => ModelDocument,
    options: ModelTransactionOptions = {},
  ): Promise<PreviewResult> {
    return this.usingMount(id, (mount) =>
      this.withWriteLock(mount, async () => {
        const current = await this.transactionBase(mount, expectedRevision, expectedChecksum);
        try {
          const { changes, observed, diagnostics } = this.prepareTransaction(
            mount,
            current,
            transform,
            options,
          );
          await this.checkDomainSourcePeers(mount, current, changes, observed);
          await this.validateSourceChanges(mount, changes);
          return {
            valid: true,
            diagnostics,
            snapshot: observed.snapshot,
            baseRevision: expectedRevision,
          };
        } catch (error) {
          return invalidPreview(error, expectedRevision);
        }
      }),
    );
  }

  async transact(
    id: string,
    expectedRevision: number,
    expectedChecksum: string,
    transform: (document: ModelDocument) => ModelDocument,
    options: ModelTransactionOptions = {},
  ): Promise<ModelSnapshot> {
    return this.usingMount(id, (mount) =>
      this.withWriteLock(mount, async () => {
        const current = await this.transactionBase(mount, expectedRevision, expectedChecksum);
        const { changes, observed } = this.prepareTransaction(mount, current, transform, options);
        await this.checkDomainSourcePeers(mount, current, changes, observed);
        // Check the complete read-set again, including unchanged dot-local endpoints.
        const verified = await this.performanceTrace.measure("transaction.read-set", () =>
          this.observe(mount, undefined, undefined, current),
        );
        if (verified.snapshot.checksum !== current.snapshot.checksum) {
          this.rejectChangedSource(mount, verified, "Source files changed during preparation.");
        }
        return this.commitPreparedProjection(mount, changes, observed);
      }),
    );
  }

  async prepareChanges(
    id: string,
    change: ChangeSet,
    transform: (document: ModelDocument) => ModelDocument,
    options: PreparedChangeOptions = {},
  ): Promise<PreparedChangePreview> {
    return this.usingMount(id, (mount) =>
      this.withWriteLock(mount, async () => {
        const current = await this.transactionBase(
          mount,
          change.expectedRevision,
          change.expectedChecksum,
        );
        try {
          const { changes, observed, diagnostics } = this.prepareTransaction(
            mount,
            current,
            transform,
            options,
          );
          await this.checkDomainSourcePeers(mount, current, changes, observed);
          await this.validateSourceChanges(mount, changes);
          const prepared = makePreparedChange(
            mount.objectFiles.workspaceId,
            id,
            current.snapshot,
            observed.snapshot,
            change,
            current.profile,
            options,
          );
          await mount.objectFiles.storePreparedChange(prepared);
          return preparedPreview(diagnostics, true, prepared, options.maxBytes);
        } catch (error) {
          if (!(error instanceof DomainError) || error.code.startsWith("PREPARED_")) throw error;
          const result = invalidPreview(error, change.expectedRevision);
          return preparedPreview(result.diagnostics, false, undefined, options.maxBytes);
        }
      }),
    );
  }

  private async preparedForMount(
    mount: MountedStorage,
    changeSetId: string,
  ): Promise<StoredPreparedChange> {
    const record = await mount.objectFiles.readPreparedChange(changeSetId);
    if (!record)
      throw new DomainError(
        "PREPARED_CHANGE_NOT_FOUND",
        "The prepared change does not exist or has expired.",
        [],
        404,
      );
    if (record.changeSet.modelId !== mount.id)
      throw new DomainError(
        "PREPARED_CHANGE_MISMATCH",
        "The prepared change belongs to another model.",
        [],
        409,
      );
    return record;
  }

  async getPreparedChange(
    id: string,
    changeSetId: string,
    options: PreparedChangeReadOptions = {},
  ): Promise<PreparedChangeDetails> {
    assertPreparedId(changeSetId);
    return this.usingMount(id, (mount) =>
      this.withWriteLock(mount, async () =>
        preparedDetails(await this.preparedForMount(mount, changeSetId), options),
      ),
    );
  }

  async getPreparedChangeInput(id: string, changeSetId: string): Promise<PreparedChangeInput> {
    assertPreparedId(changeSetId);
    return this.usingMount(id, (mount) =>
      this.withWriteLock(mount, async () => {
        const prepared = await this.preparedForMount(mount, changeSetId);
        return {
          change: structuredClone(prepared.change),
          ...(prepared.queryContext ? { queryContext: { ...prepared.queryContext } } : {}),
        };
      }),
    );
  }

  async getChangeReceipt(id: string, requestId: string): Promise<PreparedChangeReceipt | null> {
    assertRequestId(requestId);
    return this.usingMount(id, (mount) =>
      this.withWriteLock(mount, async () => {
        const receipt = await mount.objectFiles.readChangeReceipt(requestId);
        if (receipt && receipt.modelId !== id)
          throw new DomainError(
            "SOURCE_RECOVERY_CORRUPT",
            "The durable receipt belongs to another model.",
            [],
            409,
          );
        return receipt ?? null;
      }),
    );
  }

  async applyPreparedChanges(
    id: string,
    request: { changeSetId: string; requestId: string },
    transform: (document: ModelDocument, operations: Operation[]) => ModelDocument,
  ): Promise<PreparedChangeResult & { snapshot?: ModelSnapshot }> {
    assertPreparedId(request.changeSetId);
    assertRequestId(request.requestId);
    return this.usingMount(id, (mount) =>
      this.withWriteLock(mount, async () => {
        const payloadHash = preparedRequestHash(
          mount.objectFiles.workspaceId,
          id,
          request.changeSetId,
        );
        // Completed outcomes outlive preview TTLs and are independent of today's base/profile.
        const existing = await mount.objectFiles.readChangeReceipt(request.requestId);
        if (existing) {
          if (existing.payloadHash !== payloadHash || existing.modelId !== id)
            throw new DomainError(
              "REQUEST_ID_CONFLICT",
              "This request ID already identifies a different prepared change.",
              [],
              409,
            );
          return { receipt: existing, replayed: true, projection: { status: "unknown" } };
        }
        const prepared = await this.preparedForMount(mount, request.changeSetId);
        const reference = prepared.changeSet;
        if (Date.parse(reference.expiresAt) <= Date.now())
          throw new DomainError(
            "PREPARED_CHANGE_EXPIRED",
            "The prepared change expired. Prepare and review a new change.",
            [],
            409,
          );
        const current = await this.transactionBase(
          mount,
          reference.expectedRevision,
          reference.expectedChecksum,
        );
        if (preparedValidationDigest(current.profile) !== reference.validationDigest)
          throw new DomainError(
            "PREPARED_CHANGE_INVALIDATED",
            "The model rules changed. Prepare and review a new change.",
            [],
            409,
          );
        const { changes, observed } = this.prepareTransaction(
          mount,
          current,
          (document) => transform(document, prepared.change.operations),
          { preserveHiddenViewIds: hiddenSourcePreservingViewIds(prepared.change.operations) },
        );
        await this.checkDomainSourcePeers(mount, current, changes, observed);
        if (
          observed.snapshot.document.revision !== reference.proposedRevision ||
          observed.snapshot.checksum !== reference.proposedChecksum
        )
          throw new DomainError(
            "PREPARED_CHANGE_INVALIDATED",
            "The prepared result changed. Prepare and review a new change.",
            [],
            409,
          );
        const verified = await this.performanceTrace.measure("transaction.read-set", () =>
          this.observe(mount, undefined, undefined, current),
        );
        if (verified.snapshot.checksum !== current.snapshot.checksum) {
          this.rejectChangedSource(mount, verified, "Source files changed during preparation.");
        }
        const viewIds = [
          ...new Set(
            prepared.change.operations.flatMap((operation) =>
              "viewId" in operation &&
              (operation.viewId === "@all" ||
                Object.hasOwn(observed.snapshot.document.views, operation.viewId))
                ? [operation.viewId]
                : [],
            ),
          ),
        ];
        const receipt: PreparedChangeReceipt = {
          requestId: request.requestId,
          payloadHash,
          changeSetId: reference.id,
          workspaceId: reference.workspaceId,
          modelId: id,
          operationsDigest: reference.operationsDigest,
          validationDigest: reference.validationDigest,
          baseRevision: reference.expectedRevision,
          baseChecksum: reference.expectedChecksum,
          revision: observed.snapshot.document.revision,
          checksum: observed.snapshot.checksum,
          recordedAt: new Date().toISOString(),
          source: "committed",
          viewIds: viewIds.slice(0, 32),
          omittedViewIds: Math.max(0, viewIds.length - 32),
        };
        let snapshot: ModelSnapshot;
        try {
          snapshot = await this.commitPreparedProjection(mount, changes, observed, receipt);
        } catch (error) {
          if (error instanceof DomainError) throw error;
          throw new DomainError(
            "COMMIT_OUTCOME_UNKNOWN",
            "The source outcome requires receipt lookup or explicit journal recovery. Do not submit a new request ID.",
            [],
            503,
          );
        }
        try {
          return {
            receipt,
            replayed: false,
            snapshot,
            projection: {
              status: snapshot.persistence?.index ?? "unknown",
              revision: snapshot.document.revision,
              checksum: snapshot.checksum,
              ...(snapshot.persistence?.index === "pending" ? { code: "INDEX_PENDING" } : {}),
            },
          };
        } catch (error) {
          this.pendingIndex(mount, error);
          return {
            receipt,
            replayed: false,
            projection: { status: "pending", code: "PROJECTION_UNAVAILABLE" },
          };
        }
      }),
    );
  }

  async watchChanges(
    callback: (id: string, snapshot?: ModelSnapshot) => void,
  ): Promise<() => void> {
    await this.ready;
    this.listeners.add(callback);
    return () => this.listeners.delete(callback);
  }

  async storageStatus(storageId: string): Promise<StorageStatus> {
    return this.usingMount(storageId, (mount) => this.mountedStatus(mount));
  }

  private async mountedStatus(mount: MountedStorage): Promise<StorageStatus> {
    let checksum: string | undefined;
    try {
      checksum = (await this.get(mount.id)).checksum;
    } catch (error) {
      mount.issues = [
        issue(
          error instanceof DomainError ? error.code : "SOURCE_READ_FAILED",
          error instanceof Error ? error.message : "Cannot read source files.",
          "error",
        ),
      ];
    }
    return this.statusAtObservation(mount, checksum);
  }

  private statusAtObservation(mount: MountedStorage, checksum?: string): StorageStatus {
    let index: Record<string, unknown> = {};
    try {
      index = { ...mount.index.status(), projectionEpoch: mount.index.publicationVersion()?.epoch };
    } catch (error) {
      this.pendingIndex(mount, error);
    }
    let native: Record<string, unknown> = {};
    try {
      native = { ...mount.index.nativeStatus() };
    } catch (error) {
      this.pendingNativeIndex(mount, error);
    }
    let upstream: Record<string, unknown>;
    try {
      upstream = mount.framework.status();
    } catch (error) {
      this.pendingIndex(mount, error);
      upstream = { localIndex: { pending: true, error: mount.indexError } };
    }
    const fresh =
      checksum !== undefined &&
      checksum === index.sourceFingerprint &&
      !mount.indexPending &&
      !mount.nativeIndexPending &&
      !mount.lifecycle.dirty &&
      !mount.lifecycle.syncing;
    return {
      id: mount.id,
      path: mount.path,
      sourceOfTruth: "filesystem",
      configPath: join(mount.path, STORAGE_CONFIG_FILE),
      viewsPath: join(mount.path, "views"),
      index: {
        ...index,
        fresh,
        syncing: mount.lifecycle.syncing,
        watching: mount.lifecycle.watching,
        pending: !fresh,
        consistency: "eventual",
        native: {
          ...native,
          pending: !!mount.nativeIndexPending,
          ...(mount.nativeIndexError ? { error: mount.nativeIndexError } : {}),
        },
        ...(mount.indexError ? { error: mount.indexError } : {}),
      },
      upstream,
      git: { ...mount.git.status() },
      issues: structuredClone(mount.issues),
      restartRequired: mount.restartRequired,
    };
  }
  /** Source scopes are mounted independently of graph publication health. */
  async sourceStorageIds(): Promise<string[]> {
    return this.admitted(async () => {
      await this.ready;
      return [...this.mounts.keys()];
    });
  }

  async sourceTypes(storageId: string, ordinaryNative = false) {
    return this.usingMount(storageId, async (mount) => [
      ...mount.framework.catalog.definitions
        .filter(({ group }) => group !== "safe")
        .map(({ name, directory, description, group }) => ({
          name,
          directory,
          description,
          group,
        })),
      viewSourceType,
      ...domainSourceDefinitions(this.sourceProfile(mount, ordinaryNative)).map(
        ({ name, directory, description, group }) => ({ name, directory, description, group }),
      ),
    ]);
  }

  private sourceProfile(mount: MountedStorage, ordinaryNative = false): Profile {
    try {
      const committed = ordinaryNative
        ? this.committedSourceRead(mount)
        : this.committedAtRead(mount);
      if (committed) return committed.observed.profile;
      const published = ordinaryNative ? mount.index.readModel() : this.readProjection(mount);
      if (published) return published.profile;
    } catch {
      // Native records remain accessible independently of a blocked graph projection.
    }
    return composeModelProfile(mount.bootConfig.modeler, this.availableProfiles(mount));
  }

  private domainSources(mount: MountedStorage): SourceObject[] {
    const committed = this.committedAtRead(mount);
    return committed
      ? domainSourceObjects(committed.observed.files, committed.observed.profile)
      : this.readProjection(mount).sourceObjects.filter((source) =>
          isAuthoredSourceType(source.type),
        );
  }

  private requireDomainSource(
    sources: readonly SourceObject[],
    type: string,
    id: string,
  ): SourceObject {
    const matches = sources.filter((source) => source.type === type && source.id === id);
    if (matches.length > 1)
      throw new DomainError(
        "DUPLICATE_SOURCE_ID",
        "Multiple source files claim this object identity.",
        [],
        409,
      );
    if (!matches.length)
      throw new DomainError("NOT_FOUND", "The domain source is unavailable.", [], 404);
    return structuredClone(matches[0]);
  }

  async sourceSchema(storageId: string, type: string): Promise<Record<string, unknown>> {
    return this.usingMount(storageId, (mount) => this.mountedSchema(mount, type));
  }

  private async mountedSchema(
    mount: MountedStorage,
    type: string,
  ): Promise<Record<string, unknown>> {
    if (type === VIEW_SOURCE_TYPE) return viewSourceSchema(mount.id);
    if (isDomainSourceType(type)) {
      const committed = this.committedAtRead(mount);
      const projected = committed
        ? { profile: committed.observed.profile, snapshot: committed.snapshot }
        : this.readProjection(mount);
      return domainSourceSchema(type, projected.profile, projected.snapshot.document, mount.id);
    }
    const definition = mount.framework.definition(type);
    if (!definition)
      throw new DomainError("UNKNOWN_SOURCE_TYPE", "Unknown dot-local object type.", [], 400);
    const schema: Record<string, unknown> = structuredClone(definition.schema);
    const sources = mount.index.nativeObjects();
    const nativeStatus = mount.index.nativeStatus();
    const targets: Record<string, unknown> = {};
    for (const relation of definition.relations) {
      // Typed progress dependencies are reference envelopes
      // ({targetType,targetId,type,lagDays}), not id strings: advertise every
      // endpoint type's ids and leave the upstream object-item schema intact
      // instead of constraining items to a string enum.
      const isTypedDependencies =
        definition.group === "progress" && relation.path === "dependencies";
      const targetTypes = isTypedDependencies
        ? ["work_item", "planning_milestone", "planning_sync_point"]
        : [relation.targetType];
      const ids = [
        ...new Set(
          sources
            .filter((source) => targetTypes.includes(source.type) && !source.partial)
            .map((source) => source.id),
        ),
      ].sort();
      targets[relation.path] = {
        type: relation.targetType,
        ...(isTypedDependencies ? { targetTypes } : {}),
        cardinality: relation.cardinality,
        ids: ids.slice(0, 200),
        truncated: ids.length > 200,
      };
      if (ids.length > 200 || isTypedDependencies) continue;
      constrainSchemaPath(
        schema,
        ["relations", ...relation.path.split(".")],
        relation.cardinality === "many"
          ? { items: ids.length ? { type: "string", enum: ids } : false }
          : { enum: [...ids, null] },
      );
    }
    if (definition.group === "progress" && type === "work_item") {
      const ids = [
        ...new Set(
          sources
            .filter((source) => source.type === "task_queue" && !source.partial)
            .map((source) => source.id),
        ),
      ].sort();
      targets["task.queueId"] = {
        type: "task_queue",
        cardinality: "one",
        ids: ids.slice(0, 200),
        truncated: ids.length > 200,
      };
      // This optional task extension is outside relations.* in the upstream
      // schema. The workflow still validates project/queue membership on save.
      if (ids.length <= 200) constrainSchemaPath(schema, ["task", "queueId"], { enum: ids });
    }
    schema["x-studio"] = {
      storageId: mount.id,
      type,
      targets,
      sourceOfTruth: "filesystem",
      generatedAt: nativeStatus?.observedAt,
      ...sourceFieldGuidance(definition.group === "project" ? "" : type, schema),
      ...(definition.group === "safe"
        ? {
            creationDisabled:
              "Use the existing SAFe subsystem to create this concept. This dot-local schema is retained for existing source records.",
          }
        : {}),
      note: "Relation choices come from the reconciled source projection. Workflow guards and source checksums are validated again on write.",
    };
    return schema;
  }

  private source(mount: MountedStorage, record: ReadObject): SourceObject {
    const object = record.partial
      ? (record.object as Record<string, unknown>)
      : mount.framework.encode(record.type, record.object);
    return {
      type: record.type,
      id: record.object.id,
      entityId: nativeId(record.type, record.object.id),
      object,
      body: record.body,
      path: logicalPath(mount.sourceBase, resolve(mount.framework.config.root, record.path)),
      checksum: record.checksum,
      partial: record.partial === true,
      ...(record.partial ? { issues: record.issues } : {}),
    };
  }

  private unavailableNativeRead(): never {
    throw new DomainError(
      "NATIVE_PROJECTION_INCOMPLETE",
      "Reconcile the mounted native source inventory before retrying the read.",
      [],
      503,
    );
  }

  private async observeNativeRead(
    mount: MountedStorage,
    types: readonly string[] | undefined,
    signal?: AbortSignal,
  ): Promise<readonly ReadObject[]> {
    if (types?.length === 0) return [];
    const observed = await this.readNativeObservation(
      () => mount.framework.sourceRecords(types, signal),
      signal,
    );
    if (!observed.complete) this.unavailableNativeRead();
    return observed.objects;
  }

  private async readNativeObservation<Result>(
    read: () => Promise<Result>,
    signal?: AbortSignal,
  ): Promise<Result> {
    try {
      // This is the mount's read-only source store, independent of cache authority or pending writes.
      const result = await read();
      signal?.throwIfAborted();
      return result;
    } catch (error) {
      signal?.throwIfAborted();
      if (error instanceof Error && error.name === "AbortError") throw error;
      return this.unavailableNativeRead();
    }
  }

  private nativeReadsForType(mount: MountedStorage, type: string, options: SourceReadOptions) {
    const { nativeReadBatch, signal } = options;
    if (!nativeReadBatch) return this.observeNativeRead(mount, [type], signal);
    let mounts = this.nativeReadBatches.get(nativeReadBatch);
    if (!mounts) {
      mounts = new Map();
      this.nativeReadBatches.set(nativeReadBatch, mounts);
    }
    let observations = mounts.get(mount);
    if (!observations) {
      observations = new Map();
      mounts.set(mount, observations);
    }
    let pending = observations.get(type);
    if (!pending) {
      const ids = new Set(
        nativeReadBatch.items
          .filter((item) => item.type === type)
          .map((item) => item.id.toLowerCase()),
      );
      pending = this.observeNativeRead(mount, [type], signal).then((records) =>
        records.filter(({ object }) => ids.has(object.id)),
      );
      observations.set(type, pending);
    }
    return pending;
  }

  private async readCurrentNative(
    mount: MountedStorage,
    address: { type: string; id: string },
    options: SourceReadOptions,
  ) {
    const records = await this.nativeReadsForType(mount, address.type, options);
    const id = address.id.toLowerCase();
    const matches = records.filter(({ object }) => object.id === id);
    const visible = matches.find(({ object }) => !isObjectHidden(object));
    if (!visible) throw new DomainError("NOT_FOUND", "The source object is not visible.", [], 404);
    if (matches.length > 1) this.conflictingNativeRead();
    return this.source(mount, visible);
  }

  private conflictingNativeRead(): never {
    throw new DomainError("DUPLICATE_ID", "Multiple native sources claim an identity.", [], 409);
  }

  private committedSourceRead(mount: MountedStorage): CommittedProjection | undefined {
    const committed = mount.committedProjection;
    if (
      committed &&
      sameProjectionVersion(mount.index.publicationVersion(), committed.expectedVersion)
    )
      return committed;
  }

  private mixedReadAuthoredSources(mount: MountedStorage): SourceObject[] {
    // Read the authored portion without scheduling reconciliation from this read path.
    try {
      const committed = this.committedSourceRead(mount);
      if (committed)
        return domainSourceObjects(committed.observed.files, committed.observed.profile);
      const published = mount.index.readModel();
      if (published && !published.pendingSourceWrite)
        return published.sourceObjects.filter(({ type }) => isAuthoredSourceType(type));
    } catch {
      // Treat unavailable authored graph data as an incomplete mixed page.
    }
    return this.unavailableNativeRead();
  }

  private async currentSourcePage(
    mount: MountedStorage,
    options: SourceListOptions & { limit: number; offset: number },
  ): Promise<SourceList> {
    const selected = options.type === undefined ? options.sourceTypes : [options.type];
    const nativeTypes = selected?.filter((type) => !isAuthoredSourceType(type));
    const typedNative = options.type !== undefined && !isAuthoredSourceType(options.type);
    const records = await this.observeNativeRead(mount, nativeTypes, options.signal);
    const seen = new Set<string>();
    for (const { type, object } of records) {
      const identity = JSON.stringify([type, object.id]);
      if (seen.has(identity)) this.conflictingNativeRead();
      seen.add(identity);
    }
    const native = records.filter(({ object }) => !isObjectHidden(object));
    const includeAuthored = selected === undefined || selected.some(isAuthoredSourceType);
    const domain = !includeAuthored
      ? []
      : nativeTypes?.length === 0
        ? this.domainSources(mount)
        : this.mixedReadAuthoredSources(mount);
    const allowed = selected && new Set(selected);
    const needle = options.text?.toLocaleLowerCase();
    const matches = [...native.map((record) => this.source(mount, record)), ...domain]
      .filter(
        (source) =>
          (!allowed || allowed.has(source.type)) &&
          (!needle ||
            JSON.stringify(typedNative ? source.object : source)
              .toLocaleLowerCase()
              .includes(needle)),
      )
      // Typed native pages retain SQLite's binary ID order; mixed pages retain locale order.
      .sort(
        typedNative
          ? (left, right) => Buffer.compare(Buffer.from(left.id), Buffer.from(right.id))
          : (left, right) =>
              left.type.localeCompare(right.type) ||
              left.id.localeCompare(right.id) ||
              left.path.localeCompare(right.path),
      );
    const { offset, limit } = options;
    return {
      objects: structuredClone(matches.slice(offset, offset + limit)),
      total: matches.length,
      offset,
      limit,
    };
  }

  async getSource(
    storageId: string,
    type: string,
    id: string,
    options?: SourceReadOptions,
  ): Promise<SourceObject> {
    return this.usingMount(storageId, async (mount) => {
      if (isAuthoredSourceType(type)) {
        if (isDomainSourceType(type)) domainSourceDefinition(type, this.sourceProfile(mount));
        return this.requireDomainSource(this.domainSources(mount), type, id);
      }
      if (!mount.framework.definition(type))
        throw new DomainError("UNKNOWN_SOURCE_TYPE", "Unknown source type.", [], 400);
      return options?.nativeRead === "complete-visible"
        ? this.readCurrentNative(mount, { type, id }, options)
        : mount.index.readNative(type, id);
    });
  }

  async listSources(
    storageId: string,
    options: NonNullable<Parameters<StorageBackend["listSources"]>[1]> = {},
  ): Promise<SourceList> {
    return this.usingMount(storageId, (mount) => this.mountedSources(mount, options));
  }

  private async mountedSources(
    mount: MountedStorage,
    options: NonNullable<Parameters<StorageBackend["listSources"]>[1]>,
  ): Promise<SourceList> {
    const limit = options.limit ?? 50;
    const offset = options.offset ?? 0;
    if (
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > 200 ||
      !Number.isInteger(offset) ||
      offset < 0 ||
      offset > 100_000
    )
      throw new DomainError(
        "INVALID_PAGE",
        "Use a limit from 1 to 200 and a nonnegative offset.",
        [],
        400,
      );
    if (
      options.type &&
      !isAuthoredSourceType(options.type) &&
      !mount.framework.definition(options.type)
    )
      throw new DomainError("UNKNOWN_SOURCE_TYPE", "Unknown source type.", [], 400);
    if (options.type && isDomainSourceType(options.type))
      domainSourceDefinition(options.type, this.sourceProfile(mount));
    if (options.nativeRead === "complete-visible")
      return this.currentSourcePage(mount, { ...options, limit, offset });
    if (options.type && !isAuthoredSourceType(options.type))
      return mount.index.listNative({ ...options, limit, offset });
    let domain: SourceObject[];
    try {
      domain = this.domainSources(mount);
    } catch (error) {
      if (options.type) throw error;
      // Preserve native source repair when a corrupt graph cannot be published.
      return mount.index.listNative({ ...options, limit, offset });
    }
    const needle = options.text?.toLocaleLowerCase();
    const native = options.type ? [] : mount.index.nativeObjects();
    const matches = [...native, ...domain]
      .filter(
        (source) =>
          (!options.type || source.type === options.type) &&
          (!needle || JSON.stringify(source).toLocaleLowerCase().includes(needle)),
      )
      .sort(
        (left, right) =>
          left.type.localeCompare(right.type) ||
          left.id.localeCompare(right.id) ||
          left.path.localeCompare(right.path),
      );
    return {
      objects: structuredClone(matches.slice(offset, offset + limit)),
      total: matches.length,
      limit,
      offset,
      observationToken: mount.index.nativeObservationToken(),
    };
  }

  async createSource(storageId: string, input: SourceInput): Promise<SourceMutationResult> {
    return this.usingMount(storageId, (mount) =>
      this.withWriteLock(mount, async () => {
        if (input.type === VIEW_SOURCE_TYPE)
          return this.writeViewSource(mount, input.object, input.body ?? "");
        if (isDomainSourceType(input.type))
          return this.writeDomainSource(mount, input.type, input.object, input.body ?? "");
        if (mount.framework.definition(input.type)?.group === "safe")
          throw new DomainError(
            "SOURCE_TYPE_RETIRED",
            "Use the existing SAFe subsystem to create this concept. Existing dot-local SAFe sources remain available under their original workflow rules.",
            [],
            409,
          );
        const current = await this.observe(mount);
        const object = mount.framework.prepare(input.type, input.object);
        const candidate = await this.preflightSource(mount, current, {
          type: input.type,
          object,
          body: input.body ?? "",
        });
        const optimistic = this.projectNativeChange(
          mount,
          current,
          input.type,
          candidate.object.id,
          candidate,
        );
        const stored = await this.commitNativeProjection(mount, optimistic, () =>
          mount.framework.create(input.type, object, input.body ?? "").catch(frameworkError),
        );
        return this.sourceReceipt(mount, stored);
      }),
    ).catch(frameworkError);
  }

  /** Create one canonical queued task; planning membership is a separate guarded graph edit. */
  async createPlanningTask(
    storageId: string,
    request: TaskCreateRequest,
  ): Promise<PlanningTaskMutationResult> {
    return this.usingMount(storageId, (mount) =>
      this.withWriteLock(mount, async () => {
        let preflightFailure: { error: unknown } | undefined;
        const mutation = await mount.framework
          .createTask(request, async ({ object, body }) => {
            // This hook runs under the existing native mutation protocol only when
            // no durable receipt exists. It cannot block retrying a committed task
            // merely because the diagram later became invalid or reached capacity.
            try {
              const current = await this.observe(mount);
              await this.preflightSource(mount, current, {
                type: "work_item",
                object: mount.framework.decode("work_item", object),
                body,
              });
            } catch (error) {
              // The generic native writer wraps foreign callback failures. Preserve
              // this host's original diagnostic/status after the aborted preflight.
              preflightFailure = { error };
              throw error;
            }
          })
          .catch((error) => {
            if (preflightFailure) throw preflightFailure.error;
            frameworkError(error);
          });
        if ("deleted" in mutation.result)
          throw new DomainError(
            "INVALID_TASK_RECEIPT",
            "Task creation returned a deletion receipt.",
            [],
            500,
          );
        // The task/workflow writer owns validation, source bytes, request identity
        // and durability. Publish only its canonical committed result, retaining
        // the original receipt even when the current projection cannot be served.
        return {
          ...(await this.sourceReceipt(mount, mutation.result)),
          mutationReceipt: mutation.receipt,
        };
      }),
    ).catch(frameworkError);
  }

  /** Create one native planning record; diagram placement is a separate guarded graph edit. */
  async createPlanningNode(
    storageId: string,
    request: PlanningNodeCreateRequest,
  ): Promise<PlanningNodeMutationResult> {
    return this.usingMount(storageId, (mount) =>
      this.withWriteLock(mount, async () => {
        let preflightFailure: { error: unknown } | undefined;
        const mutation = await mount.framework
          .createPlanningNode(request, async ({ object, body }) => {
            // Mirrors createPlanningTask: this hook runs under the native
            // mutation protocol only when no durable receipt exists, so a
            // committed retry is never blocked by later projection state.
            try {
              const current = await this.observe(mount);
              await this.preflightSource(mount, current, {
                type: request.type,
                object: mount.framework.decode(request.type, object),
                body,
              });
            } catch (error) {
              preflightFailure = { error };
              throw error;
            }
          })
          .catch((error) => {
            if (preflightFailure) throw preflightFailure.error;
            frameworkError(error);
          });
        if ("deleted" in mutation.result)
          throw new DomainError(
            "INVALID_PLANNING_NODE_RECEIPT",
            "Planning node creation returned a deletion receipt.",
            [],
            500,
          );
        return {
          ...(await this.sourceReceipt(mount, mutation.result)),
          mutationReceipt: mutation.receipt,
        };
      }),
    ).catch(frameworkError);
  }

  /** Replace-set native dependencies/readiness write; synthesized planning links re-derive on projection. */
  async updatePlanningRelations(
    storageId: string,
    request: PlanningRelationsUpdateRequest,
  ): Promise<PlanningRelationsMutationResult> {
    return this.usingMount(storageId, (mount) =>
      this.withWriteLock(mount, async () => {
        let preflightFailure: { error: unknown } | undefined;
        const mutation = await mount.framework
          .updatePlanningRelations(request, async ({ object, body }) => {
            // Mirrors createPlanningNode: this hook runs under the native
            // mutation protocol only when no durable receipt exists, so a
            // committed retry is never blocked by later projection state.
            try {
              const current = await this.observe(mount);
              await this.preflightSource(mount, current, {
                type: request.sourceType,
                object: mount.framework.decode(request.sourceType, object),
                body,
              });
            } catch (error) {
              preflightFailure = { error };
              throw error;
            }
          })
          .catch((error) => {
            if (preflightFailure) throw preflightFailure.error;
            frameworkError(error);
          });
        if ("deleted" in mutation.result)
          throw new DomainError(
            "INVALID_PLANNING_RELATIONS_RECEIPT",
            "Planning relations update returned a deletion receipt.",
            [],
            500,
          );
        return {
          ...(await this.sourceReceipt(mount, mutation.result)),
          mutationReceipt: mutation.receipt,
        };
      }),
    ).catch(frameworkError);
  }

  async updateSource(
    storageId: string,
    type: string,
    id: string,
    input: SourceUpdate,
  ): Promise<SourceMutationResult> {
    return this.usingMount(storageId, (mount) =>
      this.withWriteLock(mount, () =>
        this.updateMountedSource(mount, type, id, input.object, input.expectedChecksum, input.body),
      ),
    ).catch(frameworkError);
  }

  /** Explicit field patches preserve every omitted namespace and the latest Markdown body. */
  async patchSource(
    storageId: string,
    type: string,
    id: string,
    input: SourcePatch,
  ): Promise<SourceMutationResult> {
    if (type === VIEW_SOURCE_TYPE)
      throw new DomainError(
        "PRESENTATION_TOOL_REQUIRED",
        "Use the view source API for presentation edits.",
        [],
        400,
      );
    return this.usingMount(storageId, (mount) =>
      this.withWriteLock(mount, () =>
        this.updateMountedSource(mount, type, id, input.patch, input.expectedChecksum, input.body),
      ),
    ).catch(frameworkError);
  }

  /** Native recipes use this path so a reviewed model cannot be silently rebased onto other edits. */
  async patchSourceGuarded(
    storageId: string,
    type: string,
    id: string,
    input: SourcePatch & {
      expectedRevision: number;
      expectedModelChecksum: string;
      unsetPaths?: string[][];
    },
  ): Promise<SourceMutationResult & { before: ModelSnapshot }> {
    if (isAuthoredSourceType(type))
      throw new DomainError(
        "NATIVE_SOURCE_REQUIRED",
        "Use guarded diagram operations for authored model objects and views.",
        [],
        400,
      );
    const unsetPaths = input.unsetPaths ?? [];
    if (
      !Array.isArray(unsetPaths) ||
      unsetPaths.length > 32 ||
      unsetPaths.some(
        (path) =>
          !Array.isArray(path) ||
          !path.length ||
          path.length > 8 ||
          path.some(
            (key) =>
              typeof key !== "string" ||
              !/^[A-Za-z][A-Za-z0-9_]{0,95}$/.test(key) ||
              key === "prototype" ||
              Object.hasOwn(Object.prototype, key),
          ) ||
          path[0] === "id",
      )
    )
      throw new DomainError(
        "INVALID_NATIVE_PATCH",
        "Unset paths must name safe optional source fields; identity cannot be removed.",
        [],
        400,
      );
    return this.usingMount(storageId, (mount) =>
      this.withWriteLock(mount, async () => {
        const current = await this.transactionBase(
          mount,
          input.expectedRevision,
          input.expectedModelChecksum,
        );
        const result = await this.updateMountedSource(
          mount,
          type,
          id,
          input.patch,
          input.expectedChecksum,
          input.body,
          current,
          unsetPaths,
        );
        return { ...result, before: current.snapshot };
      }),
    ).catch(frameworkError);
  }

  /** Historical artifacts belong to the admitted workspace, outside parsed semantic source directories. */
  async evolutionArtifactDirectory(): Promise<string> {
    await this.ready;
    const first = this.primary ?? this.mounts.values().next().value;
    if (!first)
      throw new DomainError(
        "STORAGE_REQUIRED",
        "Open a storage before capturing model history.",
        [],
        409,
      );
    return join(first.path, ".model-evolution");
  }

  private async updateMountedSource(
    mount: MountedStorage,
    type: string,
    id: string,
    patch: Record<string, unknown>,
    expectedChecksum: string,
    body?: string,
    reviewed?: ObservedStorage,
    unsetPaths: string[][] = [],
  ): Promise<SourceMutationResult> {
    if (Object.hasOwn(patch, "id") && patch.id !== id)
      throw new DomainError("SOURCE_ID_IMMUTABLE", "A source edit must preserve its ID.", [], 400);
    if (type === VIEW_SOURCE_TYPE) {
      return this.writeViewSource(mount, patch, body ?? "", { id, checksum: expectedChecksum });
    }
    if (isDomainSourceType(type)) {
      return this.writeDomainSource(mount, type, patch, body ?? "", {
        id,
        checksum: expectedChecksum,
      });
    }
    const current = await this.observe(mount);
    if (reviewed && current.snapshot.checksum !== reviewed.snapshot.checksum)
      this.rejectChangedSource(
        mount,
        current,
        "Source files changed since the native change was reviewed. Check the proposal again.",
      );
    const previous = await mount.framework.get(type, id);
    if (previous.partial)
      throw new DomainError(
        "PARTIAL_SOURCE",
        "Repair the incomplete source before editing.",
        [],
        409,
      );
    if (previous.checksum !== expectedChecksum)
      throw new DomainError(
        "CHECKSUM_CONFLICT",
        "The source changed since it was read. Reload before saving.",
        [],
        409,
      );
    const merged = mergeSourcePatch(mount.framework.encode(type, previous.object), patch);
    for (const path of unsetPaths) {
      let owner: Record<string, unknown> | undefined = merged;
      for (const key of path.slice(0, -1)) {
        const value: unknown = owner && Object.hasOwn(owner, key) ? owner[key] : undefined;
        owner =
          value && typeof value === "object" && !Array.isArray(value)
            ? (value as Record<string, unknown>)
            : undefined;
      }
      if (owner) delete owner[path[path.length - 1]];
    }
    const object = mount.framework.prepare(type, merged, previous.object);
    const nextBody = body ?? previous.body;
    const candidate = await this.preflightSource(mount, current, { type, object, body: nextBody });
    const optimistic = this.projectNativeChange(
      mount,
      current,
      type,
      candidate.object.id,
      candidate,
    );
    if (reviewed) {
      const verified = await this.observe(mount, undefined, undefined, current);
      if (verified.snapshot.checksum !== current.snapshot.checksum)
        this.rejectChangedSource(
          mount,
          verified,
          "Source files changed during native change preparation.",
        );
    }
    const stored = await this.commitNativeProjection(mount, optimistic, () =>
      mount.framework
        .replace({ type, id, object, body: nextBody, expectedChecksum })
        .catch(frameworkError),
    );
    return this.sourceReceipt(mount, stored);
  }

  async deleteSource(
    storageId: string,
    type: string,
    id: string,
    expectedChecksum: string,
  ): Promise<SourceDeletionResult> {
    return this.usingMount(storageId, (mount) =>
      this.withWriteLock(mount, async () => {
        const current = await this.observe(mount);
        if (isAuthoredSourceType(type)) {
          const definition = isDomainSourceType(type)
            ? domainSourceDefinition(type, current.profile)
            : undefined;
          const source = this.requireDomainSource(
            domainSourceObjects(current.files, current.profile),
            type,
            id,
          );
          if (source.checksum !== expectedChecksum)
            this.rejectChangedSource(
              mount,
              current,
              "Source files changed since they were read. Reload before deleting.",
            );
          const operations: Operation[] =
            type === VIEW_SOURCE_TYPE
              ? await this.viewSourceDeletionOperations(mount, current, id)
              : [
                  definition?.kind === "entity"
                    ? { kind: "deleteEntity", entityId: id, cascade: false }
                    : { kind: "deleteRelationship", relationshipId: id },
                ];
          const { changes, observed } = this.prepareTransaction(mount, current, (document) =>
            applyOperations(document, current.profile, operations),
          );
          await this.checkDomainSourcePeers(mount, current, changes, observed);
          const verified = await this.observe(mount, undefined, undefined, current);
          if (verified.snapshot.checksum !== current.snapshot.checksum)
            this.rejectChangedSource(mount, verified, "Source files changed during preparation.");
          const snapshot = await this.commitPreparedProjection(mount, changes, observed);
          this.resyncPeers(mount.framework, mount);
          return { deleted: true as const, snapshot };
        }
        await this.checkSourcePeers(mount, current, (peerMount, peer) => {
          this.assertNoDiagramReferences(peer, type, id.toLowerCase());
          this.projectNativeChange(peerMount, peer, type, id.toLowerCase());
        });
        let candidate: ReadObject | undefined;
        const existing = current.native.objects.find(
          (record) => record.type === type && record.object.id === id.toLowerCase(),
        );
        if (existing && !existing.partial && mount.framework.supportsLifecycle(type)) {
          // The workflow writer chooses its own canonical lifecycle timestamp. This
          // serialized intent stays explicitly pending until its receipt is observed.
          const now = new Date();
          const { raw, ...prepared } = mount.framework.candidate(
            type,
            { ...existing.object, deletedAt: now, updatedAt: now },
            existing.body,
            existing.path,
          );
          candidate = { ...prepared, checksum: hashSource(raw) };
        }
        const optimistic = this.projectNativeChange(
          mount,
          current,
          type,
          id.toLowerCase(),
          candidate,
        );
        await this.commitNativeProjection(mount, optimistic, () =>
          mount.framework.delete(type, id, expectedChecksum).catch(frameworkError),
        );
        try {
          return { deleted: true as const, snapshot: await this.publishNativeCommit(mount) };
        } catch (error) {
          return { deleted: true as const, ...this.blockedProjection(mount, error) };
        }
      }),
    );
  }

  private async writeDomainSource(
    mount: MountedStorage,
    type: string,
    input: unknown,
    body: string,
    replace?: { id: string; checksum: string },
  ): Promise<SourceMutationResult> {
    if (body !== "")
      throw new DomainError(
        "DOMAIN_BODY_UNSUPPORTED",
        "Store domain content in its schema fields; this source does not have a separate Markdown body.",
        [],
        400,
      );
    const current = await this.observe(mount);
    let previous: SourceObject | undefined;
    if (replace) {
      const source = this.requireDomainSource(
        domainSourceObjects(current.files, current.profile),
        type,
        replace.id,
      );
      if (source.checksum !== replace.checksum)
        this.rejectChangedSource(
          mount,
          current,
          "Source files changed since they were read. Reload before saving.",
        );
      previous = source;
    }
    const parsed = parseDomainSourceObject(type, input, current.profile, previous?.object);
    const references =
      parsed.kind === "relationship"
        ? await this.materializeViewEndpoints(mount, current, parsed.object)
        : [];
    const operations = [
      ...references,
      ...domainSourceOperations(parsed, current.snapshot.document, !!replace),
    ];
    const { changes, observed } = this.prepareTransaction(mount, current, (document) =>
      applyOperations(document, current.profile, operations),
    );
    await this.checkDomainSourcePeers(mount, current, changes, observed);
    const verified = await this.observe(mount, undefined, undefined, current);
    if (verified.snapshot.checksum !== current.snapshot.checksum)
      this.rejectChangedSource(mount, verified, "Source files changed during preparation.");
    const source = this.requireDomainSource(
      domainSourceObjects(observed.files, observed.profile),
      type,
      parsed.object.id,
    );
    const snapshot = await this.commitPreparedProjection(mount, changes, observed);
    this.resyncPeers(mount.framework, mount);
    return { source, snapshot };
  }

  /** An addressable view becomes an edge endpoint without adding a visual occurrence. */
  private async materializeViewEndpoints(
    mount: MountedStorage,
    current: ObservedStorage,
    relationship: Relationship,
  ): Promise<Operation[]> {
    const document = current.snapshot.document;
    const candidates = new Set(
      [relationship.sourceId, relationship.targetId].filter(isCanonicalViewReferenceId),
    );
    for (const id of candidates) {
      const existing = document.entities[id];
      if (!existing) continue;
      const address = viewReferenceAddress(existing, document.id);
      if (
        !current.profile.nodeTypes.some(
          (type) => type.id === existing.type && type.special === "view",
        ) ||
        !address ||
        viewReferenceId(address.modelId, address.viewId) !== id
      )
        throw new DomainError(
          "view_reference_identity_conflict",
          "The canonical view endpoint is already used by another object or target. Resolve the source conflict first.",
          [],
          409,
        );
    }
    const missing = new Set([...candidates].filter((id) => !Object.hasOwn(document.entities, id)));
    if (!missing.size) return [];
    const type = current.profile.nodeTypes.find((type) => type.special === "view");
    if (!type) return [];
    const references = new Map<string, Entity>();
    await this.checkSourcePeers(mount, current, (peerMount, peer) => {
      for (const view of Object.values(peer.snapshot.document.views)) {
        const id = viewReferenceId(peerMount.id, view.id);
        if (!missing.has(id)) continue;
        if (references.has(id))
          throw new DomainError(
            "AMBIGUOUS_VIEW_REFERENCE",
            "Multiple views share the requested endpoint identity.",
            [],
            409,
          );
        references.set(id, {
          id,
          type: type.id,
          label: view.name,
          properties: { modelId: peerMount.id, viewId: view.id },
        });
      }
    });
    return [...references.values()].map((entity) => ({ kind: "createEntity", entity }));
  }

  /** The deterministic endpoint is adapter state; only an unused exact canonical pointer may be removed with its target. */
  private async viewSourceDeletionOperations(
    mount: MountedStorage,
    current: ObservedStorage,
    viewId: string,
  ): Promise<Operation[]> {
    const operations: Operation[] = [{ kind: "deleteView", viewId }];
    const entityId = viewReferenceId(mount.id, viewId);
    const file = current.files.find(
      (file) =>
        file.kind === "entity" && file.key === entityId && isDomainObjectSourcePath(file.path),
    );
    const pointer = file?.data as Entity | undefined;
    if (
      pointer?.type !== "universal:view" ||
      pointer.properties.modelId !== mount.id ||
      pointer.properties.viewId !== viewId
    )
      return operations;
    await this.checkSourcePeers(mount, current, (peerMount, peer) => {
      for (const file of peer.files) {
        if (!file.data || typeof file.data !== "object") continue;
        if (
          file.kind === "relationship" &&
          (Reflect.get(file.data, "sourceId") === entityId ||
            Reflect.get(file.data, "targetId") === entityId)
        )
          throw new DomainError(
            "VIEW_REFERENCED",
            "Remove relationships to this view before deleting its source.",
            [],
            409,
          );
        if (
          file.kind !== "view" ||
          file.key === allLayoutKey ||
          (peerMount === mount && file.key === viewId)
        )
          continue;
        const nodes = Reflect.get(file.data, "nodes") as
          | Record<string, { entityId?: string }>
          | undefined;
        if (Object.values(nodes ?? {}).some((node) => node.entityId === entityId))
          throw new DomainError(
            "VIEW_REFERENCED",
            `Remove this view's reference occurrences from model ${peerMount.id} before deleting its source.`,
            [],
            409,
          );
      }
    });
    // The ordinary deleteView operation performs the same unused-endpoint cleanup for every editor path.
    return operations;
  }

  private async writeViewSource(
    mount: MountedStorage,
    input: unknown,
    body: string,
    replace?: { id: string; checksum: string },
  ): Promise<SourceMutationResult> {
    if (body !== "")
      throw new DomainError(
        "VIEW_BODY_UNSUPPORTED",
        "A view stores its structured definition and layout, without a separate Markdown body.",
        [],
        400,
      );
    const current = await this.observe(mount);
    const view = parseViewSourceObject(input);
    if (replace) {
      const source = this.requireDomainSource(
        domainSourceObjects(current.files, current.profile),
        VIEW_SOURCE_TYPE,
        replace.id,
      );
      if (source.checksum !== replace.checksum)
        this.rejectChangedSource(
          mount,
          current,
          "The view changed since it was read. Reload before saving.",
        );
    } else if (Object.hasOwn(current.snapshot.document.views, view.id)) {
      throw new DomainError("ALREADY_EXISTS", "A view already uses this identity.", [], 409);
    }
    const { changes, observed } = this.prepareTransaction(mount, current, (document) => {
      document.views[view.id] = structuredClone(view);
      // Projection deliberately hides retained orphan placements on read. Authored writes must validate before that filtering.
      const errors = validateDocument(document, current.profile).filter(
        (error) => error.severity === "error",
      );
      if (errors.length)
        throw new DomainError("INVALID_VIEW_SOURCE", errors[0].message, errors, 400);
      document.revision++;
      return parseDocument(document);
    });
    await this.checkDomainSourcePeers(mount, current, changes, observed);
    const verified = await this.observe(mount, undefined, undefined, current);
    if (verified.snapshot.checksum !== current.snapshot.checksum)
      this.rejectChangedSource(mount, verified, "Source files changed during preparation.");
    const source = this.requireDomainSource(
      domainSourceObjects(observed.files, observed.profile),
      VIEW_SOURCE_TYPE,
      view.id,
    );
    const snapshot = await this.commitPreparedProjection(mount, changes, observed);
    this.resyncPeers(mount.framework, mount);
    return { source, snapshot };
  }

  private async preflightSource(
    mount: MountedStorage,
    current: ObservedStorage,
    input: {
      type: string;
      object: ReturnType<DiagramSource["decode"]>;
      body: string;
    },
  ): Promise<ReadObject> {
    const { type, object, body } = input;
    const existing = current.native.objects.find(
      (record) => record.type === type && record.object.id === object.id.toLowerCase(),
    );
    const { raw, ...candidate } = mount.framework.candidate(type, object, body, existing?.path);
    const prospective = { ...candidate, checksum: hashSource(raw) };
    const entityId = nativeId(type, candidate.object.id);
    const owner = sourceOwnerSystem(mount.framework.definition(type)!.group);
    const nodeType =
      current.profile.nodeTypes.find((node) => node.systemId === owner && node.localTypeId === type)
        ?.id ?? `${owner}:${type}`;
    const beforeCards =
      existing &&
      flexCardsSchema.safeParse(
        Object.hasOwn(existing.object, "flex") ? Reflect.get(existing.object, "flex") : [],
      );
    const afterCards = flexCardsSchema.parse(
      Object.hasOwn(candidate.object, "flex") ? Reflect.get(candidate.object, "flex") : [],
    );
    const cardErrors = changedNativeFlexCardDiagnostics(
      existing
        ? { id: entityId, type: nodeType, flex: beforeCards?.success ? beforeCards.data : [] }
        : undefined,
      { id: entityId, type: nodeType, flex: afterCards },
      current.snapshot.document.flexCardTypes,
    );
    if (cardErrors.length)
      throw new DomainError("invalid_flex_cards", cardErrors[0].message, cardErrors);
    await this.checkSourcePeers(mount, current, (peerMount, peer) => {
      if (isObjectHidden(candidate.object))
        this.assertNoDiagramReferences(peer, type, candidate.object.id);
      this.projectNativeChange(peerMount, peer, type, candidate.object.id, prospective);
    });
    return prospective;
  }

  /** Native workflow guards own the source outcome; a speculative DB update is independent. */
  private async commitNativeProjection<T>(
    mount: MountedStorage,
    optimistic: ObservedStorage,
    write: () => Promise<T>,
  ): Promise<T> {
    mount.indexPending = true;
    mount.nativeIndexPending = true;
    const sourceWrite = Promise.resolve().then(() =>
      this.performanceTrace.measure("source.native-commit", write),
    );
    const databaseWrite = Promise.resolve().then(() => {
      // Persist the repair marker before any optimistic native row can be served.
      // No SQLite transaction spans the native writer or any source I/O.
      this.syncProjection(mount, optimistic, true);
      mount.optimisticFingerprint = optimistic.snapshot.checksum;
      this.syncNativeProjection(mount, optimistic.native);
    });
    const [sourceResult, databaseResult] = await Promise.allSettled([sourceWrite, databaseWrite]);
    if (sourceResult.status === "rejected") {
      this.pendingIndex(mount, sourceResult.reason);
      mount.lifecycle.requestResync();
      const reason = sourceResult.reason;
      if (
        (reason instanceof DomainError || reason instanceof FrameworkError) &&
        /CONFLICT|CHECKSUM/.test(reason.code)
      ) {
        // A reload/retry of a checksum rejection must see the same fresh source
        // state that rejected it, even before its filesystem notification arrives.
        try {
          this.projectAndPublish(mount, await this.observe(mount));
          if (mount.indexPending || mount.nativeIndexPending)
            throw new Error("Projection repair is pending");
        } catch (error) {
          this.pendingIndex(mount, error);
          throw new DomainError(
            "PROJECTION_PENDING",
            "Source files changed and their read projection could not be refreshed. Reconciliation is pending.",
            [],
            503,
          );
        }
      }
      throw reason;
    }
    if (databaseResult.status === "rejected") this.pendingIndex(mount, databaseResult.reason);
    // The caller observes the canonical committed receipt before confirmation.
    // This also corrects any IDs, timestamps or fields normalized by workflow guards.
    return sourceResult.value;
  }

  private async publishNativeCommit(mount: MountedStorage): Promise<ModelSnapshot> {
    this.resyncPeers(mount.framework, mount);
    // Independent native writers need no diagram lease. Publish a fresh scan after the commit,
    // not a splice into preflight or a claim that the scan is atomic with the native write.
    return this.projectAndPublish(mount, await this.observe(mount), true);
  }

  private async sourceReceipt(
    mount: MountedStorage,
    stored: ReadObject,
  ): Promise<SourceMutationResult> {
    const receipt = { type: stored.type, id: stored.object.id, checksum: stored.checksum };
    try {
      const snapshot = await this.publishNativeCommit(mount);
      return { source: this.source(mount, stored), snapshot };
    } catch (error) {
      return { ...this.blockedProjection(mount, error), receipt };
    }
  }

  private blockedProjection(mount: MountedStorage, error: unknown): BlockedProjection {
    const code = error instanceof DomainError ? error.code : "PROJECTION_UNAVAILABLE";
    const message =
      "Native change saved. Do not retry the edit. Inspect the native source and reload the diagram after the projection is repaired.";
    mount.issues = [issue(code, message, "error", mount.id)];
    this.pendingIndex(mount, error);
    mount.lifecycle.requestResync();
    return { committed: true, projection: { status: "blocked", code, message } };
  }

  /** A shared record may have diagram relationships or reserved IDs in a different model. */
  private async checkSourcePeers(
    mount: MountedStorage,
    current: ObservedStorage,
    check: (mount: MountedStorage, peer: ObservedStorage) => void,
  ): Promise<void> {
    check(mount, current);
    if (mount.framework !== this.primary?.framework) return;
    const issues = await this.discoverCreatedStorages(true);
    if (
      issues.some(
        ({ code }) => code !== "SOURCE_SCOPE_MISMATCH" && code !== "EXPLICIT_STORAGE_REQUIRED",
      )
    )
      throw new DomainError(
        "SOURCE_SCOPE_INCOMPLETE",
        "Cannot verify every model in this project scope before changing native records.",
        issues,
        409,
      );
    for (const peer of this.mounts.values())
      if (peer !== mount && peer.framework === mount.framework)
        await peer.files.withObservation(async () =>
          check(peer, await this.observe(peer, current.native)),
        );
  }

  private assertNoDiagramReferences(current: ObservedStorage, type: string, id: string): void {
    const entityId = nativeId(type, id);
    // An unavailable opposite endpoint hides an edge in the projection, not in its owning file.
    const relations = current.files.filter(
      ({ kind, data }) =>
        kind === "relationship" &&
        data &&
        typeof data === "object" &&
        (Reflect.get(data, "sourceId") === entityId || Reflect.get(data, "targetId") === entityId),
    );
    if (relations.length)
      throw new DomainError(
        "SOURCE_RELATIONSHIPS_EXIST",
        "Remove the diagram relationships connected to this record before archiving or deleting it. Source field relationships remain subject to dot-local workflow validation.",
        [
          issue(
            "SOURCE_RELATIONSHIPS_EXIST",
            "Connected diagram relationships prevent hiding the source record.",
            "error",
            ...relations.map((edge) => edge.key),
          ),
        ],
        409,
      );
  }

  async previewSource(
    storageId: string,
    type: string,
    input: unknown,
    repair = false,
  ): Promise<Record<string, unknown>> {
    return this.usingMount(storageId, async (mount) => {
      if (!isAuthoredSourceType(type))
        return this.previewNativeSource(mount.framework, type, input, repair);
      try {
        const committed = this.committedAtRead(mount);
        const projected = committed
          ? { profile: committed.observed.profile, snapshot: committed.snapshot }
          : this.readProjection(mount);
        const { profile } = projected;
        const value = typeof input === "string" && repair ? JSON.parse(input) : input;
        if (type === VIEW_SOURCE_TYPE) {
          const view = parseViewSourceObject(value);
          const document = parseDocument(projected.snapshot.document);
          document.views[view.id] = view;
          const errors = validateDocument(document, profile).filter(
            (error) => error.severity === "error",
          );
          if (errors.length)
            throw new DomainError("INVALID_VIEW_SOURCE", errors[0].message, errors, 400);
          return { success: true, value: view, errors: [], repairs: [] };
        }
        const existingId =
          value && typeof value === "object" ? Reflect.get(value, "id") : undefined;
        const previous =
          typeof existingId === "string"
            ? this.domainSources(mount).find(
                (source) => source.type === type && source.id === existingId,
              )
            : undefined;
        const parsed = parseDomainSourceObject(type, value, profile, previous?.object);
        const document = projected.snapshot.document;
        const collection = parsed.kind === "entity" ? document.entities : document.relationships;
        const missingViewEndpoint =
          parsed.kind === "relationship" &&
          [parsed.object.sourceId, parsed.object.targetId].some(
            (id) => !Object.hasOwn(document.entities, id) && /^view-[a-f0-9]{40}$/.test(id),
          );
        const references =
          missingViewEndpoint && parsed.kind === "relationship"
            ? await this.materializeViewEndpoints(
                mount,
                committed?.observed ?? (await this.observe(mount)),
                parsed.object,
              )
            : [];
        applyOperations(document, profile, [
          ...references,
          ...domainSourceOperations(parsed, document, Object.hasOwn(collection, parsed.object.id)),
        ]);
        return {
          success: true,
          value: prepareDomainObject(parsed.kind, parsed.object, profile),
          errors: [],
          repairs: [],
        };
      } catch (error) {
        if (error instanceof DomainError || error instanceof SyntaxError)
          return {
            success: false,
            errors: [
              {
                code: error instanceof DomainError ? error.code : "INVALID_JSON",
                message: error.message,
              },
            ],
            repairs: [],
          };
        throw error;
      }
    });
  }

  private async previewNativeSource(
    framework: DiagramSource,
    type: string,
    input: unknown,
    repair: boolean,
  ): Promise<Record<string, unknown>> {
    if (repair && (typeof input === "string" || (input !== null && typeof input === "object")))
      return { ...(await framework.repair(type, input)) };
    try {
      return {
        success: true,
        value: framework.encode(type, await framework.preview(type, input)),
        errors: [],
        repairs: [],
      };
    } catch (error) {
      if (error instanceof FrameworkError)
        return {
          success: false,
          errors: [{ code: error.code, message: error.message }],
          repairs: [],
        };
      throw error;
    }
  }

  private async verifyStorageSearchHit(
    mount: MountedStorage,
    hit: SearchSourceIdentity,
    authored: () => ReadonlyMap<string, SourceObject | undefined>,
    read: SearchSourceReader,
    signal?: AbortSignal,
  ): Promise<boolean> {
    signal?.throwIfAborted();
    if (hit.partial) return false;
    try {
      if (!isAuthoredSourceType(hit.type)) return !!(await verifiedSearchSource(read, hit));

      const source = authored().get(`${hit.type}/${hit.id}`);
      if (!source || source.partial || source.path !== hit.path || source.checksum !== hit.checksum)
        return false;
      const owner = hit.type === VIEW_SOURCE_TYPE ? mount.files : mount.objectFiles;
      const pending = async () =>
        (await mount.files.hasPendingTransaction()) ||
        (mount.files !== mount.objectFiles && (await mount.objectFiles.hasPendingTransaction()));
      // Projected authored content is eligible only while the confined source bytes still match.
      if (await pending()) return false;
      signal?.throwIfAborted();
      const contents = await owner.read(source.path);
      const verified =
        contents !== undefined && hashSource(contents) === hit.checksum && !(await pending());
      signal?.throwIfAborted();
      return verified;
    } catch (error) {
      signal?.throwIfAborted();
      if (error instanceof DomainError) return false;
      throw error;
    }
  }

  async searchStorage(
    storageId: string,
    request: StorageSearchRequest,
    signal?: AbortSignal,
  ): Promise<Record<string, unknown>> {
    return this.usingMount(storageId, async (mount) => {
      signal?.throwIfAborted();
      const { rerank, ...baseRequest } = request;
      const scorer = rerank === true ? this.options.searchReranker : undefined;
      const maxTopN = Math.min(100, mount.framework.config.search.maxTopN);
      let topN = request.topN ?? 30;
      if (rerank === true) {
        if (!scorer)
          throw new FrameworkError(
            "RERANK_UNAVAILABLE",
            "Search reranking is not configured. Omit rerank to use base ranking.",
          );
        if (typeof request.query !== "string" || !request.query.trim())
          throw new FrameworkError("VALIDATION", "Search query must be nonempty.");
        topN = request.topN ?? Math.min(30, maxTopN);
        if (!Number.isSafeInteger(topN) || topN < 1 || topN > maxTopN)
          throw new FrameworkError("VALIDATION", `topN must be an integer from 1 to ${maxTopN}.`);
      }
      const limit = scorer ? rerankCandidateLimit(topN, maxTopN) : topN;
      const domainTypes = request.types?.filter(isAuthoredSourceType);
      for (const type of domainTypes ?? [])
        if (isDomainSourceType(type)) domainSourceDefinition(type, this.sourceProfile(mount));
      const nativeTypes = request.types?.filter((type) => !isAuthoredSourceType(type));
      const result =
        nativeTypes?.length === 0
          ? { mode: request.mode ?? "fulltext", hits: [] }
          : await mount.framework.search(
              { ...baseRequest, ...(scorer ? { topN: limit } : {}), types: nativeTypes },
              signal,
            );
      let sources: SourceObject[] = [];
      if (!request.types || domainTypes?.length) {
        try {
          sources = scorer ? this.mixedReadAuthoredSources(mount) : this.domainSources(mount);
        } catch (error) {
          if (domainTypes?.length) throw error;
        }
      }
      const words = request.query.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);
      const domainHits = sources
        .filter(
          (source) =>
            (!domainTypes?.length || domainTypes.includes(source.type)) &&
            words.every((word) => JSON.stringify(source.object).toLocaleLowerCase().includes(word)),
        )
        .map((source) => {
          const title =
            typeof source.object.label === "string"
              ? source.object.label
              : typeof source.object.name === "string"
                ? source.object.name
                : source.id;
          return {
            type: source.type,
            id: source.id,
            name: title,
            title,
            path: source.path,
            checksum: source.checksum,
            score: title.toLocaleLowerCase().includes(request.query.toLocaleLowerCase()) ? 1 : 0.5,
            fulltextRank: null,
            fulltextExcerpt: JSON.stringify(source.object.properties ?? source.object).slice(
              0,
              1200,
            ),
            semanticDistance: null,
          };
        });
      const hits = [...result.hits, ...domainHits]
        .sort((left, right) => right.score - left.score || left.id.localeCompare(right.id))
        .slice(0, limit);
      const rank = async (scorer: SearchReranker) => {
        const authored = indexAuthoredSearchSources(sources);
        const eligible: typeof hits = [];
        const nativeFacade = {
          get: mount.framework.get,
          observeSearchSources: (type: string, active?: AbortSignal) =>
            this.readNativeObservation(
              () => mount.framework.observeSearchSources(type, active),
              active,
            ),
        };
        {
          const read = createSearchSourceReader(nativeFacade, signal);
          for (const hit of hits)
            if (await this.verifyStorageSearchHit(mount, hit, () => authored, read, signal))
              eligible.push(hit);
        }
        let currentAuthored: typeof authored | undefined;
        const confirm = createSearchSourceReader(nativeFacade, signal);
        return rerankCandidates({
          query: request.query,
          hits: eligible,
          topN,
          scorer,
          text: (hit) => {
            const source = authored.get(`${hit.type}/${hit.id}`);
            const excerpt =
              !source || source.object.properties != null ? hit.fulltextExcerpt : null;
            const chunk = "matchedChunk" in hit ? hit.matchedChunk?.text : undefined;
            return [hit.title.slice(0, 512), chunk, excerpt].filter(Boolean).join("\n");
          },
          signal,
          confirm: async (hit) => {
            const current = () =>
              (currentAuthored ??= indexAuthoredSearchSources(
                this.mixedReadAuthoredSources(mount),
              ));
            return (await this.verifyStorageSearchHit(mount, hit, current, confirm, signal))
              ? hit
              : undefined;
          },
        });
      };
      const ranked = scorer ? await rank(scorer) : { hits };
      const { index } = await this.mountedStatus(mount);
      signal?.throwIfAborted();
      return {
        ...result,
        ...ranked,
        domainSearch: { mode: "fulltext" },
        storageId,
        index,
      };
    }).catch(frameworkError);
  }
  async indexTables(storageId: string): Promise<unknown[]> {
    return this.usingMount(storageId, async (mount) => {
      await this.drainDeferredIndex(mount);
      if (mount.indexPending && mount.committedProjection) await mount.lifecycle.resync();
      return mount.index.describe();
    });
  }
  async queryIndex(storageId: string, query: IndexQuery): Promise<Record<string, unknown>> {
    return this.usingMount(storageId, async (mount) => {
      await this.drainDeferredIndex(mount);
      if (mount.indexPending && mount.committedProjection) await mount.lifecycle.resync();
      const snapshot = this.readProjection(mount).snapshot;
      const result = mount.index.query(query as StructuredIndexQuery);
      return { ...result, freshness: this.statusAtObservation(mount, snapshot.checksum).index };
    });
  }
  async rebuildIndex(storageId: string): Promise<StorageStatus> {
    return this.usingMount(storageId, async (mount) => {
      try {
        this.clearDeferredIndex(mount);
        await this.withWriteLock(mount, async () => {
          await this.readManifest(mount);
          await mount.framework.resync().catch(frameworkError);
        });
        // Use the same verification barrier as watcher/background repair so a
        // successful manual rebuild also settles the invalidation it repairs.
        await mount.lifecycle.resync();
        return this.statusAtObservation(mount, this.readProjection(mount).snapshot.checksum);
      } catch (error) {
        this.pendingIndex(mount, error);
        throw error;
      }
    });
  }

  private async closeMounts(): Promise<void> {
    const frameworks = new Set<DiagramSource>();
    for (const mount of this.mounts.values()) {
      if (mount.repair) clearTimeout(mount.repair);
      if (mount.indexTimer) {
        clearTimeout(mount.indexTimer);
        mount.indexTimer = undefined;
      }
      mount.indexAbort?.abort();
      await mount.indexWork?.catch(() => undefined);
      await mount.lifecycle.shutdown();
      // Complete the newest committed projection on graceful shutdown when
      // possible. A failed disposable index is rebuilt from durable sources on
      // restart; it never causes a second source write.
      await this.drainDeferredIndex(mount).catch(() => undefined);
      await mount.inventory.close();
      await mount.git.close();
      mount.index.close();
      frameworks.add(mount.framework);
    }
    for (const framework of frameworks) await framework.close();
    this.mounts.clear();
    this.parsedSources.clear();
  }
  close(): Promise<void> {
    if (this.closing) return this.closing;
    this.closed = true;
    this.closing = (async () => {
      try {
        await this.ready.catch(() => undefined);
        await Promise.allSettled([...this.active, this.discovery]);
        await this.closeMounts();
        this.listeners.clear();
      } finally {
        this.background.emitDestroy();
      }
    })();
    return this.closing;
  }
}

/** Add contextual enumerations without mutating the pinned source schema or dropping any native constraints. */
function constrainSchemaPath(
  root: Record<string, unknown>,
  segments: string[],
  constraint: Record<string, unknown>,
): void {
  const visit = (value: unknown, remaining: string[], seen: Set<unknown>) => {
    if (!value || typeof value !== "object" || Array.isArray(value) || seen.has(value)) return;
    seen.add(value);
    const schema = value as Record<string, unknown>;
    if (typeof schema.$ref === "string" && schema.$ref.startsWith("#/")) {
      const target = schema.$ref
        .slice(2)
        .split("/")
        .reduce<unknown>(
          (current, key) =>
            current && typeof current === "object"
              ? (current as Record<string, unknown>)[key.replace(/~1/g, "/").replace(/~0/g, "~")]
              : undefined,
          root,
        );
      visit(target, remaining, seen);
    }
    if (!remaining.length) {
      Object.assign(schema, constraint);
      return;
    }
    if (schema.properties && typeof schema.properties === "object")
      visit(
        (schema.properties as Record<string, unknown>)[remaining[0]],
        remaining.slice(1),
        new Set(seen),
      );
    for (const key of ["anyOf", "oneOf", "allOf"])
      if (Array.isArray(schema[key]))
        for (const child of schema[key] as unknown[]) visit(child, remaining, new Set(seen));
  };
  visit(root, segments, new Set());
}
