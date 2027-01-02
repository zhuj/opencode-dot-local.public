import path from "node:path";
import { Cause, Effect, Exit, Layer, ManagedRuntime, Semaphore } from "effect";
import { embedDocument, embeddingFingerprint } from "./chunking.ts";
import { defineConfig, type FrameworkConfigInput } from "./config.ts";
import { createEmbeddingProvider } from "./embeddings/index.ts";
import { asFrameworkError, FrameworkError } from "./errors.ts";
import { checksum, FileStore, getScannedObject, objectKey } from "./filesystem.ts";
import { JournalRetention } from "./journal-retention.ts";
import type {
  MutationPhase,
  ObjectMutationRequest,
  ObjectMutationResult,
  ObjectWriteReceiptReader,
} from "./mutation-types.ts";
import {
  executeMutation,
  hasMutationReceiptScope,
  pruneMutationJournal,
  readMutationReceipt,
  recoverPendingMutation,
  recoverPendingMutations,
} from "./mutations.ts";
import { isObjectHidden, projectObjectVisibility } from "./object-visibility.ts";
import { ObjectRegistry } from "./registry.ts";
import { createRelationsFacade, type RelationsFacade } from "./relations-facade.ts";
import { searchSourceObservation } from "./search-source-verification.ts";
import { SourceListPager } from "./source-access/list.ts";
import { normalizeSearchFieldFilters } from "./source-access/search-fields.ts";
import { projectSourceGraph, type SourceGraphSnapshot } from "./source-graph.ts";
import { SqliteIndex } from "./sqlite/index.ts";
import {
  assertStorageInitializationUnchanged,
  ConfiguredDatabaseBinding,
  ownerCoordinatorOptions,
  prepareAdmittedNativeCache,
  prepareConfiguredDatabasePath,
  validateStorageInitialization,
} from "./storage-initialization.ts";
import {
  type EmbeddingProvider,
  type FrameworkConfig,
  type ObjectDefinition,
  type ObjectFacade,
  type ObjectListOptions,
  type ObjectListResult,
  type ReadDocument,
  type ReadObject,
  type RelationsRequest,
  type RelationsResponse,
  type SearchFieldFilter,
  type SearchHit,
  type SearchRequest,
  type SearchResponse,
  type SearchSourceObservation,
  type SourceDocument,
  STATUS_ISSUE_LIMIT,
  type StoredObject,
  type SyncIssue,
  type SyncReport,
} from "./types.ts";
import {
  type OwnerBoundVaultAdmission,
  probeVaultAdmission,
  VAULT_ADMISSION,
  type VaultAdmission,
} from "./vault/owner-admission.ts";
import type { VaultOwnerBindingOptions } from "./vault/owner-binding.ts";
import { ATTEST_VAULT_WRITER } from "./vault/owner-coordinator.ts";
import { OWNER_BOUND_STORAGE } from "./vault/owner-storage.ts";
import { reconcileSnapshot } from "./vault/reconciliation.ts";
import { WatchLifecycle } from "./vault/watch-lifecycle.ts";
import { FileWatcher } from "./vault/watcher.ts";

export type FrameworkEvent =
  | {
      readonly kind: "object_created" | "object_updated" | "object_deleted";
      readonly source: "tool";
      readonly type: string;
      readonly id: string;
    }
  | { readonly kind: "source_changed"; readonly source: "filesystem"; readonly path: string }
  | { readonly kind: "sync_completed"; readonly source: "filesystem"; readonly report: SyncReport };

interface FrameworkOptions {
  readonly config?: FrameworkConfigInput;
  readonly baseDirectory?: string;
  readonly embeddingProvider?: EmbeddingProvider;
  readonly reconciliation?: "maintenance" | "projection";
  /** Wait for startup reconciliation before returning. Defaults to true. */
  readonly waitForStartup?: boolean;
  readonly onError?: (error: FrameworkError) => void;
  /** Trusted host seam for observing or fault-testing durable publication boundaries. */
  readonly mutationObserver?: (phase: MutationPhase) => Promise<void>;
  /** Application-owned config keys carried through the strict schema verbatim; defaults to none. */
  readonly passthroughSections?: readonly string[];
}

export type CreateFrameworkOptions = FrameworkOptions &
  (
    | { readonly registry: ObjectRegistry; readonly definitions?: never }
    | { readonly definitions: readonly ObjectDefinition[]; readonly registry?: never }
  );

function publicObject(document: SourceDocument): StoredObject;
function publicObject(document: ReadDocument): ReadObject;
function publicObject(document: ReadDocument): ReadObject {
  const common = {
    type: document.type,
    body: document.body,
    path: document.path,
    checksum: document.checksum,
  };
  if (document.partial)
    return {
      ...common,
      partial: true,
      object: document.object,
      raw: document.raw,
      issues: document.issues,
      identity: document.identity,
    };
  return { ...common, object: document.object };
}

