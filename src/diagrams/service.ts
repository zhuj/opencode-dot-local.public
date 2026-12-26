import { AsyncResource } from "node:async_hooks";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { withLogTimestamp } from "../logging.js";
import { composeModelProfile, isLegacySafeSystem, UNIVERSAL_SYSTEM_ID } from "./composition.js";
import {
  type ChangeSet,
  type Diagnostic,
  DomainError,
  invalidPreview,
  type ModelDocument,
  type ModelRepository,
  type ModelSnapshot,
  type Operation,
  type PlatformService,
  type PreparedChangeDetails,
  type PreparedChangePreview,
  type PreparedChangeReadOptions,
  type PreparedChangeReceipt,
  type PreparedChangeResult,
  type PreviewResult,
  type Profile,
  type RelationshipOption,
  type RelationshipPorts,
  type SafeCopyRequest,
  type SafeCopyResult,
  type ViewSource,
  type ViewSourceObservation,
} from "./contracts.js";
import {
  type ApplyOperationContext,
  applyOperations,
  checkRelationshipCandidates,
  createDocument,
  parseChangeSet,
  parseDocument,
  relationshipOptions,
  validateDocument,
} from "./domain.js";
import {
  DOT_LOCAL_SYSTEM_ID,
  dotLocalProfile,
  isDotLocalSourceSystem,
  isDotLocalSourceType,
  isRetiredDotLocalType,
  legacyDotLocalProfile,
  PROJECT_SOURCE_SYSTEM,
  structreeProfile,
} from "./dot-local/catalog.js";
import { type SourcePerformanceReporter, SourcePerformanceTrace } from "./dot-local/performance.js";
import {
  hiddenSourcePreservingViewIds,
  reconcileDynamicViews,
  sourceOnlyViewIds,
  viewSourceRefreshIds,
} from "./dynamic-views.js";
import { GeometryBuffer } from "./geometry-buffer.js";
import { isDeferredGeometryOperation } from "./geometry-operations.js";
import {
  compileViewSources,
  createGraphQuerySnapshot,
  type GraphQueryRequest,
  type GraphQueryResult,
  type GraphQuerySelection,
  graphQueryRequestSchema,
} from "./graph-query.js";
import {
  isLegacyStructreeType,
  LEGACY_STRUCTREE_SYSTEM_ID,
  legacyStructreeProfile,
} from "./packs/structree.js";
import { preparedPreview, preparedValidationDigest } from "./prepared-changes.js";
import {
  compareVersions,
  identifierSchema,
  ProfileRegistry,
  parseInput,
  versionSchema,
} from "./profiles.js";
import { describeGraphQuery } from "./query-discovery.js";
import { createQueryRunner } from "./query-runner.js";
import { projectRequestedRelationObjects } from "./relation-objects.js";
import { convertSafeModel, safeCopyRequestSchema } from "./safe-conversion.js";
import { createSnapshotDelta, type SnapshotReceipt } from "./snapshot-delta.js";
import {
  compareSnapshotVersions,
  type SnapshotVersion,
  snapshotPublicationKey,
  snapshotVersion,
} from "./snapshot-order.js";
import { assertSafeId, checksumDocument, FileModelRepository } from "./storage.js";
import type {
  ViewReconciliationApplyRequest,
  ViewReconciliationRequest,
} from "./view-evolution/contracts.js";
import { ViewEvolutionRuntime } from "./view-evolution/runtime.js";
import { evolutionDigest, generationAllowsRefresh } from "./view-evolution/state.js";
import { evaluateViewSourceSelections, type ViewQueryRunner } from "./view-source-evaluation.js";

const createSchema = z
  .object({
    id: identifierSchema,
    name: z.string().trim().min(1).max(200),
    profileId: identifierSchema.default(UNIVERSAL_SYSTEM_ID),
    profileVersion: versionSchema.optional(),
    sourceScope: z.enum(["project", "isolated"]).optional(),
  })
  .strict();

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
interface OperationEvaluation extends ApplyOperationContext {
  base?: ModelSnapshot;
  profileDigest?: string;
  queryContext?: { now: number };
  reviewProfileDigest?: string;
}
const needsViewContext = (operations: readonly Operation[]) =>
  operations.some((operation) =>
    [
      "restoreViewState",
      "restoreViewSources",
      "setViewGeneration",
      "setViewMembership",
      "materializeView",
    ].includes(operation.kind),
  );
interface SharedSourceRefresh {
  controller: AbortController;
  waiters: Set<symbol>;
  promise: Promise<ModelSnapshot>;
  finished: boolean;
}
function waitForSourceWork<T>(
  promise: Promise<T>,
  signal: AbortSignal,
  abort?: () => void,
): Promise<T> {
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const cancelled = () => {
      abort?.();
      reject(signal.reason);
    };
    signal.addEventListener("abort", cancelled, { once: true });
    promise.then(resolve, reject).finally(() => signal.removeEventListener("abort", cancelled));
  });
}
export type ModelQueryResult = GraphQueryResult & {
  modelId: string;
  revision: number;
  checksum: string;
};

