import { randomUUID } from "node:crypto";
import { Schema } from "effect";
import { APPLICATION_CONFIG_SECTIONS } from "../config.ts";
import { FrameworkError } from "../lib/errors.ts";
import { FileStore, type ScanResult } from "../lib/filesystem.ts";
import {
  createFramework,
  createOwnerBoundFramework,
  normalizeIdentifiers,
} from "../lib/framework.ts";
import {
  DEFAULT_REPAIR_OPTIONS,
  parseJson,
  type RepairOptions,
  type RepairResult,
} from "../lib/json-repair/index.ts";
import type { ObjectMutationChange } from "../lib/mutation-types.ts";
import { ObjectRegistry } from "../lib/registry.ts";
import { attestOwnerBoundFacade } from "../lib/resilient-runtime.ts";
import { searchSourceObservation } from "../lib/search-source-verification.ts";
import { publicObject } from "../lib/source-access/result.ts";
import { projectSourceGraph as projectScan } from "../lib/source-graph.ts";
import { ownerCoordinatorOptions } from "../lib/storage-initialization.ts";
import type {
  BaseObject,
  FrameworkConfig,
  ObjectDefinition,
  ObjectFacade,
  ReadObject,
  SourceGraphSnapshot,
  SyncIssue,
} from "../lib/types.ts";
import { OWNER_BOUND_STORAGE } from "../lib/vault/owner-storage.ts";
import {
  createPlanningNode as createNativePlanningNode,
  type PlanningNodeCreationGuard,
  type PlanningRelationsWriteGuard,
  updatePlanningRelations as updateNativePlanningRelations,
} from "../subsystems/progress/mutations.ts";
import {
  createTask as createNativeTask,
  type TaskCreationGuard,
} from "../subsystems/progress/queue/mutations.ts";
import type { TaskCreateRequest } from "../subsystems/progress/queue/requests.ts";
import type {
  PlanningNodeCreateRequest,
  PlanningRelationsUpdateRequest,
} from "../subsystems/progress/requests.ts";
import { guardSourceIntentChange } from "../subsystems/workflows/intent-mutations.ts";
import {
  type ModeledIntentReader,
  registerModeledIntentReader,
} from "../subsystems/workflows/intent-target-reader.ts";
import { guardWorkflowMutation, withWorkflowGuards } from "../subsystems/workflows/mutations.ts";
import { supportsObjectLifecycle } from "../subsystems/workflows/object-lifecycle.ts";
import {
  getWorkflowProfile,
  registerWorkflowHostContext,
} from "../subsystems/workflows/workflow-profiles.ts";
import { createNativeSourceCatalog } from "./source-catalog.ts";

interface SourceRecordsObservation {
  readonly objects: readonly ReadObject[];
  readonly complete: boolean;
  readonly issues: readonly SyncIssue[];
}

export interface SourceObservation extends SourceRecordsObservation {
  readonly graph: SourceGraphSnapshot;
}