function lowercaseRelations(value: unknown): unknown {
  if (typeof value === "string") return value.toLowerCase();
  if (Array.isArray(value)) return value.map(lowercaseRelations);
  if (value !== null && typeof value === "object") {
    // Typed reference envelopes ({targetType, targetId, ...}) carry enum/metadata
    // strings besides the identifier; only identifier fields are canonicalized.
    const isReferenceEnvelope =
      "targetId" in value && typeof (value as { targetId: unknown }).targetId === "string";
    return Object.fromEntries(
      Object.entries(value).map(([key, child]) => [
        key,
        isReferenceEnvelope && key !== "targetId" && key !== "id"
          ? child
          : lowercaseRelations(child),
      ]),
    );
  }
  return value;
}

export function normalizeIdentifiers(value: unknown): unknown {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return value;
  return {
    ...value,
    ...("id" in value && typeof value.id === "string" ? { id: value.id.toLowerCase() } : {}),
    ...("relations" in value ? { relations: lowercaseRelations(value.relations) } : {}),
  };
}

/**
 * The status report lists a bounded number of issues, so the totals and the per-code
 * counts describe what the bound left out.
 */
function summarizeIssues(issues: readonly SyncIssue[]): {
  readonly issues: readonly SyncIssue[];
  readonly issuesTotal: number;
  readonly issuesTruncated: boolean;
  readonly issuesByCode: Record<string, number>;
} {
  const issuesByCode: Record<string, number> = {};
  for (const issue of issues) issuesByCode[issue.code] = (issuesByCode[issue.code] ?? 0) + 1;
  return {
    issues: issues.slice(0, STATUS_ISSUE_LIMIT),
    issuesTotal: issues.length,
    issuesTruncated: issues.length > STATUS_ISSUE_LIMIT,
    issuesByCode,
  };
}

/** The stored report keeps every issue; only its published copy is bounded. */
function summarizeSyncReport(report: SyncReport) {
  return { ...report, ...summarizeIssues(report.issues) };
}

type FrameworkWitness = (route: VaultOwnerBindingOptions) => Promise<() => void>;
const witnessedFrameworks = new WeakMap<ObjectFacade, FrameworkWitness>();
const stoppedFrameworks = new WeakSet<ObjectFacade>();

function unverifiableWriter(): FrameworkError {
  return new FrameworkError(
    "VAULT_WRITER_UNVERIFIABLE",
    "The supplied native facade cannot attest its effective vault owner.",
  );
}

/** Exact factory-owned core instances only; no facility to attest caller delegates. */
export async function attestOwnerBoundFramework(
  facade: ObjectFacade,
  route: VaultOwnerBindingOptions,
): Promise<() => void> {
  const attest = witnessedFrameworks.get(facade);
  if (!attest) throw unverifiableWriter();
  return attest(route);
}

export class ObjectFramework implements ObjectFacade {
  readonly definitions: readonly ObjectDefinition[];
  readonly registry: ObjectRegistry;
  readonly config: FrameworkConfig;
  private readonly sourceLists = new SourceListPager();
  readonly listPagination = this.sourceLists.capabilities;
  private readonly runtime = ManagedRuntime.make(Layer.empty);
  private readonly gate = Semaphore.makeUnsafe(1);
  private readonly lifecycle = new AbortController();
  private readonly inFlight = new Set<Promise<unknown>>();
  private readonly listeners = new Set<(event: FrameworkEvent) => void>();
  private readonly store: FileStore;
  private readonly journalRetention = new JournalRetention();
  private writeReceiptScope = false;
  private readonly relationsFacade: RelationsFacade;
  private readonly index: SqliteIndex;
  private readonly cacheBinding: ConfiguredDatabaseBinding;
  private readonly provider: EmbeddingProvider | undefined;
  private readonly fingerprint: string | undefined;
  private readonly synchronization: WatchLifecycle<SyncReport>;
  private closing = false;
  private closed = false;
  private closePromise: Promise<void> | undefined;
  private lastSync: SyncReport | undefined;
  private lastError: FrameworkError | undefined;
  private startupReconciliation!: Promise<SyncReport>;
  private startupPending = true;