export class ModelService implements PlatformService {
  private readonly listeners = new Set<(id: string, snapshot: ModelSnapshot) => void>();
  private readonly metadataListeners = new Set<
    (id: string, version: SnapshotVersion, persistence?: ModelSnapshot["persistence"]) => void
  >();
  private readonly receiptBases = new Map<string, ModelSnapshot[]>();
  private readonly observed = new Map<string, { key: string; version: SnapshotVersion }>();
  private readonly notifications = new Map<string, number>();
  private readonly projectedNotifications = new Map<string, number>();
  private stopWatching?: () => void;
  private readonly geometry: GeometryBuffer;
  private readonly performanceTrace: SourcePerformanceTrace;
  private readonly preparedChangeTtlMs?: number;
  private readonly queryRunner: ViewQueryRunner;
  private readonly refreshes = new Map<string, SharedSourceRefresh>();
  private readonly lifetime = new AbortController();
  private readonly sourceBackground = new AsyncResource("DiagramSourceQueries");
  private readonly viewEvolution: ViewEvolutionRuntime;
  private disposed = false;
  constructor(
    readonly repository: ModelRepository,
    readonly registry = new ProfileRegistry(),
    options: ModelServiceOptions = {},
  ) {
    this.performanceTrace = new SourcePerformanceTrace(options.onPerformance);
    this.geometry = new GeometryBuffer(options.geometryFlushDelayMs ?? 0);
    this.preparedChangeTtlMs = options.preparedChangeTtlMs;
    this.queryRunner = options.queryRunner ?? createQueryRunner();
    this.viewEvolution = new ViewEvolutionRuntime({
      repository,
      runner: this.queryRunner,
      observe: (id) => this.observeViewSources(id),
      profile: (document) => this.getModelProfile(document),
      apply: (id, change, reviewProfileDigest) => this.apply(id, change, { reviewProfileDigest }),
      preview: (id, change) => this.preview(id, change),
      prepare: (id, change, reviewProfileDigest) =>
        this.prepareChanges(id, change, { reviewProfileDigest }),
      applyPrepared: (id, request) => this.applyPreparedChanges(id, request),
    });
  }
  profiles(): Profile[] {
    return this.repository.resolveProfiles?.() ?? this.registry.list();
  }
  getProfile(id: string, version?: string): Profile {
    return (
      this.profiles()
        .filter(
          (profile) => profile.id === id && (version === undefined || profile.version === version),
        )
        .sort((left, right) => compareVersions(right.version, left.version))[0] ??
      this.registry.get(id, version)
    );
  }
  getModelProfile(document: ModelDocument): Profile {
    return (
      this.repository.resolveModelProfile?.(document) ??
      composeModelProfile(document, this.registry.list())
    );
  }
  listModels() {
    return this.repository.list();
  }
  storageIssues(): Diagnostic[] {
    return this.repository.getIssues?.() ?? [];
  }
  noteEditorActivity(id: string, clientId: string, active: boolean): void {
    assertSafeId(id);
    this.repository.noteEditorActivity?.(id, clientId, active);
    this.viewEvolution.noteEditorActivity(id, clientId, active);
  }
  /** Read-only proposals cannot enqueue automatic view evolution. */
  async getModelForPreview(id: string): Promise<ModelSnapshot> {
    assertSafeId(id);
    return this.repository.get(id);
  }
  async getModel(id: string): Promise<ModelSnapshot> {
    const snapshot = await this.getModelForPreview(id);
    this.rememberReceiptBase(snapshot);
    this.viewEvolution.observe(snapshot);
    return snapshot;
  }
  planViewReconciliation(
    id: string,
    input: ViewReconciliationRequest,
    options: { signal?: AbortSignal } = {},
  ) {
    assertSafeId(id);
    return this.viewEvolution.plan(id, input, options);
  }
  applyViewReconciliation(id: string, input: ViewReconciliationApplyRequest) {
    assertSafeId(id);
    return this.viewEvolution.apply(id, input);
  }
  viewEvolutionStatus(id: string, viewIds?: readonly string[]) {
    assertSafeId(id);
    return this.viewEvolution.status(id, viewIds);
  }
  listViewUpdateReceipts(id: string, limit = 20) {
    assertSafeId(id);
    return this.viewEvolution.history(id, limit);
  }
  getViewUpdateReceipt(id: string, requestId: string) {
    assertSafeId(id);
    return this.viewEvolution.getReceipt(id, requestId);
  }
  revertViewReconciliation(id: string, input: { receiptId: string; requestId: string }) {
    assertSafeId(id);
    return this.viewEvolution.revert(id, input);
  }

  private rememberReceiptBase(snapshot: ModelSnapshot): void {
    const id = snapshot.document.id;
    const previous = this.receiptBases.get(id) ?? [];
    this.receiptBases.delete(id);
    // Private bounded copies: callers and ordinary listeners own their snapshots.
    // Pending/fresh publications of the same source bytes can share the private
    // document, while retaining the exact publication bases clients received.
    const sameDocument = previous.find((base) => base.checksum === snapshot.checksum);
    const copy = sameDocument
      ? {
          ...snapshot,
          document: sameDocument.document,
          persistence: snapshot.persistence && { ...snapshot.persistence },
        }
      : structuredClone(snapshot);
    const key = snapshotPublicationKey(snapshot);
    this.receiptBases.set(
      id,
      [copy, ...previous.filter((base) => snapshotPublicationKey(base) !== key)].slice(0, 3),
    );
    while (this.receiptBases.size > 8)
      this.receiptBases.delete(this.receiptBases.keys().next().value!);
  }

  /** Negotiated HTTP optimization; cache misses keep the ordinary full receipt. */
  async applyDelta(
    id: string,
    input: ChangeSet,
    publicationKey?: string,
  ): Promise<SnapshotReceipt> {
    const base = this.receiptBases
      .get(id)
      ?.find(
        (cached) =>
          cached.document.revision === input.expectedRevision &&
          cached.checksum === input.expectedChecksum &&
          (!publicationKey || snapshotPublicationKey(cached) === publicationKey),
      );
    const next = await this.apply(id, input);
    return createSnapshotDelta(base, next);
  }

  async queryModel(
    id: string,
    input: GraphQueryRequest,
    viewId?: string,
    options: { signal?: AbortSignal } = {},
  ): Promise<ModelQueryResult> {
    const request = parseInput(
      graphQueryRequestSchema,
      input,
      "QUERY_INVALID",
      "The query request is invalid",
    );
    const snapshot = await this.getModel(id);
    const profile = this.getModelProfile(snapshot.document);
    const signal = options.signal
      ? AbortSignal.any([options.signal, this.lifetime.signal])
      : this.lifetime.signal;
    signal.throwIfAborted();
    const graph = createGraphQuerySnapshot(snapshot.document, profile, viewId, request.context);
    const result = await this.queryRunner.run(graph, request, { signal });
    return {
      modelId: id,
      revision: snapshot.document.revision,
      checksum: snapshot.checksum,
      ...result,
    };
  }