function sourceRecords(scan: ScanResult): SourceRecordsObservation {
  return {
    objects: [...scan.documents, ...(scan.conflictedDocuments ?? [])].map(publicObject),
    complete: scan.complete,
    issues: scan.issues,
  };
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

export async function repairRegisteredSource(
  registry: ObjectRegistry,
  request: {
    readonly type: string;
    readonly input: string | object;
    readonly options?: RepairOptions;
    readonly prepare?: (value: unknown) => unknown | Promise<unknown>;
  },
): Promise<RepairResult> {
  const { type, input, options, prepare } = request;
  let value: string | object = input;
  let prefix: RepairResult["repairs"] = [];
  if (prepare) {
    const parsed = await parseJson(input, Schema.Unknown, options);
    if (!parsed.success)
      return { success: false, value: null, errors: parsed.errors, repairs: parsed.repairs };
    prefix = parsed.repairs;
    try {
      value = (await prepare(parsed.data)) as string | object;
    } catch (error) {
      if (!(error instanceof FrameworkError)) throw error;
      return {
        success: false,
        value: null,
        errors: [{ path: "", code: error.code, message: error.message }],
        repairs: prefix,
      };
    }
  }
  const remaining = (options?.maxRepairs ?? DEFAULT_REPAIR_OPTIONS.maxRepairs) - prefix.length;
  const parsed = await parseJson(
    value,
    registry.get(type).schema,
    prefix.length
      ? {
          ...options,
          maxRepairs: Math.max(1, remaining),
          ...(remaining <= 0 ? { enabled: false } : {}),
        }
      : options,
  );
  const repairs = [...prefix, ...parsed.repairs];
  if (!parsed.success && remaining <= 0)
    return {
      success: false,
      value: null,
      repairs,
      errors: [
        {
          path: "",
          code: "RESOURCE_LIMIT",
          message: "Input needs more repairs than the configured limit.",
        },
      ],
    };
  if (!parsed.success) return { success: false, value: null, errors: parsed.errors, repairs };
  try {
    const value = registry.encode(type, parsed.data);
    return { success: true, value, errors: [], repairs };
  } catch (error) {
    return {
      success: false,
      value: null,
      repairs,
      errors: [
        {
          path: "",
          code: "SCHEMA_MISMATCH",
          message: error instanceof Error ? error.message : String(error),
        },
      ],
    };
  }
}

/** The source form authors content; the host owns its creation and update dates. */
function nativeSourceInput(
  value: unknown,
  current?: BaseObject,
  now = new Date(),
  json = false,
): unknown {
  if (!value || typeof value !== "object" || Array.isArray(value)) return value;
  const object = value as Record<string, unknown>;
  if (current && Object.hasOwn(object, "createdAt") && object.createdAt !== undefined) {
    const supplied =
      object.createdAt instanceof Date
        ? object.createdAt.getTime()
        : typeof object.createdAt === "string"
          ? Date.parse(object.createdAt)
          : NaN;
    if (supplied !== current.createdAt.getTime())
      throw new FrameworkError("IMMUTABLE_CREATED_AT", "A mutation cannot change createdAt.");
  }
  const createdAt = current?.createdAt ?? now;
  const retiredAt =
    object.retiredAt === undefined ? (current?.retiredAt ?? null) : object.retiredAt;
  return {
    ...object,
    createdAt: json ? createdAt.toISOString() : createdAt,
    updatedAt: json ? now.toISOString() : now,
    retiredAt: json && retiredAt instanceof Date ? retiredAt.toISOString() : retiredAt,
  };
}

type DiagramAdmission = Omit<DiagramSourceOptions, "definitions">;

const suppliedWitnesses = new WeakMap<ObjectFacade, WeakMap<FrameworkConfig, () => void>>();

function unavailableWriter(): FrameworkError {
  return new FrameworkError(
    "VAULT_WRITER_UNVERIFIABLE",
    "The supplied native facade cannot attest its effective vault owner.",
  );
}

function requireOwnerConfinement(options: DiagramAdmission): void {
  if (options.config.sync.confinement === "portable")
    throw new FrameworkError(
      "VAULT_PUBLICATION_REFUSED",
      "Owner-bound diagram sources require descriptor confinement.",
    );
}

/** Staged host preflight; does not start, transfer or publish through the supplied writer. */
export async function preflightOwnerBoundDiagramSource(options: DiagramAdmission): Promise<void> {
  if (!options[OWNER_BOUND_STORAGE]) return;
  requireOwnerConfinement(options);
  const { facade, config } = options;
  if (!facade) return;
  const requested = ownerCoordinatorOptions(config);
  const roots = requested.allowedSymlinkRoots?.slice();
  const verify = await attestOwnerBoundFacade(facade, {
    ...requested,
    ...(roots === undefined ? {} : { allowedSymlinkRoots: roots }),
  });
  const witness = () => {
    const current = ownerCoordinatorOptions(config);
    // This compares only the preflight request, not the writer or its cache.
    if (
      current.vaultPath !== requested.vaultPath ||
      current.assertedCoordinatorPath !== requested.assertedCoordinatorPath ||
      current.allowedSymlinkRoots?.length !== roots?.length ||
      roots?.some((root, index) => current.allowedSymlinkRoots?.[index] !== root)
    )
      throw unavailableWriter();
    verify();
  };
  witness();
  const witnesses = suppliedWitnesses.get(facade) ?? new WeakMap<FrameworkConfig, () => void>();
  witnesses.set(config, witness);
  suppliedWitnesses.set(facade, witnesses);
}

/** Synchronous repository gate, before mount/bootstrap effects. */
export function assertOwnerBoundDiagramSource(options: DiagramAdmission): void {
  if (!options[OWNER_BOUND_STORAGE]) return;
  requireOwnerConfinement(options);
  if (!options.facade) return;
  const witness = suppliedWitnesses.get(options.facade)?.get(options.config);
  if (!witness) throw unavailableWriter();
  witness();
}

export async function createDiagramSource(options: DiagramSourceOptions) {
  if (options[OWNER_BOUND_STORAGE]) {
    options = { ...options };
    await preflightOwnerBoundDiagramSource(options);
    assertOwnerBoundDiagramSource(options);
  }
  const openFramework = options[OWNER_BOUND_STORAGE] ? createOwnerBoundFramework : createFramework;
  const { config, projectRoot, definitions } = options;
  const mountedDefinitions = options.facade?.definitions ?? definitions;
  const catalog = createNativeSourceCatalog(mountedDefinitions);
  const registry = new ObjectRegistry(mountedDefinitions);
  const byType = new Map(catalog.definitions.map((definition) => [definition.name, definition]));
  const owned = options.facade === undefined;
  const facade = withWorkflowGuards(
    options.facade ??
      (await openFramework({
        config,
        definitions,
        reconciliation: "projection",
        passthroughSections: APPLICATION_CONFIG_SECTIONS,
      })),
  );
  if (options.readIntentTarget) registerModeledIntentReader(facade, options.readIntentTarget);
  if (owned)
    registerWorkflowHostContext(facade, { config, projectRoot, reconciliation: "projection" });
  const reader = new FileStore(registry, config, {
    access: "read-only",
  });
  const lifecycle = new AbortController();
  const scans = new Set<Promise<unknown>>();
  const unavailable = () =>
    new FrameworkError("CAPABILITY_UNAVAILABLE", "The native source writer is unavailable.");
  try {
    await reader.initialize();
  } catch (error) {
    await Promise.allSettled([reader.close(), ...(owned ? [facade.close()] : [])]);
    throw error;
  }
  const verifyWriter = () => {
    if (options[OWNER_BOUND_STORAGE] && options.facade) {
      lifecycle.signal.throwIfAborted();
      assertOwnerBoundDiagramSource(options);
    }
  };

  const observeSources = <Result>(
    types: readonly string[] | undefined,
    signal: AbortSignal | undefined,
    project: (scan: ScanResult, active: AbortSignal) => Result,
  ) => {
    lifecycle.signal.throwIfAborted();
    const active = signal ? AbortSignal.any([lifecycle.signal, signal]) : lifecycle.signal;
    const promise = reader.scan(types, active).then((scan) => {
      active.throwIfAborted();
      return project(scan, active);
    });
    scans.add(promise);
    void promise.then(
      () => scans.delete(promise),
      () => scans.delete(promise),
    );
    return promise;
  };
  const sourceObservation = (types?: readonly string[], signal?: AbortSignal) =>
    observeSources(types, signal, (scan, active) => ({
      ...sourceRecords(scan),
      graph: projectScan(scan, facade.definitions, active),
    }));
  let closing: Promise<void> | undefined;
  let transactionStore: FileStore | undefined;
  let openingTransactionStore: Promise<FileStore> | undefined;
  const writableStore = () => {
    if (options[OWNER_BOUND_STORAGE])
      throw new FrameworkError(
        "VAULT_PUBLICATION_REFUSED",
        "Joint owner-bound writes require an admitted diagram journal.",
      );
    if (getWorkflowProfile(facade) === "strict-read-only")
      throw new FrameworkError("READ_ONLY", "This host profile permits reading only.");
    openingTransactionStore ??= (async () => {
      const store = new FileStore(registry, config);
      try {
        await store.initialize();
        transactionStore = store;
        return store;
      } catch (error) {
        await store.close();
        openingTransactionStore = undefined;
        throw error;
      }
    })();
    return openingTransactionStore;
  };
  const prepare = (type: string, value: unknown, current?: BaseObject) => {
    const now = new Date();
    const candidate = nativeSourceInput(value, current, now);
    try {
      // In-process callers use decoded Dates; HTTP callers use the JSON codec.
      return registry.decode(type, candidate);
    } catch (error) {
      if (!(error instanceof FrameworkError) || error.code !== "VALIDATION_ERROR") throw error;
      return registry.decode(type, nativeSourceInput(value, current, now, true));
    }
  };
  const previewCurrent = async (type: string, value: unknown): Promise<BaseObject | undefined> => {
    const id =
      value && typeof value === "object" && !Array.isArray(value) && Object.hasOwn(value, "id")
        ? Reflect.get(value, "id")
        : undefined;
    if (typeof id !== "string") return;
    try {
      const current = await facade.get(type, id.toLowerCase());
      return current.partial ? undefined : current.object;
    } catch (error) {
      if (!(error instanceof FrameworkError) || error.code !== "NOT_FOUND") throw error;
    }
  };
  return {
    config,
    definitions: facade.definitions,
    catalog,
    definition: (type: string) => byType.get(type),
    encode: (type: string, value: unknown) => registry.encode(type, value),
    decode: (type: string, value: unknown) => registry.decode(type, value),
    prepare,
    preview: async (type: string, value: unknown) =>
      prepare(type, value, await previewCurrent(type, value)),
    /** A no-write projection input, not a native receipt. The guarded writer remains authoritative. */
    candidate(type: string, value: unknown, body: string, existingPath?: string) {
      const { object, raw } = reader.serialize(type, normalizeIdentifiers(value), body);
      return {
        type,
        object,
        body,
        raw,
        path: existingPath ?? `${registry.get(type).directory}/${object.id}.md`,
      };
    },
    supportsLifecycle: (type: string) => supportsObjectLifecycle(registry.get(type)),
    repair: (type: string, input: string | object) =>
      repairRegisteredSource(registry, {
        type,
        input,
        prepare: async (value) =>
          nativeSourceInput(value, await previewCurrent(type, value), new Date(), true),
      }),
    sourceObservation,
    sourceRecords: (types?: readonly string[], signal?: AbortSignal) =>
      observeSources(types, signal, sourceRecords),
    observeSearchSources: (type: string, signal?: AbortSignal) =>
      observeSources([type], signal, (scan) => searchSourceObservation(type, scan)),
    async sourceGraph(signal?: AbortSignal, types?: readonly string[]) {
      return (await sourceObservation(types, signal)).graph;
    },
    get: facade.get.bind(facade),
    assertWritable() {
      verifyWriter();
      if (getWorkflowProfile(facade) === "strict-read-only")
        throw new FrameworkError("READ_ONLY", "This host profile permits reading only.");
    },
    /** Joint source transactions share the native writer's cross-process lease. */
    async withMutationLock<T>(work: () => Promise<T>): Promise<T> {
      lifecycle.signal.throwIfAborted();
      return (await writableStore()).withProcessLock(work, lifecycle.signal);
    },
    /** Reuse native lifecycle, claim, task and append-only guards before journal publication. */
    async guardChange(
      type: string,
      id: string,
      expectedChecksum: string,
      change: ObjectMutationChange,
      now: Date,
    ) {
      const current = await facade.get(type, id, lifecycle.signal);
      if (current.partial)
        throw new FrameworkError("SOURCE_CONFLICT", "Repair the partial source before merging it.");
      if (current.checksum !== expectedChecksum)
        throw new FrameworkError(
          "CHECKSUM_CONFLICT",
          "A native source changed after the merge was reviewed.",
        );
      return guardWorkflowMutation(
        facade,
        {
          type,
          id,
          expectedChecksum,
          requestId: "prepared-object-merge",
          payload: { operation: "object-merge" },
          change: async () =>
            "delete" in change
              ? change
              : {
                  ...change,
                  object: await guardSourceIntentChange(
                    facade,
                    type,
                    current,
                    change.object,
                    lifecycle.signal,
                  ),
                },
        },
        current,
        lifecycle.signal,
        now,
      );
    },
    async create(type: string, object: unknown, body?: string, signal?: AbortSignal) {
      verifyWriter();
      const candidate = prepare(type, object);
      if (type !== "work_item" || !Object.hasOwn(candidate, "intentRefs"))
        return facade.create(type, candidate, body, signal);
      if (!facade.mutate) throw unavailable();
      const { result } = await facade.mutate(
        {
          type,
          id: candidate.id,
          expectedChecksum: null,
          requestId: `diagram-create-${randomUUID()}`,
          payload: { object: candidate, body: body ?? "" },
          change: async (current) => {
            if (current)
              throw new FrameworkError("ALREADY_EXISTS", "The source object already exists.");
            return {
              object: await guardSourceIntentChange(facade, type, null, candidate, signal),
              body: body ?? "",
            };
          },
        },
        signal,
      );
      if ("deleted" in result) throw new FrameworkError("INTERNAL", "Unexpected deletion receipt.");
      return result;
    },
    createTask: (request: TaskCreateRequest, beforeCreate?: TaskCreationGuard) => {
      verifyWriter();
      return createNativeTask(facade, request, undefined, beforeCreate);
    },
    createPlanningNode: (
      request: PlanningNodeCreateRequest,
      beforeCreate?: PlanningNodeCreationGuard,
    ) => {
      verifyWriter();
      return createNativePlanningNode(facade, request, undefined, beforeCreate);
    },
    updatePlanningRelations: (
      request: PlanningRelationsUpdateRequest,
      beforeWrite?: PlanningRelationsWriteGuard,
    ) => {
      verifyWriter();
      return updateNativePlanningRelations(facade, request, undefined, beforeWrite);
    },
    async replace(request: {
      readonly type: string;
      readonly id: string;
      readonly object: unknown;
      readonly body: string;
      readonly expectedChecksum: string;
    }) {
      verifyWriter();
      // The explicit protocol guard applies even when the native CLI's legacy CRUD is unguarded.
      const { type, id, object, body, expectedChecksum } = request;
      if (!facade.mutate) throw unavailable();
      const { result } = await facade.mutate({
        type,
        id,
        expectedChecksum,
        requestId: `diagram-replace-${randomUUID()}`,
        payload: { object, body },
        async change(current) {
          if (!current) throw new FrameworkError("NOT_FOUND", "The source object does not exist.");
          return {
            object: await guardSourceIntentChange(
              facade,
              type,
              current,
              prepare(type, object, current.object),
              lifecycle.signal,
            ),
            body,
          };
        },
      });
      if ("deleted" in result) throw new FrameworkError("INTERNAL", "Unexpected deletion receipt.");
      return result;
    },
    async delete(type: string, id: string, expectedChecksum: string) {
      verifyWriter();
      if (!facade.mutate) throw unavailable();
      await facade.mutate({
        type,
        id,
        expectedChecksum,
        requestId: `diagram-delete-${randomUUID()}`,
        payload: { operation: "diagram-delete" },
        change: () => ({ delete: true }),
      });
    },
    search: facade.search.bind(facade),
    resync:
      options[OWNER_BOUND_STORAGE] && options.facade
        ? async (signal?: AbortSignal) => {
            verifyWriter();
            return facade.resync(signal);
          }
        : facade.resync.bind(facade),
    status: facade.status.bind(facade),
    close() {
      closing ??= (async () => {
        lifecycle.abort(new FrameworkError("CLOSED", "The diagram source is closed."));
        await Promise.allSettled([...scans]);
        try {
          await reader.close();
          await transactionStore?.close();
        } finally {
          if (owned) await facade.close();
        }
      })();
      return closing;
    },
  };
}

export type DiagramSource = Awaited<ReturnType<typeof createDiagramSource>>;