  private constructor(
    config: FrameworkConfig,
    registry: ObjectRegistry,
    provider: EmbeddingProvider | undefined,
    private readonly reconciliation: "maintenance" | "projection",
    private readonly onError: (error: FrameworkError) => void,
    private readonly mutationObserver?: (phase: MutationPhase) => Promise<void>,
    sqlitePath = config.sqlite.path,
    store?: FileStore,
  ) {
    this.config = config;
    // Registration is a boot-time operation: tools and watched directories share one immutable snapshot.
    this.registry = new ObjectRegistry(registry.definitions);
    // A relation target type may be registered after the definition naming it, so the
    // targets are checked once the registry is complete.
    this.registry.assertRelationTargets();
    this.definitions = this.registry.definitions;
    this.provider = provider;
    this.fingerprint = provider ? embeddingFingerprint(provider, config.chunking) : undefined;
    this.store = store ?? new FileStore(this.registry, config);
    this.relationsFacade = createRelationsFacade({
      ensureOpen: () => this.ensureOpen(),
      registry: this.registry,
      store: this.store,
      run: <A>(work: (signal: AbortSignal) => Promise<A>, signal?: AbortSignal) =>
        this.run(work, signal),
    });
    this.index = new SqliteIndex({ ...config.sqlite, path: sqlitePath }, config.search);
    try {
      this.cacheBinding = ConfiguredDatabaseBinding.capture(
        config.sqlite.path,
        sqlitePath,
        config.sync.allowedSymlinkRoots,
      );
    } catch (error) {
      this.index.close();
      throw error;
    }
    this.synchronization = new WatchLifecycle(() => this.run((signal) => this.reconcile(signal)), {
      watcher: config.sync.watch
        ? new FileWatcher({
            root: config.root,
            ...(config.sync.allowedSymlinkRoots === undefined
              ? {}
              : { allowedSymlinkRoots: config.sync.allowedSymlinkRoots }),
            stabilityThresholdMs: Math.max(100, config.sync.debounceMs),
          })
        : undefined,
      debounceMs: config.sync.debounceMs,
      rescanIntervalMs: config.sync.rescanIntervalMs,
      onChange: (change) =>
        this.emit({ kind: "source_changed", source: "filesystem", path: change.path }),
      onError: (error) => this.reportError(error),
      onComplete: (report) => {
        this.lastSync = report;
        this.emit({ kind: "sync_completed", source: "filesystem", report });
      },
    });
  }

  static create(options: CreateFrameworkOptions): Promise<ObjectFramework> {
    return ObjectFramework.createConfigured(options, false);
  }

  static [OWNER_BOUND_STORAGE](
    options: CreateFrameworkOptions,
    admission?: OwnerBoundVaultAdmission,
  ): Promise<ObjectFramework> {
    return ObjectFramework.createConfigured(options, true, admission);
  }

  static [VAULT_ADMISSION](
    options: CreateFrameworkOptions,
    admission: VaultAdmission,
  ): Promise<ObjectFramework> {
    return ObjectFramework.createConfigured(options, admission.kind === "owner-bound", admission);
  }