  async querySchema(id: string, options: { cardOffset?: number; cardLimit?: number } = {}) {
    const snapshot = await this.getModel(id);
    const profile = this.getModelProfile(snapshot.document);
    return {
      modelId: id,
      revision: snapshot.document.revision,
      checksum: snapshot.checksum,
      ...describeGraphQuery(snapshot.document, profile, options),
    };
  }

  async queryQuick(
    id: string,
    quick: { text?: string; type?: string; kind?: "node" | "edge" },
    viewId?: string,
    options: { signal?: AbortSignal } = {},
  ): Promise<{
    snapshot: ModelSnapshot;
    profile: Profile;
    result: GraphQueryResult & { selection: GraphQuerySelection };
  }> {
    const snapshot = await this.getModel(id);
    const profile = this.getModelProfile(snapshot.document);
    const signal = options.signal
      ? AbortSignal.any([options.signal, this.lifetime.signal])
      : this.lifetime.signal;
    const graph = createGraphQuerySnapshot(snapshot.document, profile, viewId);
    const result = await this.queryRunner.run(
      graph,
      {
        expression: compileViewSources(profile, [], { quick, empty: "all" }),
        resultKind: "selection",
      },
      { signal },
    );
    if (!result.selection)
      throw new DomainError(
        "QUERY_SELECTION_INVALID",
        "Search requires a validated graph selection.",
      );
    return { snapshot, profile, result: { ...result, selection: result.selection } };
  }

  async setViewSources(
    id: string,
    viewId: string,
    request: Pick<ChangeSet, "expectedRevision" | "expectedChecksum"> & { sources: ViewSource[] },
    options: { signal?: AbortSignal } = {},
  ): Promise<ModelSnapshot> {
    return this.apply(
      id,
      {
        expectedRevision: request.expectedRevision,
        expectedChecksum: request.expectedChecksum,
        operations: [{ kind: "setViewSources", viewId, sources: request.sources }],
      },
      options,
    );
  }

  /** Refresh only the requested view; concurrent callers for that view share guarded derived work. */
  async refreshViewSources(
    id: string,
    viewId: string,
    options: { signal?: AbortSignal } = {},
  ): Promise<ModelSnapshot> {
    assertSafeId(id);
    if (typeof viewId !== "string" || !viewId.length)
      throw new DomainError(
        "VIEW_REFRESH_TARGET_REQUIRED",
        "Refresh requires a specific viewId.",
        [],
        400,
      );
    if (viewId !== "@all") assertSafeId(viewId);
    const signal = options.signal
      ? AbortSignal.any([options.signal, this.lifetime.signal])
      : this.lifetime.signal;
    signal.throwIfAborted();
    if (viewId === "@all") {
      const snapshot = await this.getModel(id);
      signal.throwIfAborted();
      return snapshot;
    }
    const key = JSON.stringify([id, viewId]);
    let refresh = this.refreshes.get(key);
    if (refresh?.controller.signal.aborted) {
      // Keep one bounded run per view while its cancelled worker unwinds.
      await waitForSourceWork(
        refresh.promise.then(
          () => undefined,
          () => undefined,
        ),
        signal,
      );
      return this.refreshViewSources(id, viewId, options);
    }
    if (!refresh) {
      const entry: SharedSourceRefresh = {
        controller: new AbortController(),
        waiters: new Set(),
        finished: false,
        promise: undefined!,
      };
      const workSignal = AbortSignal.any([entry.controller.signal, this.lifetime.signal]);
      entry.promise = this.sourceBackground
        .runInAsyncScope(() => this.runSourceRefresh(id, viewId, workSignal))
        .finally(() => {
          entry.finished = true;
          if (this.refreshes.get(key) === entry) this.refreshes.delete(key);
        });
      this.refreshes.set(key, entry);
      refresh = entry;
    }
    const entry = refresh,
      waiter = Symbol("source-refresh");
    entry.waiters.add(waiter);
    const release = () => {
      if (!entry.waiters.delete(waiter) || entry.waiters.size || entry.finished) return;
      entry.controller.abort(
        signal.reason ??
          new DOMException("Optional source refresh has no interested caller.", "AbortError"),
      );
    };
    try {
      const snapshot = await waitForSourceWork(entry.promise, signal, release);
      signal.throwIfAborted();
      return snapshot;
    } finally {
      release();
    }
  }

  private observeViewSources(id: string): Promise<ViewSourceObservation> {
    return this.repository.getViewSourceSnapshot
      ? this.repository.getViewSourceSnapshot(id)
      : this.repository.get(id).then((snapshot) => ({ snapshot }));
  }

  private async evaluateOperations(
    id: string,
    change: ChangeSet,
    context = { now: Math.floor(Date.now() / 1000) },
    signal = this.lifetime.signal,
  ): Promise<OperationEvaluation> {
    const viewIds = viewSourceRefreshIds(change.operations);
    if (!viewIds.length && !needsViewContext(change.operations)) return {};
    const { snapshot, retainedViews } = await this.observeViewSources(id);
    this.assertExpected(snapshot, change);
    signal.throwIfAborted();
    const profile = this.getModelProfile(snapshot.document);
    const proposed = this.applyModelOperations(snapshot.document, profile, change.operations, {
      deferViewSources: true,
      retainedViews,
    });
    proposed.revision = snapshot.document.revision;
    const viewSourceSelections = await evaluateViewSourceSelections(
      proposed,
      profile,
      viewIds.filter((viewId) => generationAllowsRefresh(proposed.views[viewId]!)),
      this.queryRunner,
      context,
      signal,
    );
    return {
      base: snapshot,
      profileDigest: preparedValidationDigest(profile),
      queryContext: context,
      viewSourceSelections,
      retainedViews,
    };
  }

  private async sourceNoop(
    id: string,
    change: ChangeSet,
    evaluation: OperationEvaluation,
  ): Promise<ModelSnapshot | undefined> {
    if (!evaluation.base || !sourceOnlyViewIds(change.operations).length) return;
    const { document } = evaluation.base;
    const proposed = this.applyModelOperations(
      document,
      this.getModelProfile(document),
      change.operations,
      evaluation,
    );
    proposed.revision = document.revision;
    if (evolutionDigest(proposed) !== evolutionDigest(document)) return;
    const current = await this.repository.get(id);
    this.assertExpected(current, change);
    this.assertEvaluationProfile(this.getModelProfile(current.document), evaluation);
    return current;
  }

  private assertEvaluationProfile(profile: Profile, evaluation: OperationEvaluation): void {
    if (
      evaluation.reviewProfileDigest &&
      evaluation.reviewProfileDigest !== evolutionDigest(profile)
    )
      throw new DomainError(
        "CONFLICT",
        "The model rules changed after this review. Check the view again before applying.",
        [],
        409,
      );
    if (
      evaluation.profileDigest &&
      evaluation.profileDigest !== preparedValidationDigest(profile)
    ) {
      throw new DomainError(
        "CONFLICT",
        "The model profile changed during source query evaluation. Read the current model before retrying.",
        [],
        409,
      );
    }
  }