  private static async createConfigured(
    options: CreateFrameworkOptions,
    ownerBound: boolean,
    admission?: VaultAdmission,
  ): Promise<ObjectFramework> {
    if (!options || (!options.registry && !options.definitions))
      throw new FrameworkError(
        "CONFIG",
        "Pass an explicit registry or definitions to the library framework.",
      );
    const config = defineConfig(options.config, options.baseDirectory, {
      ...(options.passthroughSections ? { passthroughSections: options.passthroughSections } : {}),
    });
    if (options.registry && options.definitions)
      throw new FrameworkError("CONFIG", "Pass registry or definitions, not both.");
    const registry = options.registry
      ? new ObjectRegistry(options.registry.definitions)
      : new ObjectRegistry(options.definitions);
    registry.assertRelationTargets();
    if (ownerBound && admission && admission.kind !== "owner-bound")
      throw new FrameworkError(
        "VAULT_OWNER_UNVERIFIABLE",
        "A bound writer requires exact owner admission.",
      );
    const routed =
      ownerBound || admission
        ? undefined
        : await probeVaultAdmission({
            ...ownerCoordinatorOptions(config),
            confinement: config.sync.confinement,
          });
    const bound = ownerBound || routed?.kind === "owner-bound";
    const selected = admission ?? routed;
    const store = await (async () => {
      try {
        return new FileStore(registry, config, {
          ...(bound ? { [OWNER_BOUND_STORAGE]: true } : {}),
          ...(selected === undefined ? {} : { [VAULT_ADMISSION]: selected }),
        });
      } catch (error) {
        await routed?.close();
        throw error;
      }
    })();
    let provider = options.embeddingProvider;
    let framework: ObjectFramework | undefined;
    try {
      const admitted = bound ? undefined : await store.validateInitialization();
      const sqlitePath = await (async () => {
        if (selected?.kind === "owner-bound")
          return prepareAdmittedNativeCache(config, selected.physicalRoot, () =>
            store[OWNER_BOUND_STORAGE](),
          );
        if (!bound) return store.prepareLegacyCache();
        await store[OWNER_BOUND_STORAGE]();
        return prepareConfiguredDatabasePath(config.sqlite.path, config.sync.allowedSymlinkRoots);
      })();
      provider ??= await createEmbeddingProvider(config.embeddings);
      if (admitted)
        assertStorageInitializationUnchanged(admitted, await validateStorageInitialization(config));
      if (sqlitePath !== (admitted?.cachePath ?? (await store[OWNER_BOUND_STORAGE]())))
        throw new FrameworkError("PATH", "The cache route changed during initialization.");
      await store.verifyLegacyCache();
      framework = new ObjectFramework(
        config,
        registry,
        provider,
        options.reconciliation ?? "maintenance",
        options.onError ?? (() => {}),
        options.mutationObserver,
        sqlitePath,
        store,
      );
      const started = framework;
      await started.store.initialize();
      started.writeReceiptScope = await hasMutationReceiptScope(started.store);
      await started.store.withProcessLock(() => recoverPendingMutations(started.store));
      started.startupReconciliation = started.synchronization.start();
      let ownerReady = false;
      // Handle rejection even when the host never awaits startup; retain the original promise.
      void started.startupReconciliation.then(
        () => {
          started.startupPending = false;
          ownerReady = true;
        },
        (error: unknown) => {
          started.startupPending = false;
          if (options.waitForStartup === false && !started.closing) started.reportError(error);
        },
      );
      if (options.waitForStartup !== false) await started.waitForStartup();
      if (bound) {
        // Seal the real dispatch before giving the staged instance to any caller.
        for (const [key, method] of ownerDispatch)
          Object.defineProperty(started, key, { value: method.bind(started) });
        for (const key of ["store", "definitions", "cacheBinding", "runtime", "gate"] as const)
          Object.defineProperty(started, key, { writable: false, configurable: false });
        Object.preventExtensions(started);
        const assertReady = () => {
          if (!ownerReady || stoppedFrameworks.has(started)) throw unverifiableWriter();
        };
        witnessedFrameworks.set(started, async (route) => {
          assertReady();
          const verify = await store[ATTEST_VAULT_WRITER](route);
          const witness = () => {
            assertReady();
            verify();
          };
          witness();
          return witness;
        });
      }
      if (routed?.kind === "owner-bound") await routed.close();
      return framework;
    } catch (error) {
      try {
        if (framework) await framework.close();
        else {
          const failures: unknown[] = [];
          for (const cleanup of [() => provider?.close(), () => store.close()]) {
            try {
              await cleanup();
            } catch (failure) {
              failures.push(failure);
            }
          }
          if (failures.length)
            throw new AggregateError(failures, "Framework resource cleanup failed.");
        }
      } catch (cleanupError) {
        throw new AggregateError(
          [error, cleanupError],
          "Framework startup and resource cleanup failed.",
          { cause: error },
        );
      }
      throw error;
    } finally {
      if (routed?.kind === "owner-bound") await routed.close().catch(() => undefined);
    }
  }

  /** Resolves with the startup reconciliation report, or rejects with its failure. */
  waitForStartup(): Promise<SyncReport> {
    return this.startupReconciliation;
  }

  private ensureOpen(): void {
    if (this.closing || this.closed)
      throw new FrameworkError("CLOSED", "The object framework is closing or closed.");
  }

  private run<A>(
    work: (signal: AbortSignal) => Promise<A>,
    signal?: AbortSignal,
    locked = false,
  ): Promise<A> {
    this.ensureOpen();
    const combined = signal
      ? AbortSignal.any([signal, this.lifecycle.signal])
      : this.lifecycle.signal;
    const effect = Effect.tryPromise({
      try: async () => {
        await this.cacheBinding.verify();
        if (locked) await this.store.verifyLegacyCache();
        const result = await work(combined);
        await this.cacheBinding.verify();
        return result;
      },
      catch: asFrameworkError,
    });
    // Await the actual filesystem promise before releasing a permit, even when a request is interrupted.
    const program = (locked ? this.gate.withPermit(effect) : effect).pipe(Effect.uninterruptible);
    const operation = this.runtime.runPromiseExit(program, { signal: combined }).then((exit) => {
      if (Exit.isFailure(exit)) throw Cause.squash(exit.cause);
      return exit.value;
    });
    return this.trackOperation(operation);
  }

  private trackOperation<A>(operation: Promise<A>): Promise<A> {
    this.inFlight.add(operation);
    void operation.then(
      () => this.inFlight.delete(operation),
      () => this.inFlight.delete(operation),
    );
    return operation;
  }

  private async commit<A>(work: () => Promise<A>, signal: AbortSignal): Promise<A> {
    const effect = this.gate
      .withPermit(
        Effect.tryPromise({
          try: async () => {
            await this.cacheBinding.verify();
            await this.store.verifyLegacyCache();
            return work();
          },
          catch: asFrameworkError,
        }),
      )
      .pipe(Effect.uninterruptible);
    const exit = await this.runtime.runPromiseExit(effect, { signal });
    if (Exit.isFailure(exit)) throw Cause.squash(exit.cause);
    return exit.value;
  }