  private async runSourceRefresh(
    id: string,
    viewId: string,
    signal: AbortSignal,
  ): Promise<ModelSnapshot> {
    const context = { now: Math.floor(Date.now() / 1000) };
    for (let attempt = 0; attempt < 3; attempt++) {
      signal.throwIfAborted();
      try {
        const { snapshot, retainedViews } = await this.observeViewSources(id);
        signal.throwIfAborted();
        if (!Object.hasOwn(snapshot.document.views, viewId))
          throw new DomainError("view_not_found", `View "${viewId}" was not found`, [], 404);
        const view = snapshot.document.views[viewId];
        if (!generationAllowsRefresh(view)) return snapshot;
        if (!view.sources?.length && !view.sourceMembership) return snapshot;
        const profile = this.getModelProfile(snapshot.document);
        const viewSourceSelections = await evaluateViewSourceSelections(
          snapshot.document,
          profile,
          [viewId],
          this.queryRunner,
          context,
          signal,
        );
        signal.throwIfAborted();
        const evaluation: OperationEvaluation = {
          base: snapshot,
          profileDigest: preparedValidationDigest(profile),
          queryContext: context,
          viewSourceSelections,
          retainedViews,
        };
        const plan = reconcileDynamicViews(
          snapshot.document,
          profile,
          viewSourceSelections,
          retainedViews,
        );
        if (!plan.changed) {
          const current = await this.repository.get(id);
          signal.throwIfAborted();
          this.assertExpected(current, {
            expectedRevision: snapshot.document.revision,
            expectedChecksum: snapshot.checksum,
          });
          this.assertEvaluationProfile(this.getModelProfile(current.document), evaluation);
          return current;
        }
        const change: ChangeSet = {
          expectedRevision: snapshot.document.revision,
          expectedChecksum: snapshot.checksum,
          operations: plan.viewIds.map((viewId) => ({ kind: "refreshViewSources", viewId })),
        };
        return await this.geometry.mandatory(id, () => {
          signal.throwIfAborted();
          return this.commit(id, change, evaluation);
        });
      } catch (error) {
        if (!(error instanceof DomainError) || error.code !== "CONFLICT") throw error;
        if (attempt === 2)
          throw new DomainError(
            "VIEW_REFRESH_BUSY",
            "The model kept changing during view refresh. Retry after current edits finish.",
            [],
            503,
          );
      }
    }
    throw new Error("Unreachable view refresh state");
  }
  async createModel(input: Parameters<PlatformService["createModel"]>[0]): Promise<ModelSnapshot> {
    const { sourceScope, ...parsed } = parseInput(
      createSchema,
      input,
      "invalid_document",
      "Model creation input is invalid",
    );
    return this.withMandatoryWrite(parsed.id, async () => {
      const combinedStarter =
        parsed.profileId === DOT_LOCAL_SYSTEM_ID &&
        (parsed.profileVersion === undefined ||
          parsed.profileVersion === legacyDotLocalProfile.version ||
          parsed.profileVersion === dotLocalProfile.version);
      const legacyStructreeStarter =
        parsed.profileId === LEGACY_STRUCTREE_SYSTEM_ID &&
        parsed.profileVersion === legacyStructreeProfile.version;
      const { id, version } =
        combinedStarter || legacyStructreeStarter
          ? structreeProfile
          : sourceScope === "isolated"
            ? this.registry.get(parsed.profileId, parsed.profileVersion)
            : this.getProfile(parsed.profileId, parsed.profileVersion);
      if (isDotLocalSourceSystem(id, version) && this.repository instanceof FileModelRepository) {
        throw new DomainError(
          "SOURCE_STORAGE_REQUIRED",
          "Use a dot-local filesystem storage to create native source records.",
          [],
          409,
        );
      }
      const profile = composeModelProfile(
        { profile: { id, version } },
        sourceScope === "isolated" ? this.registry.list() : this.profiles(),
      );
      const notification = this.projectedNotifications.get(parsed.id);
      const result = await this.repository.create(
        createDocument({ ...parsed, profileId: id, profileVersion: version }, profile),
        sourceScope,
      );
      if (this.projectedNotifications.get(parsed.id) === notification) this.publish(result);
      return result;
    });
  }
  async copyWithUnifiedSafe(sourceId: string, input: SafeCopyRequest): Promise<SafeCopyResult> {
    const request = parseInput(
      safeCopyRequestSchema,
      input,
      "safe_copy_input_invalid",
      "SAFe copy input is invalid",
    );
    return this.withMandatoryWrite(sourceId, async () => {
      const source = await this.getModel(sourceId);
      this.assertExpected(source, request);
      const available = this.repository.resolveModelProfiles?.(sourceId) ?? this.registry.list();
      if (
        this.repository.resolveModelProfile &&
        source.document.id !== request.id &&
        [source.document.profile, ...(source.document.systems ?? [])].some((pin) =>
          isLegacySafeSystem(pin.id),
        )
      ) {
        const profile = this.getModelProfile(source.document);
        const nativeTypes = new Set(
          profile.nodeTypes.filter(isDotLocalSourceType).map((type) => type.id),
        );
        if (
          Object.values(source.document.entities).some((entity) => nativeTypes.has(entity.type)) ||
          profile.systems?.some((pin) => pin.id === PROJECT_SOURCE_SYSTEM)
        ) {
          throw new DomainError(
            "SAFE_COPY_NATIVE_SOURCES",
            "An isolated SAFe copy cannot carry authoritative native records or project-only source profiles. No destination was created.",
            [],
            409,
          );
        }
      }
      const { document, report } = convertSafeModel(source.document, available, {
        id: request.id,
        name: request.name,
      });
      // Copy the checked snapshot. An edit after the final read can advance the source independently.
      this.assertExpected(await this.getModel(sourceId), request);
      const notification = this.projectedNotifications.get(document.id);
      const snapshot = await this.repository.create(document, "isolated");
      if (this.projectedNotifications.get(document.id) === notification) this.publish(snapshot);
      return { snapshot, report };
    });
  }
  async preview(id: string, input: ChangeSet): Promise<PreviewResult> {
    const change = parseChangeSet(input);
    assertSafeId(id);
    let evaluation: OperationEvaluation;
    try {
      evaluation = await this.evaluateOperations(id, change);
    } catch (error) {
      if (error instanceof DomainError && error.code === "CONFLICT") throw error;
      return invalidPreview(error, change.expectedRevision);
    }
    if (this.repository.previewTransaction)
      return this.repository.previewTransaction(
        id,
        change.expectedRevision,
        change.expectedChecksum,
        (document) =>
          this.applyModelOperations(
            document,
            this.getModelProfile(document),
            change.operations,
            evaluation,
          ),
        { preserveHiddenViewIds: hiddenSourcePreservingViewIds(change.operations) },
      );
    const current = await this.getModelForPreview(id);
    this.assertExpected(current, change);
    try {
      const profile = this.getModelProfile(current.document);
      const document = this.applyModelOperations(
        current.document,
        profile,
        change.operations,
        evaluation,
      );
      return {
        valid: true,
        diagnostics: validateDocument(document, profile),
        snapshot: { document, checksum: checksumDocument(document) },
        baseRevision: current.document.revision,
      };
    } catch (error) {
      return invalidPreview(error, current.document.revision);
    }
  }
  async apply(
    id: string,
    input: ChangeSet,
    options: { signal?: AbortSignal; reviewProfileDigest?: string } = {},
  ): Promise<ModelSnapshot> {
    assertSafeId(id);
    const change = parseChangeSet(input);
    this.repository.noteActivity?.(id);
    if (!viewSourceRefreshIds(change.operations).length && !needsViewContext(change.operations)) {
      const commit = () =>
        this.commit(id, change, { reviewProfileDigest: options.reviewProfileDigest });
      return this.queueChange(id, change, commit);
    }
    const signal = options.signal
      ? AbortSignal.any([options.signal, this.lifetime.signal])
      : this.lifetime.signal;
    const evaluation = await this.evaluateOperations(id, change, undefined, signal);
    evaluation.reviewProfileDigest = options.reviewProfileDigest;
    const unchanged = await this.sourceNoop(id, change, evaluation);
    if (unchanged) return unchanged;
    const commit = () => {
      signal.throwIfAborted();
      return this.commit(id, change, evaluation);
    };
    return this.queueChange(id, change, commit);
  }
  private queueChange<T>(id: string, change: ChangeSet, commit: () => Promise<T>): Promise<T> {
    return this.performanceTrace.queue(
      "model.queue",
      (start) =>
        change.operations.every(isDeferredGeometryOperation)
          ? this.geometry.defer(id, start)
          : this.geometry.mandatory(id, start),
      commit,
    );
  }
  async prepareChanges(
    id: string,
    input: ChangeSet,
    options: { maxBytes?: number; reviewProfileDigest?: string } = {},
  ): Promise<PreparedChangePreview> {
    assertSafeId(id);
    const change = parseChangeSet(input);
    if (!this.repository.prepareChanges)
      throw new DomainError(
        "PREPARED_CHANGES_UNAVAILABLE",
        "This model storage does not support durable prepared changes.",
        [],
        409,
      );
    let evaluation: OperationEvaluation;
    try {
      evaluation = await this.evaluateOperations(id, change);
      evaluation.reviewProfileDigest = options.reviewProfileDigest;
      if (await this.sourceNoop(id, change, evaluation))
        return preparedPreview(
          [
            {
              code: "VIEW_SOURCES_UNCHANGED",
              message: "The view sources and membership are already current. No write is needed.",
              severity: "info",
              elementIds: sourceOnlyViewIds(change.operations),
            },
          ],
          true,
          undefined,
          options.maxBytes,
        );
    } catch (error) {
      if (error instanceof DomainError && error.code === "CONFLICT") throw error;
      return preparedPreview(
        invalidPreview(error, change.expectedRevision).diagnostics,
        false,
        undefined,
        options.maxBytes,
      );
    }
    return this.repository.prepareChanges(
      id,
      change,
      (document) =>
        this.applyModelOperations(
          document,
          this.getModelProfile(document),
          change.operations,
          evaluation,
        ),
      {
        maxBytes: options.maxBytes,
        preserveHiddenViewIds: hiddenSourcePreservingViewIds(change.operations),
        queryContext: evaluation.queryContext,
        ...(this.preparedChangeTtlMs === undefined ? {} : { ttlMs: this.preparedChangeTtlMs }),
      },
    );
  }
  async applyPreparedChanges(
    id: string,
    request: { changeSetId: string; requestId: string },
  ): Promise<PreparedChangeResult> {
    assertSafeId(id);
    if (!this.repository.applyPreparedChanges)
      throw new DomainError(
        "PREPARED_CHANGES_UNAVAILABLE",
        "This model storage does not support durable prepared changes.",
        [],
        409,
      );
    let evaluation: OperationEvaluation = {};
    if (
      this.repository.getPreparedChangeInput &&
      !(await this.repository.getChangeReceipt?.(id, request.requestId))
    ) {
      try {
        const prepared = await this.repository.getPreparedChangeInput(id, request.changeSetId);
        evaluation = await this.evaluateOperations(id, prepared.change, prepared.queryContext);
      } catch (error) {
        // Another caller may have committed the same durable request while this query was running.
        if (!(await this.repository.getChangeReceipt?.(id, request.requestId))) throw error;
      }
    }
    return this.geometry.mandatory(id, async () => {
      const notification = this.projectedNotifications.get(id);
      const { snapshot, ...result } = await this.repository.applyPreparedChanges!(
        id,
        request,
        (document, operations) =>
          this.applyModelOperations(
            document,
            this.getModelProfile(document),
            operations,
            evaluation,
          ),
      );
      if (snapshot && this.projectedNotifications.get(id) === notification) this.publish(snapshot);
      return result;
    });
  }
  async getPreparedChange(
    id: string,
    changeSetId: string,
    options?: PreparedChangeReadOptions,
  ): Promise<PreparedChangeDetails> {
    assertSafeId(id);
    if (!this.repository.getPreparedChange)
      throw new DomainError(
        "PREPARED_CHANGES_UNAVAILABLE",
        "This model storage does not support durable prepared changes.",
        [],
        409,
      );
    return this.repository.getPreparedChange(id, changeSetId, options);
  }
  async getChangeReceipt(id: string, requestId: string): Promise<PreparedChangeReceipt | null> {
    assertSafeId(id);
    if (!this.repository.getChangeReceipt)
      throw new DomainError(
        "PREPARED_CHANGES_UNAVAILABLE",
        "This model storage does not support durable prepared changes.",
        [],
        409,
      );
    return this.repository.getChangeReceipt(id, requestId);
  }
  private async commit(
    id: string,
    change: ChangeSet,
    evaluation: OperationEvaluation = {},
  ): Promise<ModelSnapshot> {
    const sourceViews = hiddenSourcePreservingViewIds(change.operations);
    const notification = this.projectedNotifications.get(id);
    const result = await this.performanceTrace.measure(
      "model.commit",
      () =>
        this.repository.transact(
          id,
          change.expectedRevision,
          change.expectedChecksum,
          (document) =>
            this.performanceTrace.measure("model.apply", () =>
              this.applyModelOperations(
                document,
                this.performanceTrace.measure("model.profile", () =>
                  this.getModelProfile(document),
                ),
                change.operations,
                evaluation,
              ),
            ),
          { preserveHiddenViewIds: sourceViews },
        ),
      () => ({ operations: change.operations.length }),
    );
    // A source repository publishes while it still owns the source lock. Its next
    // observation may already be newer than this command's delayed acknowledgement.
    if (this.projectedNotifications.get(id) === notification) this.publish(result);
    return result;
  }
  async flushGeometry(id?: string): Promise<void> {
    if (id !== undefined) assertSafeId(id);
    await this.geometry.flush(id);
  }
  async withMandatoryWrite<T>(id: string, work: () => Promise<T>): Promise<T> {
    assertSafeId(id);
    this.repository.noteActivity?.(id);
    return this.performanceTrace.queue(
      "model.queue",
      (start) => this.geometry.mandatory(id, start),
      work,
    );
  }
  private reviewedSnapshotTransform(
    id: string,
    input: { before: ModelSnapshot; proposed: ModelDocument; profileDigest: string },
  ): (current: ModelDocument) => ModelDocument {
    const before = structuredClone(input.before),
      proposed = parseDocument(structuredClone(input.proposed)),
      profileDigest = input.profileDigest;
    if (
      before.document.id !== id ||
      proposed.id !== id ||
      proposed.revision !== before.document.revision + 1
    )
      throw new DomainError(
        "OBJECT_MERGE_PLAN_INVALID",
        "A reviewed state must preserve model identity and advance the revision exactly once.",
        [],
        409,
      );
    return (current) => {
      const profile = this.getModelProfile(current);
      if (
        evolutionDigest(current) !== evolutionDigest(before.document) ||
        evolutionDigest(profile) !== profileDigest
      )
        throw new DomainError(
          "CONFLICT",
          "The model or vocabulary changed after this plan was reviewed. Preview again.",
          [],
          409,
        );
      const errors = validateDocument(proposed, profile).filter(
        (item) => item.severity === "error",
      );
      if (errors.length)
        throw new DomainError(
          "OBJECT_MERGE_PLAN_INVALID",
          "The reviewed result no longer validates against the current vocabulary.",
          errors,
          409,
        );
      return structuredClone(proposed);
    };
  }
  /** Prepare the already-reviewed result, retaining repository source guards and exact-byte receipts. */
  async prepareReviewedSnapshot(
    id: string,
    input: {
      before: ModelSnapshot;
      proposed: ModelDocument;
      profileDigest: string;
      operations: Operation[];
    },
  ): Promise<PreparedChangePreview> {
    assertSafeId(id);
    if (!this.repository.prepareChanges)
      throw new DomainError(
        "PREPARED_CHANGES_UNAVAILABLE",
        "This repository does not support durable prepared changes.",
        [],
        409,
      );
    const change = parseChangeSet({
      expectedRevision: input.before.document.revision,
      expectedChecksum: input.before.checksum,
      operations: input.operations,
    });
    if (viewSourceRefreshIds(change.operations).length)
      throw new DomainError(
        "OBJECT_MERGE_QUERY_REEVALUATION",
        "A reviewed merge cannot reevaluate saved queries while committing.",
        [],
        409,
      );
    const transform = this.reviewedSnapshotTransform(id, input),
      options = {
        maxBytes: 1024 * 1024,
        preserveHiddenViewIds: hiddenSourcePreservingViewIds(change.operations),
        ...(this.preparedChangeTtlMs === undefined ? {} : { ttlMs: this.preparedChangeTtlMs }),
      };
    const preview = this.repository.previewTransaction
      ? await this.repository.previewTransaction(
          id,
          change.expectedRevision,
          change.expectedChecksum,
          transform,
          options,
        )
      : undefined;
    if (preview && (!preview.valid || !preview.snapshot))
      return preparedPreview(preview.diagnostics, false, undefined, options.maxBytes);
    if (
      preview?.snapshot &&
      evolutionDigest(preview.snapshot.document) !== evolutionDigest(input.proposed)
    )
      return preparedPreview(
        [
          {
            code: "OBJECT_MERGE_PREVIEW_DIVERGED",
            message:
              "The repository retains or normalizes source/view state outside the reviewed proposal. Refresh or repair the affected records before retrying.",
            severity: "error",
            elementIds: [],
          },
        ],
        false,
        undefined,
        options.maxBytes,
      );
    const prepared = await this.repository.prepareChanges(id, change, transform, options);
    if (
      prepared.valid &&
      prepared.changeSet &&
      preview?.snapshot &&
      prepared.changeSet.proposedChecksum !== preview.snapshot.checksum
    )
      return preparedPreview(
        [
          {
            code: "OBJECT_MERGE_PREVIEW_DIVERGED",
            message:
              "The prepared source checksum differs from the exact reviewed preview. Preview again.",
            severity: "error",
            elementIds: [],
          },
        ],
        false,
        undefined,
        options.maxBytes,
      );
    return prepared;
  }
  /** Apply a private frozen review through the repository's existing idempotent prepared writer. */
  async applyReviewedSnapshotChanges(
    id: string,
    request: { changeSetId: string; requestId: string },
    input: {
      before: ModelSnapshot;
      proposed: ModelDocument;
      profileDigest: string;
      operations: Operation[];
    },
  ): Promise<PreparedChangeResult> {
    assertSafeId(id);
    if (!this.repository.applyPreparedChanges)
      throw new DomainError(
        "PREPARED_CHANGES_UNAVAILABLE",
        "This repository does not support durable prepared changes.",
        [],
        409,
      );
    const transform = this.reviewedSnapshotTransform(id, input),
      operationsDigest = evolutionDigest(input.operations);
    return this.withMandatoryWrite(id, async () => {
      const notification = this.projectedNotifications.get(id);
      const { snapshot, ...result } = await this.repository.applyPreparedChanges!(
        id,
        request,
        (current, operations) => {
          if (evolutionDigest(operations) !== operationsDigest)
            throw new DomainError(
              "OBJECT_MERGE_PLAN_INVALID",
              "The prepared operations differ from the reviewed metadata.",
              [],
              409,
            );
          return transform(current);
        },
      );
      if (snapshot && this.projectedNotifications.get(id) === notification) this.publish(snapshot);
      return result;
    });
  }
  /** Internal frozen-state commit for reviewed authored plans. No public request accepts a replacement document. */
  async commitReviewedSnapshot(
    id: string,
    input: { before: ModelSnapshot; proposed: ModelDocument; profileDigest: string },
  ): Promise<ModelSnapshot> {
    assertSafeId(id);
    const before = structuredClone(input.before),
      transform = this.reviewedSnapshotTransform(id, input);
    return this.withMandatoryWrite(id, async () => {
      const notification = this.projectedNotifications.get(id);
      const snapshot = await this.repository.transact(
        id,
        before.document.revision,
        before.checksum,
        transform,
      );
      if (this.projectedNotifications.get(id) === notification) this.publish(snapshot);
      return snapshot;
    });
  }
  async close(): Promise<void> {
    this.lifetime.abort();
    this.queryRunner.dispose();
    try {
      await this.viewEvolution.close();
      await Promise.allSettled([...this.refreshes.values()].map((refresh) => refresh.promise));
      await this.geometry.close();
    } finally {
      this.dispose();
    }
  }
  private applyModelOperations(
    document: ModelDocument,
    profile: Profile,
    operations: Operation[],
    evaluation: OperationEvaluation = {},
  ): ModelDocument {
    this.assertEvaluationProfile(profile, evaluation);
    for (const operation of operations) {
      if (operation.kind !== "createEntity" && operation.kind !== "createRelationship") continue;
      const type =
        operation.kind === "createEntity"
          ? profile.nodeTypes.find((type) => type.id === operation.entity.type)
          : profile.edgeTypes.find((type) => type.id === operation.relationship.type);
      if (isRetiredDotLocalType(type)) {
        throw new DomainError(
          "SOURCE_TYPE_RETIRED",
          "Use the SAFe modeling system for new SAFe objects and relationships.",
          [],
          409,
        );
      }
      if (!isLegacyStructreeType(type) && !isDotLocalSourceType(type)) continue;
      if (this.repository instanceof FileModelRepository) {
        throw new DomainError(
          "SOURCE_STORAGE_REQUIRED",
          "Native source objects and relationships require a dot-local filesystem storage.",
          [],
          409,
        );
      }
      throw new DomainError(
        "SOURCE_EDIT_REQUIRED",
        "Create the object or relationship through its native dot-local source schema.",
        [],
        409,
      );
    }
    return applyOperations(document, profile, operations, evaluation);
  }
  private assertExpected(
    current: ModelSnapshot,
    input: Pick<ChangeSet, "expectedRevision" | "expectedChecksum">,
  ): void {
    if (
      current.document.revision !== input.expectedRevision ||
      current.checksum !== input.expectedChecksum
    )
      throw new DomainError(
        "CONFLICT",
        "The model changed since it was read. Reload before preparing another change.",
        [],
        409,
      );
  }
  async validate(id: string): Promise<Diagnostic[]> {
    const { document } = await this.getModel(id);
    return validateDocument(document, this.getModelProfile(document));
  }
  async allowedTargets(
    id: string,
    edgeType: string,
    sourceId: string,
    sourcePortId?: string,
  ): Promise<{ targetId: string; allowed: boolean; reason?: string }[]> {
    const { document } = await this.getModel(id);
    const profile = this.getModelProfile(document);
    if (
      !Object.hasOwn(document.entities, sourceId) &&
      !projectRequestedRelationObjects({ ...document, profile }, [sourceId]).length
    )
      throw new DomainError("NOT_FOUND", "Source entity does not exist.", [], 404);
    if (!profile.edgeTypes.some((type) => type.id === edgeType))
      throw new DomainError("INVALID_TYPE", "Relationship type is not available in this profile.");
    return checkRelationshipCandidates(document, profile, edgeType, sourceId, undefined, {
      sourcePortId,
    });
  }
  async checkRelationship(
    id: string,
    edgeType: string,
    sourceId: string,
    targetId: string,
    ports: RelationshipPorts = {},
  ): Promise<{ allowed: boolean; reason?: string }> {
    const { document } = await this.getModel(id);
    const { allowed, reason } = checkRelationshipCandidates(
      document,
      this.getModelProfile(document),
      edgeType,
      sourceId,
      [targetId],
      ports,
    )[0];
    return { allowed, ...(reason ? { reason } : {}) };
  }
  async relationshipOptions(
    id: string,
    sourceId: string,
    targetId: string,
    ports: RelationshipPorts = {},
  ): Promise<RelationshipOption[]> {
    const { document } = await this.getModel(id);
    return relationshipOptions(document, this.getModelProfile(document), sourceId, targetId, ports);
  }
  subscribe(listener: (id: string, snapshot: ModelSnapshot) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
  subscribeMetadata(
    listener: (
      id: string,
      version: SnapshotVersion,
      persistence?: ModelSnapshot["persistence"],
    ) => void,
  ): () => void {
    this.metadataListeners.add(listener);
    return () => this.metadataListeners.delete(listener);
  }
  private publish(snapshot: ModelSnapshot): void {
    this.performanceTrace.measure(
      "publication.service",
      () => {
        const id = snapshot.document.id;
        // Invalidate an older asynchronous read before checking duplicate checksums.
        this.notifications.set(id, (this.notifications.get(id) ?? 0) + 1);
        const previous = this.observed.get(id),
          version = snapshotVersion(snapshot),
          key = snapshotPublicationKey(snapshot);
        if (
          previous &&
          (previous.key === key || compareSnapshotVersions(version, previous.version) < 0)
        )
          return;
        this.observed.set(id, { key, version });
        this.rememberReceiptBase(snapshot);
        this.viewEvolution.observe(snapshot);
        for (const listener of this.listeners) {
          try {
            listener(id, structuredClone(snapshot));
          } catch {
            /* Subscribers cannot roll back an accepted durable command. */
          }
        }
        for (const listener of this.metadataListeners) {
          try {
            listener(id, { ...version }, snapshot.persistence && { ...snapshot.persistence });
          } catch {
            /* Metadata notifications are optional. */
          }
        }
      },
      () => ({ listeners: this.listeners.size }),
    );
  }
  async startWatching(): Promise<void> {
    if (this.repository.watchChanges && !this.stopWatching) {
      this.stopWatching = await this.repository.watchChanges((id, snapshot) => {
        if (snapshot) {
          this.projectedNotifications.set(id, (this.projectedNotifications.get(id) ?? 0) + 1);
          this.publish(snapshot);
          return;
        }
        const notification = (this.notifications.get(id) ?? 0) + 1;
        this.notifications.set(id, notification);
        void this.repository
          .get(id)
          .then((observed) => {
            if (this.notifications.get(id) === notification) this.publish(observed);
          })
          .catch((error) => {
            // A watcher has no request response in which to surface a failed read.
            const status = error instanceof DomainError ? error.status : 500;
            const log = status >= 500 ? console.error : console.warn;
            log(
              JSON.stringify(
                withLogTimestamp({
                  component: "model-studio",
                  level: status >= 500 ? "error" : "warning",
                  context: "background model refresh",
                  modelId: id,
                  status,
                  code: error instanceof DomainError ? error.code : "MODEL_REFRESH_FAILED",
                  message: error instanceof Error ? error.message : String(error),
                  ...(error instanceof DomainError && error.details.length
                    ? { details: error.details }
                    : {}),
                  ...(error instanceof Error &&
                  (status >= 500 ||
                    (error instanceof DomainError && error.code === "SOURCE_LOCK_REENTRY"))
                    ? { stack: error.stack }
                    : {}),
                }),
              ),
            );
          });
      });
    }
  }
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.lifetime.abort();
    this.queryRunner.dispose();
    void this.viewEvolution.close();
    this.sourceBackground.emitDestroy();
    this.stopWatching?.();
    this.stopWatching = undefined;
    this.listeners.clear();
    this.metadataListeners.clear();
    this.receiptBases.clear();
    this.notifications.clear();
    this.projectedNotifications.clear();
  }
}

export async function loadProfileDirectory(
  registry: ProfileRegistry,
  directory?: string,
): Promise<void> {
  if (!directory) return;
  for (const name of (await readdir(directory)).filter((name) => name.endsWith(".json")).sort()) {
    const contents = await readFile(join(directory, name));
    if (contents.length > 512 * 1024)
      throw new DomainError("PROFILE_TOO_LARGE", "Profile files must be at most 512 KiB.");
    registry.register(JSON.parse(contents.toString("utf8")));
  }
}