  private reportError(error: unknown): void {
    this.lastError = asFrameworkError(error);
    try {
      this.onError(this.lastError);
    } catch {
      /* Host logging must not change source-of-truth behavior. */
    }
  }

  onEvent(listener: (event: FrameworkEvent) => void): () => void {
    this.ensureOpen();
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(event: FrameworkEvent): void {
    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch (error) {
        this.reportError(error);
      }
    }
  }

  requestResync(): void {
    if (this.closing || this.closed) return;
    this.synchronization.requestResync();
  }

  private indexMutation(document: SourceDocument): void {
    try {
      this.cacheBinding.verifySync();
      if (isObjectHidden(document.object)) this.index.removeKeys([document.key]);
      else this.index.upsertDocument(document);
    } catch (error) {
      this.reportError(error);
    }
    this.requestResync();
  }

  create(type: string, object: unknown, body = "", signal?: AbortSignal): Promise<StoredObject> {
    object = normalizeIdentifiers(object);
    return this.run(
      async (inner) =>
        this.store.withProcessLock(async () => {
          if (
            object &&
            typeof object === "object" &&
            "id" in object &&
            typeof object.id === "string"
          )
            await recoverPendingMutation(this.store, type, object.id, inner);
          const document = await this.store.create(type, object, body, inner);
          this.indexMutation(document);
          this.emit({ kind: "object_created", source: "tool", type, id: document.object.id });
          return publicObject(document);
        }, inner),
      signal,
      true,
    );
  }

  get(type: string, id: string, signal?: AbortSignal): Promise<ReadObject> {
    id = id.toLowerCase();
    return this.run(async (inner) => {
      const { scan, excludedKeys } = projectObjectVisibility(await this.store.scan(type, inner));
      const key = objectKey(type, id);
      if (excludedKeys.has(key) && !scan.conflictedKeys.includes(key))
        throw new FrameworkError("NOT_FOUND", `No ${type} object with id ${JSON.stringify(id)}.`);
      return publicObject(getScannedObject(scan, type, id));
    }, signal);
  }

  observeSearchSources(type: string, signal?: AbortSignal): Promise<SearchSourceObservation> {
    return this.run(async (inner) => {
      const scan = await this.store.scan(type, inner);
      inner.throwIfAborted();
      return searchSourceObservation(type, scan);
    }, signal);
  }

  update(
    type: string,
    id: string,
    object: unknown,
    body: string,
    expectedChecksum: string,
    signal?: AbortSignal,
  ): Promise<StoredObject> {
    id = id.toLowerCase();
    object = normalizeIdentifiers(object);
    return this.run(
      async (inner) =>
        this.store.withProcessLock(async () => {
          await recoverPendingMutation(this.store, type, id, inner);
          const document = await this.store.update(type, id, object, body, expectedChecksum, inner);
          this.indexMutation(document);
          this.emit({ kind: "object_updated", source: "tool", type, id });
          return publicObject(document);
        }, inner),
      signal,
      true,
    );
  }

  delete(
    type: string,
    id: string,
    expectedChecksum: string,
    signal?: AbortSignal,
  ): Promise<{ type: string; id: string; deleted: true }> {
    id = id.toLowerCase();
    return this.run(
      async (inner) =>
        this.store.withProcessLock(async () => {
          await recoverPendingMutation(this.store, type, id, inner);
          await this.store.delete(type, id, expectedChecksum, inner);
          try {
            this.cacheBinding.verifySync();
            this.index.removeKeys([objectKey(type, id)]);
          } catch (error) {
            this.reportError(error);
          }
          this.requestResync();
          this.emit({ kind: "object_deleted", source: "tool", type, id });
          return { type, id, deleted: true as const };
        }, inner),
      signal,
      true,
    );
  }

  mutate(request: ObjectMutationRequest, signal?: AbortSignal): Promise<ObjectMutationResult> {
    const original = request;
    request = {
      ...original,
      id: original.id.toLowerCase(),
      change: async (current) => {
        const change = await original.change(current);
        return "delete" in change
          ? change
          : { ...change, object: normalizeIdentifiers(change.object) };
      },
    };
    return this.run(
      async (inner) =>
        this.store.withProcessLock(async () => {
          let mutationKind: "object_created" | "object_updated" | "object_deleted" | undefined;
          let leavesPreparedSuccessor = false;
          const result = await executeMutation(
            this.store,
            request,
            inner,
            this.mutationObserver,
            (kind) => {
              mutationKind = kind;
            },
            () => {
              leavesPreparedSuccessor = true;
            },
          );
          // This replay deliberately leaves the successor untouched, including by maintenance.
          if (leavesPreparedSuccessor) return result;
          await pruneMutationJournal(this.store, this.journalRetention, request.requestId).catch(
            (error: unknown) => this.reportError(error),
          );
          // A replay returns its historical receipt, but the derived index must reflect today's source.
          try {
            const document = await this.store.get(request.type, request.id, inner);
            if (!document.partial) this.indexMutation(document);
          } catch (error) {
            // The source publication and its receipt are already durable. A later
            // source conflict must invalidate the projection, not suppress that receipt.
            if (!(error instanceof FrameworkError) || error.code !== "NOT_FOUND")
              this.reportError(error);
            try {
              this.cacheBinding.verifySync();
              this.index.removeKeys([objectKey(request.type, request.id)]);
            } catch (indexError) {
              this.reportError(indexError);
            }
          }
          this.requestResync();
          if (mutationKind) {
            // Keep existing delete subscribers working when the stored revision is a tombstone.
            const kind =
              mutationKind === "object_updated" &&
              !("deleted" in result.result) &&
              result.result.object.deletedAt instanceof Date
                ? "object_deleted"
                : mutationKind;
            this.emit({ kind, source: "tool", type: request.type, id: request.id });
          }
          return result;
        }, inner),
      signal,
      true,
    );
  }

  get getWriteReceipt(): ObjectWriteReceiptReader | undefined {
    if (!this.writeReceiptScope) return undefined;
    return this.readWriteReceipt;
  }

  private readonly readWriteReceipt: ObjectWriteReceiptReader = (request, signal) => {
    this.ensureOpen();
    const combined = signal
      ? AbortSignal.any([signal, this.lifecycle.signal])
      : this.lifecycle.signal;
    return this.trackOperation(readMutationReceipt(this.store, request, combined));
  };

  list(
    type: string,
    options: ObjectListOptions = {},
    signal?: AbortSignal,
  ): Promise<ObjectListResult> {
    return this.run((inner) => {
      this.registry.get(type);
      return this.sourceLists.list(
        type,
        options,
        (readSignal) => this.store.scan(type, readSignal),
        inner,
      );
    }, signal);
  }

  /**
   * Answers a question about the relation graph: which objects a change reaches, and
   * which objects justify a change. The graph is read from the Markdown sources, so the
   * answer reflects the vault as it is on disk rather than the derived search index.
   */
  relations(request: RelationsRequest, signal?: AbortSignal): Promise<RelationsResponse> {
    return this.relationsFacade.relations(request, signal);
  }

  sourceGraph(signal?: AbortSignal, types?: readonly string[]): Promise<SourceGraphSnapshot> {
    return this.run(async (inner) => {
      inner.throwIfAborted();
      const scan = await this.store.scan(types, inner);
      return projectSourceGraph(scan, this.definitions, inner);
    }, signal);
  }

  resync(signal?: AbortSignal): Promise<SyncReport> {
    this.ensureOpen();
    return this.synchronization.resync(signal);
  }

  /**
   * Ensures the embedding provider can serve embeddings, fetching a missing model snapshot when the
   * configuration permits it. A failure is recorded as the last error and rethrown, so the host can
   * decide whether to keep serving the full-text path.
   */
  async prepareEmbeddings(signal?: AbortSignal): Promise<void> {
    this.ensureOpen();
    if (!this.provider) return;
    try {
      await this.provider.prepare?.(signal);
    } catch (error) {
      this.reportError(error);
      throw error;
    }
  }

  private async reconcile(signal: AbortSignal): Promise<SyncReport> {
    const snapshot = await this.commit(
      async () =>
        this.store.withProcessLock(async () => {
          await recoverPendingMutations(this.store, signal);
          await pruneMutationJournal(this.store, this.journalRetention).catch((error: unknown) =>
            this.reportError(error),
          );
          const sourceScan = await this.store.scan(undefined, signal);
          const { scan, excludedKeys } = projectObjectVisibility(sourceScan);
          this.cacheBinding.verifySync();
          const result = reconcileSnapshot(
            {
              entries: scan.documents,
              complete:
                scan.complete &&
                (this.reconciliation === "maintenance" || scan.issues.length === 0),
              invalidated: [...sourceScan.conflictedKeys, ...excludedKeys],
            },
            {
              key: (document) => document.key,
              upsert: (document) => this.index.upsertDocument(document),
              removeMissing: (keys) => this.index.removeMissing(keys),
              // A confirmed conflict is evidence of invalidity even when the scan is incomplete.
              invalidate: (keys) => this.index.removeKeys(keys),
            },
          );
          const documents: ReadDocument[] = [];
          const issues: SyncIssue[] = [...scan.issues];
          for (const document of scan.documents) {
            if (this.reconciliation === "projection") {
              documents.push(document);
              continue;
            }
            if (document.partial) {
              // Partial documents are not renamed or rewritten during resync.
              documents.push(document);
              continue;
            }
            const basename = `${document.object.id}.md`;
            if (path.posix.basename(document.path) === basename) {
              documents.push(document);
              continue;
            }
            try {
              const outcome = await this.store.files.renameBasename(
                document.path,
                basename,
                document.checksum,
                signal,
              );
              if (outcome === "equivalent") {
                documents.push(document);
                continue;
              }
              const renamed = {
                ...document,
                path: path.posix.join(path.posix.dirname(document.path), basename),
              };
              this.cacheBinding.verifySync();
              this.index.upsertDocument(renamed);
              documents.push(renamed);
            } catch (error) {
              signal.throwIfAborted();
              this.cacheBinding.verifySync();
              this.index.removeKeys([document.key]);
              issues.push({
                path: document.path,
                code:
                  (error as { code?: unknown } | null)?.code === "EEXIST"
                    ? "RENAME_CONFLICT"
                    : "RENAME",
                message: error instanceof Error ? error.message : String(error),
              });
            }
          }
          return { scan: { ...scan, documents, issues }, ...result };
        }, signal),
      signal,
    );
    const issues: SyncIssue[] = [...snapshot.scan.issues];
    const provider = this.provider;
    const fingerprint = this.fingerprint;
    this.cacheBinding.verifySync();
    const pending: ReadDocument[] = [];
    if (this.reconciliation === "maintenance" && provider && fingerprint) {
      const limit = this.config.sync.maxEmbeddingDocumentsPerRefresh ?? Infinity;
      // Keep the source scan order and reserve each attempt before starting any workers.
      for (const document of snapshot.scan.documents) {
        if (!this.index.needsEmbeddings(document.key, document.checksum, fingerprint)) continue;
        pending.push(document);
        if (pending.length === limit) break;
      }
    }
    let cursor = 0;
    const workers = Array.from(
      { length: Math.min(this.config.sync.concurrency, pending.length) },
      async () => {
        if (!provider || !fingerprint) return;
        while (cursor < pending.length) {
          signal.throwIfAborted();
          const document = pending[cursor++];
          if (!document) break;
          try {
            const chunks = await embedDocument(
              provider,
              document.raw,
              this.config.chunking,
              signal,
            );
            await this.commit(async () => {
              signal.throwIfAborted();
              let raw: string;
              try {
                raw = await this.store.readRaw(document.path, signal);
              } catch (error) {
                signal.throwIfAborted();
                if ((error as { code?: unknown } | null)?.code !== "ENOENT") throw error;
                this.requestResync();
                return;
              }
              if (checksum(raw) !== document.checksum) {
                this.requestResync();
                return;
              }
              this.cacheBinding.verifySync();
              this.index.replaceEmbeddings(document.key, document.checksum, fingerprint, chunks);
            }, signal);
          } catch (error) {
            signal.throwIfAborted();
            issues.push({
              path: document.path,
              code: "EMBEDDING",
              message: error instanceof Error ? error.message : String(error),
            });
          }
        }
      },
    );
    const settled = await Promise.allSettled(workers);
    const failed = settled.find((result) => result.status === "rejected");
    if (failed?.status === "rejected") throw failed.reason;
    issues.sort((a, b) => a.path.localeCompare(b.path) || a.code.localeCompare(b.code));
    this.cacheBinding.verifySync();
    this.index.setIssues(issues);
    const { generation, pendingEmbeddings } = this.index.status(fingerprint);
    const report: SyncReport = {
      scanned: snapshot.scan.scanned,
      indexed: snapshot.indexed,
      unchanged: snapshot.unchanged,
      deleted: snapshot.deleted,
      issues,
      generation,
      ...(fingerprint === undefined ? {} : { pendingEmbeddings }),
    };
    return report;
  }

  search(
    request: SearchRequest,
    signal?: AbortSignal,
    fieldFilters?: readonly SearchFieldFilter[],
  ): Promise<SearchResponse> {
    return this.run(async (inner) => {
      if (typeof request.query !== "string" || !request.query.trim())
        throw new FrameworkError("VALIDATION", "Search query must be nonempty.");
      if (request.types) for (const type of request.types) this.registry.get(type);
      const mode = request.mode ?? (this.provider ? "hybrid" : "fulltext");
      if (!["fulltext", "semantic", "hybrid"].includes(mode))
        throw new FrameworkError("VALIDATION", "Unknown search mode.");
      const topN = request.topN ?? this.config.search.defaultTopN;
      if (!Number.isSafeInteger(topN) || topN < 1 || topN > this.config.search.maxTopN)
        throw new FrameworkError(
          "VALIDATION",
          `topN must be an integer from 1 to ${this.config.search.maxTopN}.`,
        );
      const filters = normalizeSearchFieldFilters(fieldFilters);
      const receipt = filters.length === 0 ? {} : { fieldFiltersApplied: true as const };
      if (request.types?.length === 0)
        return {
          mode,
          hits: [],
          indexGeneration: this.index.status(this.fingerprint).generation,
          ...receipt,
        };
      let vector: Float32Array | undefined;
      if (mode !== "fulltext") {
        if (!this.provider)
          throw new FrameworkError(
            "EMBEDDINGS_DISABLED",
            "Configure ONNX or OpenAI embeddings to use semantic search.",
          );
        try {
          [vector] = await this.provider.embed([request.query], "query", inner);
        } catch (error) {
          throw new FrameworkError(
            "EMBEDDINGS_UNAVAILABLE",
            `Embedding provider failed: ${error instanceof Error ? error.message : String(error)}. Search with mode "fulltext" to query without embeddings.`,
            {},
            { cause: error },
          );
        }
      }
      inner.throwIfAborted();
      this.cacheBinding.verifySync();
      const response = this.index.search(
        { ...request, mode, topN },
        vector,
        this.fingerprint,
        filters,
      );
      const valid: SearchHit[] = [];
      for (const hit of response.hits) {
        inner.throwIfAborted();
        try {
          const raw = await this.store.readRaw(hit.path, inner);
          if (checksum(raw) !== hit.checksum) {
            this.requestResync();
            continue;
          }
          const document = this.store.parse(hit.type, hit.path, raw);
          if (document.object.id !== hit.id || isObjectHidden(document.object)) {
            this.requestResync();
            continue;
          }
          valid.push(
            document.partial
              ? {
                  ...hit,
                  partial: true,
                  object: document.object,
                  identity: document.identity,
                  issues: document.issues,
                }
              : hit,
          );
        } catch {
          inner.throwIfAborted();
          this.requestResync();
        }
      }
      return { ...response, ...receipt, hits: valid };
    }, signal);
  }

  status(): Record<string, unknown> {
    this.ensureOpen();
    this.cacheBinding.verifySync();
    const index = this.index.status(this.fingerprint);
    return {
      ...index,
      ...summarizeIssues(index.issues),
      root: this.config.root,
      registeredTypes: this.definitions.map((definition) => definition.name),
      syncing: this.startupPending || this.synchronization.syncing,
      dirty: this.synchronization.dirty || (this.startupPending && !this.synchronization.syncing),
      embeddings: {
        provider: this.config.embeddings.provider,
        fingerprint: this.fingerprint ?? null,
        dimensions: this.provider?.dimensions ?? null,
      },
      lastSync: this.lastSync ? summarizeSyncReport(this.lastSync) : null,
      lastError: this.lastError
        ? { code: this.lastError.code, message: this.lastError.message }
        : null,
    };
  }

  close(): Promise<void> {
    if (witnessedFrameworks.has(this)) stoppedFrameworks.add(this);
    if (this.closePromise) return this.closePromise;
    this.closing = true;
    this.lifecycle.abort(new FrameworkError("CLOSED", "Framework is shutting down."));
    this.closePromise = (async () => {
      const errors: unknown[] = [];
      const dispose = async (work: () => unknown | Promise<unknown>) => {
        try {
          await work();
        } catch (error) {
          errors.push(error);
        }
      };
      await dispose(() => this.synchronization.shutdown());
      await Promise.allSettled([...this.inFlight]);
      this.sourceLists.clear();
      await dispose(() => this.runtime.dispose());
      await dispose(() => this.provider?.close());
      await dispose(() => this.store.close());
      await dispose(() => this.index.close());
      this.listeners.clear();
      this.closed = true;
      if (errors.length) throw new AggregateError(errors, "Framework resource cleanup failed.");
    })();
    return this.closePromise;
  }
}

const ownerDispatch = [
  "create",
  "update",
  "delete",
  "mutate",
  "resync",
  "reconcile",
  "requestResync",
  "run",
  "ensureOpen",
  "commit",
  "close",
].map((key) => {
  const descriptor = Object.getOwnPropertyDescriptor(ObjectFramework.prototype, key);
  if (typeof descriptor?.value !== "function") throw unverifiableWriter();
  return [key, descriptor.value] as const;
});

export const createFramework = (options: CreateFrameworkOptions): Promise<ObjectFramework> =>
  ObjectFramework.create(options);

/** Internal composition for the coordinated cutover; public startup remains legacy. */
export const createOwnerBoundFramework = (
  options: CreateFrameworkOptions,
  admission?: OwnerBoundVaultAdmission,
): Promise<ObjectFramework> => ObjectFramework[OWNER_BOUND_STORAGE](options, admission);

/** Internal: a selected legacy proof transfers to the store; a bound proof remains caller-owned. */
export async function createFrameworkWithAdmission(
  options: CreateFrameworkOptions,
  admission: VaultAdmission,
): Promise<ObjectFramework> {
  try {
    return await ObjectFramework[VAULT_ADMISSION](options, admission);
  } catch (error) {
    if (admission.kind !== "owner-bound") await admission.close();
    throw error;
  }
}
