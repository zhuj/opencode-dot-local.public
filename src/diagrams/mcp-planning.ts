import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import * as fs from "node:fs/promises";
import path from "node:path";
import { Schema } from "effect";
import { stringify as yamlStringify } from "yaml";
import { FileStore } from "../lib/filesystem.ts";
import type { FrameworkConfig } from "../lib/types.ts";
import { ConfinedFilesystem } from "../lib/vault/confined-filesystem.ts";
import { LEGACY_VAULT_EFFECTS } from "../lib/vault/owner-admission.ts";
import type { VaultPublicationLease } from "../lib/vault/owner-coordinator.ts";
import {
  classifyObjectSourcePath,
  isSharedSemanticSourcePath,
} from "../subsystems/domain-objects/storage.ts";
import {
  applyDiagramConversions,
  type DiagramConversionCreatedSource,
  type DiagramConversionHost,
  diagramArtifactPreimage,
  diagramPrimarySystemId,
  previewDiagramConversions,
} from "../subsystems/progress/convert.ts";
import { createConversionCoordinationLock } from "../subsystems/progress/convert-native.ts";
import {
  withOwnerBoundConversionLease,
  writeOwnerBoundConversion,
} from "../subsystems/progress/convert-native-lock.ts";
import { guardProgressDependencies } from "../subsystems/progress/dependencies.ts";
import { serializePlanningExport } from "../subsystems/progress/planning/export.ts";
import {
  buildPlanningExport,
  buildPlanningModel,
  PLANNING_NODE_KINDS,
  planningKind,
} from "../subsystems/progress/planning/model.ts";
import { createProgressRegistry } from "../subsystems/progress/registry.ts";
import type { PlanningRelationsUpdateRequest } from "../subsystems/progress/requests.ts";
import { DomainError, type ModelDocument, type Operation, type Profile } from "./contracts.js";
import { STORAGE_CONFIG_FILE, sourceText, withinStorage } from "./dot-local/config.js";
import { advanceDoctorManifest, readDoctorSnapshot } from "./dot-local/doctor-plan.js";
import { DotLocalRepository } from "./dot-local/repository.js";
import { hashSource, SOURCE_FILE_MAX_BYTES } from "./dot-local/source-files.js";
import {
  nativeDependencyDiscriminator,
  nativeDependencyLogicalDiscriminator,
  nativeEdgeId,
  nativeId,
} from "./dot-local/source-identities.js";
import type { StorageBackend } from "./dot-local/storage-contracts.js";
import type { DiagramToolContext } from "./mcp-context.ts";
import {
  diagnostics,
  expectedRevision,
  identifier,
  model,
  record,
  revision,
  revisionOf,
  snapshot,
  viewId,
} from "./mcp-schemas.ts";
import { ALL_VIEW_ID } from "./packs/view-types.js";
import * as operations from "./planning-operations.js";

const label = Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(256));
const scalar = Schema.Union([
  Schema.String.check(Schema.isMaxLength(4096)),
  Schema.Number,
  Schema.Boolean,
  Schema.Null,
]);
const properties = Schema.Record(identifier, scalar);
const date = Schema.String.check(Schema.isPattern(/^\d{4}-\d{2}-\d{2}$/));
const scopeFields = { ...model, scopeId: Schema.optionalKey(identifier) };
const writeFields = { ...model, ...expectedRevision };
const mutationOutput = Schema.Struct({ ...revision, snapshot });

type RawConversion = NonNullable<ReturnType<DotLocalRepository["conversionSourceOwner"]>> & {
  readonly storagePath: string;
  readonly ownerConfig: FrameworkConfig;
  readonly graphPath: string | undefined;
};

/** Planning is a graph projection over canonical task sources, never a second task store. */
export function registerPlanningTools({ register, diagram, readModel }: DiagramToolContext): void {
  async function readScope(modelId: string, scopeId?: string) {
    const current = await readModel(modelId);
    if (
      scopeId !== undefined &&
      planningKind(current.document.entities[scopeId], current.profile) !== "scope"
    )
      throw new DomainError(
        "PLANNING_SCOPE_NOT_FOUND",
        "The requested planning scope does not exist.",
        [],
        404,
      );
    return current;
  }
  async function mutate(
    args: { modelId: string; expectedRevision: number; expectedChecksum: string },
    build: (document: ModelDocument, profile: Profile) => Operation[],
  ) {
    const current = await readModel(args.modelId);
    if (
      current.document.revision !== args.expectedRevision ||
      current.snapshot.checksum !== args.expectedChecksum
    )
      throw new DomainError("CONFLICT", "Read the current model before retrying.", [], 409);
    const changes = build(current.document, current.profile);
    const result = changes.length
      ? await (await diagram()).apply(args.modelId, {
          expectedRevision: args.expectedRevision,
          expectedChecksum: args.expectedChecksum,
          operations: changes,
        })
      : current.snapshot;
    return { ...revisionOf(result), snapshot: result };
  }
  /**
   * Native relations write behind the link/decide tools. The model revision
   * guard runs first (409 on stale reads); the source checksum guard then
   * applies inside the native mutation. Replace-set semantics make retries
   * with a fresh requestId safe against duplication.
   */
  async function nativeRelationsWrite(
    args: { modelId: string; expectedRevision: number; expectedChecksum: string },
    build: (document: ModelDocument, profile: Profile) => operations.PlanningRelationsWrite,
  ) {
    const current = await readModel(args.modelId);
    if (
      current.document.revision !== args.expectedRevision ||
      current.snapshot.checksum !== args.expectedChecksum
    )
      throw new DomainError("CONFLICT", "Read the current model before retrying.", [], 409);
    const write = build(current.document, current.profile);
    const entity = Object.values(current.document.entities).find(
      (candidate) =>
        candidate.properties.sourceType === write.sourceType &&
        candidate.properties.sourceId === write.sourceId,
    );
    const sourceChecksum = entity?.properties.sourceChecksum;
    if (!entity || typeof sourceChecksum !== "string")
      throw new DomainError(
        "PLANNING_RELATIONS_UNAVAILABLE",
        "Native planning relations need a filesystem-backed source in this model.",
        [],
        409,
      );
    const backend = (await diagram()).repository as unknown as
      | Pick<StorageBackend, "updatePlanningRelations">
      | undefined;
    if (!backend?.updatePlanningRelations)
      throw new DomainError(
        "PLANNING_RELATIONS_UNAVAILABLE",
        "This storage has no native planning relations writer.",
        [],
        409,
      );
    const result = await backend.updatePlanningRelations(args.modelId, {
      requestId: `mcp-planning-relations-${randomUUID()}`,
      sourceType: write.sourceType as "work_item" | "planning_milestone" | "planning_sync_point",
      sourceId: write.sourceId,
      expectedChecksum: sourceChecksum,
      ...(write.dependencies === undefined
        ? {}
        : {
            dependencies: [
              ...write.dependencies,
            ] as unknown as PlanningRelationsUpdateRequest["dependencies"],
          }),
      ...(write.readinessInputs === undefined
        ? {}
        : {
            readinessInputs: [
              ...write.readinessInputs,
            ] as unknown as PlanningRelationsUpdateRequest["readinessInputs"],
          }),
    } as unknown as PlanningRelationsUpdateRequest);
    if (!result.snapshot)
      throw new DomainError("PROJECTION_BLOCKED", result.projection.message, [], 409);
    return { ...revisionOf(result.snapshot), snapshot: result.snapshot };
  }
  /**
   * Standalone diagram-conversion host (Phase 5): the diagram doctor is
   * source-only by design (no mounting, diagram-file backups only), so it
   * reports LEGACY_* findings and never writes native sources. Conversion
   * apply lives here, where the diagram service and the native backend
   * meet. The engine re-derives its plan from current sources on apply.
   */
  /**
   * C2: preimages for view placements (node/edge occurrences + hints) of
   * artifacts a conversion may delete or repoint, keyed
   * `${viewId}:${occurrenceId}` (hints append `:hint`). Preview captures
   * them; apply verifies them against the same fresh snapshot used to
   * build deletions. Unpreviewed placement state is never authorized by
   * a fresh checksum alone.
   */
  type PlacementDocument = {
    readonly views: Record<
      string,
      {
        readonly id: string;
        readonly nodes: Record<string, { readonly entityId: string }>;
        readonly edges: Record<string, { readonly relationshipId: string }>;
        readonly nodeHints?: Record<string, unknown>;
      }
    >;
    readonly allLayout?: {
      readonly nodes: Record<string, unknown>;
      readonly edges: Record<string, unknown>;
      readonly nodeHints?: Record<string, unknown>;
    };
  };

  function placementPreimagesOf(
    document: PlacementDocument,
    entityIds: ReadonlySet<string>,
    relationshipIds: ReadonlySet<string>,
  ): Record<string, string> {
    const preimages: Record<string, string> = {};
    for (const view of Object.values(document.views)) {
      for (const [occurrenceId, node] of Object.entries(view.nodes))
        if (entityIds.has(node.entityId)) {
          preimages[`${view.id}:${occurrenceId}`] = diagramArtifactPreimage(node);
          const hint = view.nodeHints?.[occurrenceId];
          if (hint !== undefined)
            preimages[`${view.id}:${occurrenceId}:hint`] = diagramArtifactPreimage(hint);
        }
      for (const [occurrenceId, edge] of Object.entries(view.edges))
        if (relationshipIds.has(edge.relationshipId))
          preimages[`${view.id}:${occurrenceId}`] = diagramArtifactPreimage(edge);
    }
    // R3-C2b: the All-view layout entries (positions + pin hints keyed by
    // entity, routes keyed by relationship) are placement state too —
    // entity deletion removes them, so they are previewed and verified
    // exactly like view occurrences.
    const all = document.allLayout;
    if (all) {
      for (const entityId of entityIds) {
        if (entityId in all.nodes)
          preimages[`all:${entityId}`] = diagramArtifactPreimage(all.nodes[entityId]);
        const hint = all.nodeHints?.[entityId];
        if (hint !== undefined) preimages[`all:${entityId}:hint`] = diagramArtifactPreimage(hint);
      }
      for (const relationshipId of relationshipIds)
        if (relationshipId in all.edges)
          preimages[`all-edge:${relationshipId}`] = diagramArtifactPreimage(
            all.edges[relationshipId],
          );
    }
    return preimages;
  }

  function verifyPlacementPreimages(
    document: PlacementDocument,
    entityIds: ReadonlySet<string>,
    relationshipIds: ReadonlySet<string>,
    supplied: Readonly<Record<string, string>> | undefined,
  ): void {
    const affected = placementPreimagesOf(document, entityIds, relationshipIds);
    const fail = (message: string): never => {
      throw new DomainError("PREIMAGE_CHANGED", message, [], 409);
    };
    if (supplied === undefined) {
      if (Object.keys(affected).length > 0)
        fail(
          "View placements for converted artifacts exist but were not previewed; nothing was deleted. Re-preview and retry with placementPreimages.",
        );
      return;
    }
    for (const [key, preimage] of Object.entries(affected))
      if (supplied[key] !== preimage)
        fail(
          `View placement ${key} changed since preview; nothing was deleted. Re-preview and retry.`,
        );
    // A previewed occurrence that no longer exists anywhere in fresh
    // views was deleted/moved under us: divergence, not a silent pass.
    for (const key of Object.keys(supplied)) {
      if (key.startsWith("all-edge:")) {
        const relationshipId = key.slice("all-edge:".length);
        if (
          relationshipIds.has(relationshipId) &&
          !(relationshipId in affected) &&
          document.allLayout &&
          !(relationshipId in document.allLayout.edges)
        )
          fail(
            `All-view placement ${key} no longer exists in the current model; nothing was deleted. Re-preview and retry.`,
          );
        continue;
      }
      if (key.startsWith("all:")) {
        const entityId = key.slice("all:".length).replace(/:hint$/, "");
        if (
          entityIds.has(entityId) &&
          !(key in affected) &&
          document.allLayout &&
          !(entityId in document.allLayout.nodes) &&
          !(key.endsWith(":hint") && entityId in (document.allLayout.nodeHints ?? {}))
        )
          fail(
            `All-view placement ${key} no longer exists in the current model; nothing was deleted. Re-preview and retry.`,
          );
        continue;
      }
      const bare = key.endsWith(":hint") ? key.slice(0, -":hint".length) : key;
      const separator = bare.indexOf(":");
      const view = document.views[bare.slice(0, separator)];
      const occurrenceId = bare.slice(separator + 1);
      if (
        view &&
        !(occurrenceId in view.nodes) &&
        !(occurrenceId in view.edges) &&
        key in affected === false &&
        !(key.replace(/:hint$/, "") in affected)
      )
        fail(
          `View placement ${key} no longer exists in the current model; nothing was deleted. Re-preview and retry.`,
        );
    }
  }

  /**
   * R3-C3: converted edges whose saved occurrences cannot be reattached
   * to the synthesized relationship (an endpoint occurrence is missing
   * from the same view) are lossy presentation. Preview flags them;
   * apply refuses unless the caller opts in via acceptLossyPresentation.
   */
  function lossyConvertedEdges(
    document: PlacementDocument,
    plan: {
      readonly candidates: readonly {
        readonly kind: string;
        readonly relationshipId?: string;
      }[];
    },
  ): string[] {
    const convertedIds = new Set(
      plan.candidates.flatMap((c) => (c.kind === "diagram-edge" ? [c.relationshipId!] : [])),
    );
    const lossy = new Set<string>();
    for (const view of Object.values(document.views))
      for (const edge of Object.values(view.edges)) {
        if (!convertedIds.has(edge.relationshipId)) continue;
        const source = (edge as { sourceOccurrenceId?: string }).sourceOccurrenceId;
        const target = (edge as { targetOccurrenceId?: string }).targetOccurrenceId;
        if (
          (source !== undefined && !(source in view.nodes)) ||
          (target !== undefined && !(target in view.nodes))
        )
          lossy.add(edge.relationshipId);
      }
    return [...lossy];
  }

  const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === "object" && value !== null && !Array.isArray(value);

  /**
   * R3-E3: source-only conversion host for retired-primary models whose
   * profile cannot compose. No observe()/profile composition: reads via
   * a read-only FileStore scan, writes via registry encode + confined
   * checksum-guarded writes under the vault root. Used only when the
   * mounted read failed profile composition (migration-only path).
   */
  async function rawConversionHost(
    raw: RawConversion,
    previewOnly: boolean,
  ): Promise<DiagramConversionHost> {
    const { ownerConfig } = raw;
    const sourceRoot = ownerConfig.root;
    const registry = createProgressRegistry();
    let storePromise: Promise<FileStore> | undefined;
    let openedStore: FileStore | undefined;
    const store = (): Promise<FileStore> => {
      storePromise ??= (async () => {
        const fileStore = new FileStore(registry, ownerConfig, { access: "read-only" });
        openedStore = fileStore;
        await fileStore.initialize();
        return fileStore;
      })();
      return storePromise;
    };
    const directoryOf = (type: string): string => registry.get(type).directory;
    // R4-C2: raw writes run under the vault's own coordination lock (the
    // same cross-process lock facade mutations hold), with the native
    // claim fence and the shared cycle guard — never unguarded assigns.
    const lockUnavailable = () =>
      new DomainError(
        "LOCK_UNAVAILABLE",
        "The admitted vault coordination lock could not be opened; refusing raw conversion writes.",
        [],
        409,
      );
    const coordination =
      previewOnly || raw.ownerBound
        ? undefined
        : await createConversionCoordinationLock(ownerConfig, raw.storagePath);
    if (!previewOnly && !raw.ownerBound && !coordination) throw lockUnavailable();
    const publication = new AsyncLocalStorage<VaultPublicationLease>();
    const withLock = async <A>(work: () => Promise<A>): Promise<A> => {
      if (previewOnly) throw lockUnavailable();
      if (raw.ownerBound)
        return raw.withDiagramLease(async () => {
          if (raw.graphPath) await raw.objectFiles.checkPublicationTargets([raw.graphPath]);
          return withOwnerBoundConversionLease(ownerConfig, (lease) =>
            publication.run(lease, work),
          );
        });
      if (!coordination) throw lockUnavailable();
      return coordination.lock(work);
    };
    const guardFacade = {
      definitions: registry.definitions,
      list: async (type: string, options?: { offset?: number; limit?: number }) => {
        const scan = await (await store()).scan(type);
        const all = scan.documents;
        const offset = options?.offset ?? 0;
        const limit = options?.limit ?? all.length;
        const objects = all.slice(offset, offset + limit);
        return {
          objects,
          total: all.length,
          complete: scan.complete,
          page: { offset, limit, hasMore: offset + objects.length < all.length },
          continuation:
            offset + objects.length < all.length ? { offset: offset + objects.length } : null,
          observation: {},
        };
      },
      get: (type: string, id: string, signal?: AbortSignal) =>
        store().then((s) => s.get(type, id, signal)),
    } as never;
    const assertUnclaimed = (object: Record<string, unknown>): void => {
      const claim = object.claim;
      if (
        claim !== null &&
        typeof claim === "object" &&
        !Array.isArray(claim) &&
        typeof (claim as { expiresAt?: unknown }).expiresAt === "string" &&
        Date.parse((claim as { expiresAt: string }).expiresAt) > Date.now()
      )
        throw new DomainError(
          "CLAIMED",
          "The source record is under an active claim; refusing raw conversion writes.",
          [],
          409,
        );
    };
    const writeRecord = async (
      type: string,
      id: string,
      content: string,
      expectedChecksum: string | null,
    ): Promise<string> => {
      if (raw.ownerBound) {
        const lease = publication.getStore();
        if (!lease) throw lockUnavailable();
        await writeOwnerBoundConversion(ownerConfig, lease, {
          path: `${directoryOf(type)}/${id}.md`,
          contents: content,
          expectedChecksum,
          maxFileBytes: SOURCE_FILE_MAX_BYTES,
        });
        return hashSource(content);
      }
      if (!coordination) throw lockUnavailable();
      const fs = new ConfinedFilesystem(sourceRoot, {
        createRoot: false,
        maxFileBytes: SOURCE_FILE_MAX_BYTES,
        ...(ownerConfig.sync.allowedSymlinkRoots === undefined
          ? {}
          : { allowedSymlinkRoots: ownerConfig.sync.allowedSymlinkRoots }),
        verifyMutation: coordination.verify,
        [LEGACY_VAULT_EFFECTS]: coordination.legacyAdmission,
      });
      try {
        await fs.initialize();
        await fs.write(`${directoryOf(type)}/${id}.md`, content, {
          expectedChecksum,
        });
      } finally {
        await fs.close();
      }
      return hashSource(content);
    };
    const created = (
      type: string,
      id: string,
      checksum: string,
      body: string,
      object: Record<string, unknown>,
    ) => ({ source: { type, id, checksum, body, object } });
    const host: DiagramConversionHost = {
      getSource: async (type, id) => {
        try {
          const doc = await (await store()).get(type, id);
          return {
            object: doc.object as Record<string, unknown>,
            body: doc.body,
            checksum: doc.checksum,
            partial: doc.partial === true,
          };
        } catch (error) {
          if (error instanceof DomainError && error.code === "NOT_FOUND") return null;
          throw error;
        }
      },
      listSources: async (type) => {
        const scan = await (await store()).scan(type);
        return scan.documents.map((doc) => ({
          object: doc.object as Record<string, unknown>,
          body: doc.body,
          checksum: doc.checksum,
          partial: doc.partial === true,
        }));
      },
      createSource: async (type, object, body) => {
        const id = String(object.id);
        const content = `---\n${yamlStringify(object, { lineWidth: 0, sortMapEntries: false })}---\n${body}`;
        const checksum = await writeRecord(type, id, content, null);
        return created(type, id, checksum, body, object);
      },
      updateSource: async (type, id, object, body, expectedChecksum) => {
        const encoded = registry.encode(type, object as never) as Record<string, unknown>;
        const content = `---\n${yamlStringify(encoded, { lineWidth: 0, sortMapEntries: false })}---\n${body}`;
        const checksum = await writeRecord(type, id, content, expectedChecksum);
        return created(type, id, checksum, body, object);
      },
      createPlanningNode: async (request) => {
        const now = new Date();
        const id = request.name ?? "created";
        const description = request.description ?? "";
        const base: Record<string, unknown> = {
          id,
          name: id,
          title: request.title,
          description,
          createdAt: now,
          updatedAt: now,
          retiredAt: null,
          tags: {},
          metadata: {},
          outcome: description || request.title,
          acceptance: [],
          status: "planned",
          ...(request.owner === undefined ? {} : { owner: request.owner }),
          nextAction: `Begin: ${request.title}`,
          blockers: [],
          verification: { state: "pending" },
          checkpoints: [],
        };
        const object: Record<string, unknown> =
          request.type === "planning_scope"
            ? {
                ...base,
                ...(request.horizonStart === undefined
                  ? {}
                  : { horizonStart: request.horizonStart }),
                ...(request.horizonFinish === undefined
                  ? {}
                  : { horizonFinish: request.horizonFinish }),
                ...(request.statusDate === undefined ? {} : { statusDate: request.statusDate }),
              }
            : request.type === "planning_phase"
              ? base
              : request.type === "planning_milestone"
                ? {
                    ...base,
                    ...(request.date === undefined ? {} : { date: request.date }),
                    ...(request.evidence === undefined ? {} : { evidence: request.evidence }),
                    relations: { dependencies: request.dependencies ?? [] },
                  }
                : {
                    ...base,
                    ...(request.date === undefined ? {} : { date: request.date }),
                    policy: request.policy ?? "all",
                    ...(request.quorum === undefined ? {} : { quorum: request.quorum }),
                    relations: { dependencies: request.dependencies ?? [] },
                    readinessInputs: request.readinessInputs ?? [],
                  };
        if (request.dependencies !== undefined && request.dependencies.length > 0)
          await guardProgressDependencies(guardFacade, {
            type: request.type,
            object,
            body: request.body ?? "",
            path: "",
            checksum: "",
          } as never);
        const encoded = registry.encode(request.type, object as never) as Record<string, unknown>;
        const content = `---\n${yamlStringify(encoded, { lineWidth: 0, sortMapEntries: false })}---\n${request.body ?? ""}`;
        const checksum = await writeRecord(request.type, id, content, null);
        return created(request.type, id, checksum, request.body ?? "", object);
      },
      updatePlanningRelations: async (request) => {
        const current = await host.getSource(request.sourceType, request.sourceId);
        if (!current) throw new DomainError("NOT_FOUND", "Source vanished.", [], 404);
        // R4-C2: same claim fence as the native mutation path.
        assertUnclaimed(current.object);
        const object = structuredClone(current.object) as Record<string, unknown>;
        if (request.dependencies !== undefined)
          object.relations = {
            ...(isRecord(object.relations) ? object.relations : {}),
            dependencies: structuredClone(request.dependencies),
          };
        if (request.readinessInputs !== undefined) {
          const stored = (
            Array.isArray(object.readinessInputs) ? object.readinessInputs : []
          ) as Record<string, unknown>[];
          const pinned: Record<string, unknown>[] = [];
          for (const input of request.readinessInputs as unknown as Record<string, unknown>[]) {
            const { expectedTargetChecksum, ...rest } = input;
            if (rest.decision === "pending" || rest.decision === undefined) {
              pinned.push(rest);
              continue;
            }
            const kept = stored.find(
              (s) =>
                s.targetType === rest.targetType &&
                String(s.targetId).toLowerCase() === String(rest.targetId).toLowerCase() &&
                s.decision === rest.decision &&
                s.evidence === rest.evidence &&
                s.pinnedTarget !== undefined,
            );
            if (kept) {
              pinned.push({
                ...rest,
                pinnedTarget: kept.pinnedTarget,
                recordedAt: kept.recordedAt,
              });
              continue;
            }
            const target = await host.getSource(String(rest.targetType), String(rest.targetId));
            if (
              typeof expectedTargetChecksum === "string" &&
              (target === null || expectedTargetChecksum !== target.checksum)
            ) {
              pinned.push({ ...rest, decision: "pending", recordedAt: new Date().toISOString() });
              continue;
            }
            pinned.push(
              target === null
                ? { ...rest, recordedAt: new Date().toISOString() }
                : {
                    ...rest,
                    pinnedTarget: {
                      sourceType: rest.targetType,
                      sourceId: rest.targetId,
                      sourceChecksum: target.checksum,
                    },
                    recordedAt: new Date().toISOString(),
                  },
            );
          }
          object.readinessInputs = pinned;
        }
        if (request.dependencies !== undefined)
          await guardProgressDependencies(guardFacade, {
            type: request.sourceType,
            object,
            body: current.body,
            path: "",
            checksum: current.checksum,
          } as never);
        return updateSourceImpl(
          request.sourceType,
          request.sourceId,
          object,
          current.body,
          request.expectedChecksum,
        );
      },
    };
    const updateSourceImpl = host.updateSource.bind(host);
    for (const key of [
      "createSource",
      "updateSource",
      "createPlanningNode",
      "updatePlanningRelations",
    ] as const) {
      const original = host[key].bind(host);
      (host as unknown as Record<string, (...args: never[]) => Promise<unknown>>)[key] = (
        ...args: never[]
      ) => withLock(() => (original as (...a: never[]) => Promise<unknown>)(...args));
    }
    return Object.assign(host, {
      close: async () => {
        try {
          await openedStore?.close();
        } finally {
          await coordination?.close();
        }
      },
    });
  }

  async function conversionHost(
    modelId: string,
    options: {
      readonly previewOnly?: boolean;
      readonly raw?: RawConversion;
    } = {},
  ): Promise<DiagramConversionHost> {
    if (options.raw) return rawConversionHost(options.raw, options.previewOnly === true);
    const backend = (await diagram()).repository as unknown as
      | (Pick<
          StorageBackend,
          | "getSource"
          | "listSources"
          | "createPlanningNode"
          | "updatePlanningRelations"
          | "createSource"
          | "updateSource"
        > & { readonly modelId?: string })
      | undefined;
    if (
      !backend?.getSource ||
      !backend.listSources ||
      !backend.createPlanningNode ||
      !backend.updatePlanningRelations ||
      !backend.createSource ||
      !backend.updateSource
    ) {
      // Preview degrades to classification-only on hosts without a native
      // backend (no sources exist to stamp-match against); apply still needs it.
      if (options.previewOnly)
        return {
          getSource: async () => null,
          listSources: async () => [],
          createPlanningNode: async () => {
            throw new DomainError("PLANNING_CONVERSION_UNAVAILABLE", "Preview-only host.", [], 409);
          },
          updatePlanningRelations: async () => {
            throw new DomainError("PLANNING_CONVERSION_UNAVAILABLE", "Preview-only host.", [], 409);
          },
          createSource: async () => {
            throw new DomainError("PLANNING_CONVERSION_UNAVAILABLE", "Preview-only host.", [], 409);
          },
          updateSource: async () => {
            throw new DomainError("PLANNING_CONVERSION_UNAVAILABLE", "Preview-only host.", [], 409);
          },
        };
      throw new DomainError(
        "PLANNING_CONVERSION_UNAVAILABLE",
        "This storage has no native conversion writer. Open a dot-local storage to convert legacy planning artifacts.",
        [],
        409,
      );
    }
    const requireSource = (
      result: {
        readonly source?: unknown;
        readonly snapshot?: unknown;
        readonly projection?: { message: string };
      },
      what: string,
    ) => {
      if (!result.source)
        throw new DomainError(
          "PROJECTION_BLOCKED",
          `${what} was written. ${result.projection?.message ?? "Its projection is unconfirmed; refresh before editing again."}`,
          [],
          409,
        );
      return result.source as DiagramConversionCreatedSource;
    };
    const project = (source: {
      readonly type: string;
      readonly id: string;
      readonly checksum: string;
      readonly body: string;
      readonly object: Record<string, unknown>;
      readonly partial?: boolean;
    }) => ({
      object: source.object,
      body: source.body,
      checksum: source.checksum,
      partial: source.partial === true,
    });
    const backendGetSource = backend.getSource?.bind(backend);
    const backendListSources = backend.listSources?.bind(backend);
    const backendCreatePlanningNode = backend.createPlanningNode?.bind(backend);
    const backendUpdatePlanningRelations = backend.updatePlanningRelations?.bind(backend);
    const backendCreateSource = backend.createSource?.bind(backend);
    const backendUpdateSource = backend.updateSource?.bind(backend);
    if (
      !backendGetSource ||
      !backendListSources ||
      !backendCreatePlanningNode ||
      !backendUpdatePlanningRelations ||
      !backendCreateSource ||
      !backendUpdateSource
    )
      throw new DomainError(
        "PLANNING_CONVERSION_UNAVAILABLE",
        "This storage has no native conversion writer. Open a dot-local storage to convert legacy planning artifacts.",
        [],
        409,
      );
    return {
      getSource: async (type, id) => {
        try {
          return project(await backendGetSource(modelId, type, id));
        } catch (error) {
          if (error instanceof DomainError && error.code === "NOT_FOUND") return null;
          throw error;
        }
      },
      listSources: async (type) => {
        // E6: drain every page; a short page before `total` means the
        // inventory is incomplete and destructive apply must refuse.
        const all: ReturnType<typeof project>[] = [];
        const seenIds = new Set<string>();
        let offset = 0;
        let total: number | undefined;
        let observationToken: string | undefined;
        for (;;) {
          const page = await backendListSources(modelId, { type, offset, limit: 50 });
          if (offset === 0) observationToken = page.observationToken;
          const paginated = offset > 0 || page.objects.length < page.total;
          if (paginated && (!observationToken || observationToken !== page.observationToken))
            throw new DomainError(
              "PLANNING_CONVERSION_INVENTORY_INCOMPLETE",
              `Source inventory for ${type} lacks a consistent observation token during pagination; refusing conversion.`,
              [],
              409,
            );
          if (total === undefined) total = page.total;
          else if (page.total !== total)
            throw new DomainError(
              "PLANNING_CONVERSION_INVENTORY_INCOMPLETE",
              `Source inventory for ${type} changed total (${total} -> ${page.total}) during pagination; refusing conversion.`,
              [],
              409,
            );
          for (const source of page.objects) {
            const projected = project(source);
            const key = `${source.type}:${source.id}`.toLowerCase();
            if (seenIds.has(key))
              throw new DomainError(
                "PLANNING_CONVERSION_INVENTORY_INCOMPLETE",
                `Source inventory for ${type} returned duplicate record ${source.id} across pages; refusing conversion.`,
                [],
                409,
              );
            seenIds.add(key);
            all.push(projected);
          }
          offset += page.objects.length;
          if (offset >= page.total) break;
          if (page.objects.length === 0)
            throw new DomainError(
              "PLANNING_CONVERSION_INVENTORY_INCOMPLETE",
              `Source inventory for ${type} returned an empty page at offset ${offset} of ${page.total}; refusing conversion.`,
              [],
              409,
            );
          if (page.objects.length < 50)
            throw new DomainError(
              "PLANNING_CONVERSION_INVENTORY_INCOMPLETE",
              `Source inventory for ${type} returned a short page at offset ${offset} of ${page.total}; refusing conversion.`,
              [],
              409,
            );
        }
        if (total !== undefined && seenIds.size !== total)
          throw new DomainError(
            "PLANNING_CONVERSION_INVENTORY_INCOMPLETE",
            `Source inventory for ${type} unique record count diverged from its reported total; refusing conversion.`,
            [],
            409,
          );
        return all;
      },
      createPlanningNode: async (request) => ({
        source: requireSource(await backendCreatePlanningNode(modelId, request), "Planning record"),
      }),
      updatePlanningRelations: async (request) => ({
        source: requireSource(
          await backendUpdatePlanningRelations(modelId, request),
          "Planning relations",
        ),
      }),
      createSource: async (type, object, body) => ({
        source: requireSource(
          await backendCreateSource(modelId, { type, object, body }),
          "Source record",
        ),
      }),
      updateSource: async (type, id, object, body, expectedChecksum) => ({
        source: requireSource(
          await backendUpdateSource(modelId, type, id, { object, body, expectedChecksum }),
          "Source record",
        ),
      }),
    };
  }
  /**
   * E3: models pinned to the retired dependencies profile cannot compose a
   * profile at read time, so conversion reads the raw doctor snapshot
   * (profile-less classification by qualified type ids) instead. Apply in
   * raw mode deletes diagram artifacts as raw storage file changes.
   */
  async function readConversionModel(modelId: string) {
    try {
      const current = await readModel(modelId);
      return {
        document: current.document,
        profile: current.profile as Profile | undefined,
        revision: current.document.revision,
        checksum: current.snapshot.checksum,
        primarySystemId: undefined as string | undefined,
        raw: undefined as RawConversion | undefined,
      };
    } catch (error) {
      if (!(error instanceof DomainError) || !/profile/iu.test(`${error.code} ${error.message}`))
        throw error;
      const { repository } = await diagram();
      const owner =
        repository instanceof DotLocalRepository
          ? repository.conversionSourceOwner(modelId)
          : undefined;
      if (!owner)
        throw new DomainError(
          "LOCK_UNAVAILABLE",
          "This storage has no admitted native source owner for migration-only conversion.",
          [],
          409,
        );
      const { path: mountPath, config: ownerConfig } = owner;
      const rawSnapshot = await readDoctorSnapshot(owner.files, true, undefined, owner.objectFiles);
      // Alternate routes can establish a conflict, but never supply writer authority.
      const alternatives = [withinStorage(mountPath, rawSnapshot.config.root)];
      if (owner.objectFiles !== owner.files && path.basename(owner.objectFiles.root) === ".local") {
        const { loadDefaultConfig } = await import("../config.ts");
        const projectRoot = path.dirname(owner.objectFiles.root);
        const projectConfig = await loadDefaultConfig({ projectRoot });
        // A custom native root can coexist with the project's graph-only objects directory.
        if (projectConfig.root !== path.join(owner.objectFiles.root, "objects"))
          alternatives.push(projectConfig.root);
      }
      const admittedRoot = await fs.realpath(ownerConfig.root);
      for (const alternative of alternatives) {
        const physical = await fs.realpath(alternative).catch((error: unknown) => {
          if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
          throw error;
        });
        if (physical !== undefined && physical !== admittedRoot)
          throw new DomainError(
            "PLANNING_CONVERSION_CONFLICT",
            "The admitted source root conflicts with another existing manifest or project source root; refusing conversion.",
            [],
            409,
          );
      }
      if (rawSnapshot.document.id !== modelId)
        throw new DomainError(
          "PLANNING_CONVERSION_CONFLICT",
          "The storage identity changed; refusing conversion.",
          [],
          409,
        );
      return {
        document: rawSnapshot.document,
        profile: undefined as Profile | undefined,
        revision: rawSnapshot.config.modeler.revision,
        checksum: rawSnapshot.manifest.checksum,
        primarySystemId: diagramPrimarySystemId(rawSnapshot.config),
        raw: {
          ...owner,
          storagePath: mountPath,
          ownerConfig,
          graphPath: rawSnapshot.files.find(({ path }) => isSharedSemanticSourcePath(path))?.path,
        },
      };
    }
  }
  /**
   * Raw-mode deletion for retired-profile models: one lock, one commit,
   * preimage-verified against a single fresh snapshot read.
   */
  async function deleteRawDiagramArtifacts(
    raw: RawConversion,
    plan: {
      readonly entityIds: readonly string[];
      readonly relationshipIds: readonly string[];
      readonly deletedRelationshipIds: readonly string[];
      readonly keptEdges: readonly {
        readonly relationshipId: string;
        readonly fromEntityId?: string;
        readonly toEntityId?: string;
        readonly fromSource?: { readonly sourceType: string; readonly sourceId: string };
        readonly toSource?: { readonly sourceType: string; readonly sourceId: string };
      }[];
      readonly entityReplacements: readonly {
        readonly entityId: string;
        readonly sourceType: string;
        readonly sourceId: string;
      }[];
      readonly convertedEdges: readonly {
        readonly relationshipId: string;
        readonly edgeKind: string;
        readonly dependentSource: { readonly sourceType: string; readonly sourceId: string };
        readonly predecessorSource: { readonly sourceType: string; readonly sourceId: string };
        readonly dependencyType: string;
        readonly lagDays: number;
      }[];
      readonly preimages: {
        readonly entities: Readonly<Record<string, string>>;
        readonly relationships: Readonly<Record<string, string>>;
      };
    },
    placementPreimages: Readonly<Record<string, string>> | undefined,
    acceptLossyPresentation: boolean,
  ): Promise<void> {
    const snap = await readDoctorSnapshot(raw.files, true, undefined, raw.objectFiles);
    for (const [entityId, preimage] of Object.entries(plan.preimages.entities)) {
      const entity = snap.document.entities[entityId];
      if (!entity || diagramArtifactPreimage(entity) !== preimage)
        throw new DomainError(
          "PREIMAGE_CHANGED",
          `Diagram entity ${entityId} changed since preview; nothing was deleted. Re-preview and retry.`,
          [
            {
              code: "PREIMAGE_CHANGED",
              severity: "error",
              message: `Entity ${entityId} changed since preview.`,
              elementIds: [entityId],
            },
          ],
          409,
        );
    }
    for (const [relationshipId, preimage] of Object.entries(plan.preimages.relationships)) {
      const relationship = snap.document.relationships[relationshipId];
      if (!relationship || diagramArtifactPreimage(relationship) !== preimage)
        throw new DomainError(
          "PREIMAGE_CHANGED",
          `Diagram relationship ${relationshipId} changed since preview; nothing was deleted. Re-preview and retry.`,
          [
            {
              code: "PREIMAGE_CHANGED",
              severity: "error",
              message: `Relationship ${relationshipId} changed since preview.`,
              elementIds: [relationshipId],
            },
          ],
          409,
        );
    }
    const removedEntities = new Set(plan.entityIds);
    const keptRelationshipIds = new Set(plan.keptEdges.map((edge) => edge.relationshipId));
    // C1 raw: kept edges are repointed in place (same file/id), never deleted.
    const removedRelationships = new Set(
      plan.deletedRelationshipIds.filter((id) => !keptRelationshipIds.has(id)),
    );
    verifyPlacementPreimages(
      snap.document,
      removedEntities,
      new Set(plan.deletedRelationshipIds),
      placementPreimages,
    );
    const replacementIdByEntity = new Map(
      plan.entityReplacements.map((r) => [r.entityId, nativeId(r.sourceType, r.sourceId)]),
    );
    const repoint = (entityId: string | undefined): string | undefined =>
      entityId === undefined ? undefined : (replacementIdByEntity.get(entityId) ?? entityId);
    // R3-C2: the engine emits fromSource/toSource when an endpoint was
    // resolved to its native source; those win over fromEntityId (which
    // is absent in that case). Resolve them to replacement entity ids
    // and validate EVERY retained endpoint against the planned
    // post-conversion graph before committing anything.
    const endpointId = (
      source: { readonly sourceType: string; readonly sourceId: string } | undefined,
      entityId: string | undefined,
    ): string | undefined =>
      source !== undefined ? nativeId(source.sourceType, source.sourceId) : repoint(entityId);
    const postConversionEntityIds = new Set<string>([
      ...Object.keys(snap.document.entities).filter((id) => !removedEntities.has(id)),
      ...replacementIdByEntity.values(),
    ]);
    for (const kept of plan.keptEdges) {
      const fromId = endpointId(kept.fromSource, kept.fromEntityId);
      const toId = endpointId(kept.toSource, kept.toEntityId);
      if (
        (fromId !== undefined && !postConversionEntityIds.has(fromId)) ||
        (toId !== undefined && !postConversionEntityIds.has(toId))
      )
        throw new DomainError(
          "PREIMAGE_CHANGED",
          `Kept relationship ${kept.relationshipId} would dangle after conversion (endpoint ${fromId ?? toId} has no native-backed entity); nothing was deleted.`,
          [],
          409,
        );
    }
    // R3-C3 (raw): synthesized relationship ids for converted edges,
    // resolved deterministically; occurrences are rewritten in place.
    const synthesizedRawId = (edge: (typeof plan.convertedEdges)[number]): string => {
      if (edge.edgeKind === "requires")
        return `native-readiness:${nativeId(edge.dependentSource.sourceType, edge.dependentSource.sourceId)}:${edge.predecessorSource.sourceType}:${edge.predecessorSource.sourceId.toLowerCase()}`;
      return nativeEdgeId(
        edge.dependentSource.sourceType,
        edge.dependentSource.sourceId,
        "dependencies",
        edge.predecessorSource.sourceType,
        edge.predecessorSource.sourceId,
        nativeDependencyLogicalDiscriminator(
          edge.predecessorSource.sourceType,
          edge.predecessorSource.sourceId,
          edge.dependencyType,
          edge.lagDays,
        ),
      );
    };
    const convertedById = new Map(plan.convertedEdges.map((e) => [e.relationshipId, e]));
    const changes: { path: string; expectedChecksum: string; contents: string | null }[] = [];
    for (const file of snap.files) {
      const data = file.data as { id?: unknown } | undefined;
      const kind = classifyObjectSourcePath(file.path);
      if (
        typeof data?.id === "string" &&
        ((kind === "entity" && removedEntities.has(data.id)) ||
          (kind === "relationship" && removedRelationships.has(data.id)))
      )
        changes.push({ path: file.path, expectedChecksum: file.checksum, contents: null });
    }
    // Kept relationship files: rewrite endpoints to replacement ids in place.
    const keptById = new Map(plan.keptEdges.map((edge) => [edge.relationshipId, edge]));
    for (const file of snap.files) {
      if (classifyObjectSourcePath(file.path) !== "relationship") continue;
      const data = file.data as { id?: unknown } | undefined;
      if (typeof data?.id !== "string" || !keptById.has(data.id)) continue;
      const kept = keptById.get(data.id)!;
      const rewritten = structuredClone(file.data) as Record<string, unknown>;
      const fromId = endpointId(kept.fromSource, kept.fromEntityId);
      const toId = endpointId(kept.toSource, kept.toEntityId);
      if (fromId !== undefined) rewritten.sourceId = fromId;
      if (toId !== undefined) rewritten.targetId = toId;
      changes.push({
        path: file.path,
        expectedChecksum: file.checksum,
        contents: sourceText(rewritten, file.path),
      });
    }
    // R3-C3 (raw): refuse lossy converted-edge occurrences (endpoint
    // occurrence missing in the same view file) unless opted in.
    if (!acceptLossyPresentation) {
      const lossy: string[] = [];
      for (const file of snap.files) {
        if (!file.path.startsWith("views/")) continue;
        const data = file.data as {
          nodes?: Record<string, unknown>;
          edges?: Record<
            string,
            {
              relationshipId?: unknown;
              sourceOccurrenceId?: unknown;
              targetOccurrenceId?: unknown;
            }
          >;
        };
        if (!data.edges || typeof data.edges !== "object") continue;
        for (const edge of Object.values(data.edges)) {
          if (typeof edge?.relationshipId !== "string" || !convertedById.has(edge.relationshipId))
            continue;
          const nodes = data.nodes ?? {};
          if (
            (typeof edge.sourceOccurrenceId === "string" && !(edge.sourceOccurrenceId in nodes)) ||
            (typeof edge.targetOccurrenceId === "string" && !(edge.targetOccurrenceId in nodes))
          )
            if (!lossy.includes(edge.relationshipId)) lossy.push(edge.relationshipId);
        }
      }
      if (lossy.length > 0)
        throw new DomainError(
          "PREIMAGE_CHANGED",
          `Converted edge presentation cannot be preserved for ${lossy.join(", ")}; nothing was deleted. Re-preview and retry, or pass acceptLossyPresentation to discard the saved routes.`,
          [],
          409,
        );
    }
    for (const file of snap.files) {
      if (!file.path.startsWith("views/")) continue;
      const data = structuredClone(file.data) as Record<string, unknown>;
      let changed = false;
      // C1 raw: node occurrences are repointed to replacement entities,
      // preserving occurrence key, geometry and hints. Kept edge
      // occurrences survive untouched (same relationship id); converted
      // edge occurrences are rewritten to the synthesized relationship
      // id with their geometry intact (R3-C3).
      if (data.nodes && typeof data.nodes === "object" && !Array.isArray(data.nodes)) {
        const nodes = data.nodes as Record<string, { entityId?: unknown }>;
        for (const node of Object.values(nodes))
          if (typeof node?.entityId === "string" && removedEntities.has(node.entityId)) {
            const replacementId = replacementIdByEntity.get(node.entityId);
            if (replacementId !== undefined) {
              node.entityId = replacementId;
              changed = true;
            }
          }
        // R3-C2b: All-view layout files key nodes by ENTITY id (bounds
        // only, no entityId field) — repoint those keys + pin hints.
        for (const [key, node] of Object.entries(nodes)) {
          if (
            node !== null &&
            typeof node === "object" &&
            !("entityId" in node) &&
            removedEntities.has(key)
          ) {
            const replacementId = replacementIdByEntity.get(key);
            if (replacementId !== undefined) {
              nodes[replacementId] = node;
              delete nodes[key];
              changed = true;
            }
          }
        }
        if (
          data.nodeHints &&
          typeof data.nodeHints === "object" &&
          !Array.isArray(data.nodeHints)
        ) {
          const hints = data.nodeHints as Record<string, unknown>;
          for (const key of Object.keys(hints))
            if (removedEntities.has(key) && replacementIdByEntity.has(key)) {
              hints[replacementIdByEntity.get(key)!] = hints[key];
              delete hints[key];
              changed = true;
            }
        }
      }
      if (data.edges && typeof data.edges === "object" && !Array.isArray(data.edges)) {
        const edges = data.edges as Record<string, { relationshipId?: unknown }>;
        for (const [key, edge] of Object.entries(edges)) {
          const relId = typeof edge?.relationshipId === "string" ? edge.relationshipId : undefined;
          const converted = relId === undefined ? undefined : convertedById.get(relId);
          if (converted !== undefined) {
            edge.relationshipId = synthesizedRawId(converted);
            // R4-E5: precedes direction inverts in the synthesized
            // dependency — swap endpoints and reverse the bend sequence.
            if (converted.edgeKind === "precedes") {
              const occ = edge as {
                sourceOccurrenceId?: unknown;
                targetOccurrenceId?: unknown;
                routingPoints?: unknown;
              };
              const source = occ.sourceOccurrenceId;
              occ.sourceOccurrenceId = occ.targetOccurrenceId;
              occ.targetOccurrenceId = source;
              if (Array.isArray(occ.routingPoints))
                occ.routingPoints = [...occ.routingPoints].reverse();
            }
            changed = true;
          } else if (
            relId !== undefined &&
            (removedRelationships.has(key) || removedRelationships.has(relId))
          ) {
            delete edges[key];
            changed = true;
          }
        }
        // R3-C2b: All-view edge routes are keyed by relationship id —
        // repoint converted keys to synthesized ids, drop deleted ones.
        for (const key of Object.keys(edges)) {
          const converted = convertedById.get(key);
          if (converted !== undefined && !("relationshipId" in (edges[key] ?? {}))) {
            edges[synthesizedRawId(converted)] = edges[key];
            delete edges[key];
            changed = true;
          }
        }
      }
      if (changed)
        changes.push({
          path: file.path,
          expectedChecksum: file.checksum,
          contents: sourceText(data, file.path),
        });
    }
    changes.push({
      path: STORAGE_CONFIG_FILE,
      expectedChecksum: snap.manifest.checksum,
      contents: advanceDoctorManifest(snap),
    });
    await raw.commit(changes);
  }
  register({
    name: "diagram_planning_create",
    mode: "write",
    description:
      "Create a legacy diagram planning scope node and its Gantt view atomically inside an existing model. Native planning_scope source records are not created here yet; use planning_scope_create for those and attach the existing entity. Planning objects remain visible as nodes and edges in General and All model. Requires the current model revision and checksum. Use tasks_create for canonical queued tasks, then attach their graph entity IDs.",
    request: Schema.Struct({
      ...writeFields,
      scopeId: identifier,
      label,
      viewId: identifier,
      viewName: Schema.optionalKey(label),
      properties: Schema.optionalKey(properties),
    }),
    output: mutationOutput,
    run: (args) =>
      mutate(args, (document, profile) =>
        operations.planningCreateOperations(document, profile, args),
      ),
  });
  register({
    name: "diagram_planning_get",
    description:
      "Read a planning scope or forest: stable graph IDs, canonical tasks, grouping, inclusive calendar-day schedules, phase rollups, unscheduled coverage, dependencies and explicit synchronization readiness. A task has one date window per model even when included in several scopes. Task workflow, actual dates, scheduledAt and deadlines are separate read-only source fields.",
    request: Schema.Struct(scopeFields),
    output: Schema.Struct({ ...revision, planning: record }),
    async run({ modelId, scopeId }) {
      const current = await readScope(modelId, scopeId);
      return {
        ...revisionOf(current.snapshot),
        planning: buildPlanningModel(current.document, current.profile, { scopeId }),
      };
    },
  });
  register({
    name: "diagram_planning_add_node",
    mode: "write",
    description:
      "Add a legacy scope, phase, milestone or syncpoint as a regular graph entity. Native planning_* source records are attach-existing only: create them with planning_scope_create/planning_phase_create/planning_milestone_create/planning_sync_point_create and attach their graph entity IDs instead of creating diagram copies. parentId groups the item under a scope or phase and requires a relationshipId. Milestone/syncpoint date is YYYY-MM-DD or omitted. Phase dates are derived. Reuse tasks_create and diagram_planning_attach_task for tasks; there is no duplicate planning task type.",
    request: Schema.Struct({
      ...writeFields,
      id: identifier,
      kind: Schema.Literals(PLANNING_NODE_KINDS),
      label,
      parentId: Schema.optionalKey(identifier),
      relationshipId: Schema.optionalKey(identifier),
      properties: Schema.optionalKey(properties),
      viewId: Schema.optionalKey(viewId),
    }),
    output: mutationOutput,
    run: (args) =>
      mutate(args, (document, profile) =>
        operations.planningAddNodeOperations(document, profile, args),
      ),
  });
  register({
    name: "diagram_planning_attach_task",
    mode: "write",
    description:
      "Include an existing complete canonical queued work_item in a scope or phase using its graph entity ID. The same task may belong to several scopes; identity, source parent, queue, owner and workflow stay authoritative in the tasks subsystem. Rejects duplicate hierarchy paths within one scope. Optional viewId includes the shared node and grouping edge.",
    request: Schema.Struct({
      ...writeFields,
      taskId: identifier,
      parentId: identifier,
      relationshipId: identifier,
      viewId: Schema.optionalKey(viewId),
    }),
    output: mutationOutput,
    run: (args) =>
      mutate(args, (document, profile) =>
        operations.planningAttachTaskOperations(document, profile, args),
      ),
  });
  register({
    name: "diagram_planning_set_schedule",
    mode: "write",
    description:
      "Set a canonical task planned start and finish as inclusive YYYY-MM-DD calendar dates, or clear both with null. The first schedule requires owning scopeId and relationshipId. Later edits reuse the one schedule in all scopes and preserve its owning scope. Does not write task scheduledAt, actual dates, deadlines, lifecycle or SP. Unchanged values create no revision.",
    request: Schema.Struct({
      ...writeFields,
      taskId: identifier,
      scopeId: Schema.optionalKey(identifier),
      relationshipId: Schema.optionalKey(identifier),
      startDate: Schema.NullOr(date),
      finishDate: Schema.NullOr(date),
      viewId: Schema.optionalKey(viewId),
    }),
    output: mutationOutput,
    run: (args) =>
      mutate(args, (document, profile) =>
        operations.planningSetScheduleOperations(document, profile, args),
      ),
  });
  register({
    name: "diagram_planning_update_node",
    mode: "write",
    description:
      "Edit a legacy scope, phase, milestone or synchronization point. properties merge; unsetProperties removes fields. Milestone state reached requires evidence; syncpoint policy is all/any/quorum, with positive integer quorum. Native planning_* records are rejected here; edit them through planning_scope_*/planning_phase_*/planning_milestone_*/planning_sync_point_* source tools or the source editor. Native task metadata and lifecycle must use tasks tools/source editing. Unchanged values create no revision.",
    request: Schema.Struct({
      ...writeFields,
      nodeId: identifier,
      label: Schema.optionalKey(label),
      properties: Schema.optionalKey(properties),
      unsetProperties: Schema.optionalKey(Schema.Array(identifier).check(Schema.isMaxLength(64))),
    }),
    output: mutationOutput,
    run: (args) =>
      mutate(args, (document, profile) =>
        operations.planningUpdateNodeOperations(document, profile, {
          nodeId: args.nodeId,
          ...(args.label !== undefined ? { label: args.label } : {}),
          ...(args.properties !== undefined ? { properties: args.properties } : {}),
          ...(args.unsetProperties !== undefined
            ? { unsetProperties: [...args.unsetProperties] }
            : {}),
        }),
      ),
  });
  register({
    name: "diagram_planning_reparent",
    mode: "write",
    description:
      "Move a planning item to another scope/phase without changing canonical task identity or native task parent. For a shared task, changes the grouping path in the destination scope while retaining memberships elsewhere. A phase has only one parent. relationshipId supplies an ID if a new membership is needed; hierarchy cycles are rejected.",
    request: Schema.Struct({
      ...writeFields,
      nodeId: identifier,
      parentId: identifier,
      relationshipId: identifier,
      viewId: Schema.optionalKey(viewId),
    }),
    output: mutationOutput,
    run: (args) =>
      mutate(args, (document, profile) =>
        operations.planningReparentOperations(document, profile, args),
      ),
  });
  register({
    name: "diagram_planning_remove_from_scope",
    mode: "write",
    description:
      "Delete only a planning contains grouping relationship. Keeps the canonical task, its schedule, workflow and other scope memberships. Use the generic graph deletion tools for intentional deletion of planning objects; native task deletion belongs to its source subsystem.",
    request: Schema.Struct({ ...writeFields, relationshipId: identifier }),
    output: mutationOutput,
    run: (args) =>
      mutate(args, (document, profile) =>
        operations.planningRemoveFromScopeOperations(document, profile, args),
      ),
  });
  register({
    name: "diagram_planning_include_scope",
    mode: "write",
    description:
      "Explicitly include a complete planning scope and its internal graph relationships in a saved view. Gantt respects saved view membership; calculation/export use the full selected scope. This changes view membership only, not dates, workflow or hierarchy.",
    request: Schema.Struct({ ...writeFields, scopeId: identifier, viewId }),
    output: mutationOutput,
    run: (args) =>
      mutate(args, (document, profile) =>
        operations.planningIncludeScopeOperations(document, profile, args),
      ),
  });
  register({
    name: "diagram_planning_link",
    mode: "write",
    description:
      "Create or delete precedes, requires, or relates. precedes and requires write NATIVE relations on the dependent/syncpoint source (stored dependency lives on the successor/predecessor-inverted dependent; synthesized planning links run predecessor→successor with FS/SS/FF/SF and signed whole calendar-day lag; task finish boundary is the day after its inclusive finish, event boundaries are their date). requires adds/removes a pending syncpoint readiness input for a distinct task/milestone. relates remains a diagram relationship. Native writes need a filesystem-backed source entity. Links do not auto-reschedule or authorize execution.",
    request: Schema.Struct({
      ...writeFields,
      id: identifier,
      kind: Schema.Literals(["precedes", "requires", "relates"]),
      action: Schema.optionalKey(Schema.Literals(["create", "delete"])),
      sourceId: identifier,
      targetId: identifier,
      dependency: Schema.optionalKey(Schema.Literals(["FS", "SS", "FF", "SF"])),
      lagDays: Schema.optionalKey(
        Schema.Int.check(Schema.isBetween({ minimum: -36500, maximum: 36500 })),
      ),
      required: Schema.optionalKey(Schema.Boolean),
      viewId: Schema.optionalKey(viewId),
    }),
    output: mutationOutput,
    run: async (args) => {
      if (args.kind === "relates") {
        if (args.action === "delete")
          throw new DomainError(
            "INVALID_INPUT",
            "diagram_planning_link delete applies to native precedes/requires relations; delete relates relationships through ordinary graph changes.",
            [],
            400,
          );
        return mutate(args, (document, profile) =>
          operations.planningLinkOperations(document, profile, {
            id: args.id,
            kind: "relates",
            sourceId: args.sourceId,
            targetId: args.targetId,
            viewId: args.viewId,
          }),
        );
      }
      return nativeRelationsWrite(args, (document, profile) =>
        args.kind === "precedes"
          ? operations.planningDependencyWrite(document, profile, {
              dependentEntityId: args.targetId,
              predecessorEntityId: args.sourceId,
              dependency: args.dependency ?? "FS",
              lagDays: args.lagDays ?? 0,
              action: args.action === "delete" ? "remove" : "add",
            })
          : args.action === "delete"
            ? operations.planningGateInputRemovalWrite(document, profile, {
                syncpointEntityId: args.sourceId,
                targetEntityId: args.targetId,
              })
            : operations.planningGateDecisionWrite(document, profile, {
                syncpointEntityId: args.sourceId,
                targetEntityId: args.targetId,
                decision: "pending",
                required: args.required ?? true,
              }),
      );
    },
  });
  register({
    name: "diagram_planning_decide",
    mode: "write",
    description:
      "Record pending/accepted/rejected for one native synchronization readiness input, addressed by its clause relationshipId from diagram_planning_get (native-readiness:<syncpoint>:<targetType>:<targetId>). The write is native: accepted/rejected need an evidence/reason note and are pinned server-side to the target's current source checksum. Changed targets make earlier decisions stale and they no longer count. Empty or unresolved gates are indeterminate; this is planning readiness, not task execution authorization.",
    request: Schema.Struct({
      ...writeFields,
      relationshipId: identifier,
      decision: Schema.Literals(["pending", "accepted", "rejected"]),
      evidence: Schema.optionalKey(
        Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(4096)),
      ),
    }),
    output: mutationOutput,
    run: async (args) =>
      nativeRelationsWrite(args, (document, profile) => {
        const model = buildPlanningModel(document, profile);
        for (const row of model.rows) {
          const clause = row.gate?.clauses.find(
            (candidate) => candidate.relationshipId === args.relationshipId,
          );
          if (clause)
            return operations.planningGateDecisionWrite(document, profile, {
              syncpointEntityId: row.id,
              targetEntityId: clause.targetId,
              decision: args.decision,
              ...(args.evidence === undefined ? {} : { evidence: args.evidence }),
            });
        }
        throw new DomainError(
          "PLANNING_CLAUSE_NOT_FOUND",
          `No native readiness clause ${args.relationshipId} exists in this model. Read diagram_planning_get for current clause ids.`,
          [
            {
              code: "PLANNING_CLAUSE_NOT_FOUND",
              severity: "error",
              message: `No native readiness clause ${args.relationshipId} exists in this model.`,
              elementIds: [args.relationshipId],
            },
          ],
          404,
        );
      }),
  });
  register({
    name: "diagram_planning_convert_preview",
    description:
      "Preview explicit conversion of legacy diagram planning artifacts (dependencies-vocabulary tasks/milestones, legacy diagram scopes/phases/milestones/syncpoints, dependsOn/precedes/requires edges) into native Progress sources and relations. Read-only: returns candidates with content preimages, unconvertible artifacts with reasons, incident-edge mappings, and kept contains/schedules/relates edges. Native writes happen only through diagram_planning_convert_apply with selected candidate ids; the diagram doctor reports the same artifacts as findings and never converts. Models pinned to the retired dependencies profile are read through a migration-only raw path.",
    request: Schema.Struct({ ...model }),
    output: Schema.Struct({ ...revision, plan: record }),
    async run({ modelId }) {
      const current = await readConversionModel(modelId);
      const host = await conversionHost(modelId, { previewOnly: true, raw: current.raw });
      try {
        const plan = await previewDiagramConversions(
          host,
          current.document,
          current.profile,
          modelId,
          { primarySystemId: current.primarySystemId },
        );
        const placementPreimages = placementPreimagesOf(
          current.document,
          new Set(plan.candidates.flatMap((c) => (c.kind === "diagram-node" ? [c.entityId] : []))),
          new Set([
            ...plan.candidates.flatMap((c) =>
              c.kind === "diagram-edge" ? [c.relationshipId] : [],
            ),
            ...plan.keptEdges.map((edge) => edge.relationshipId),
          ]),
        );
        const lossyPresentation = lossyConvertedEdges(current.document, plan);
        return {
          modelId,
          revision: current.revision,
          checksum: current.checksum,
          plan: {
            ...plan,
            placementPreimages,
            ...(lossyPresentation.length === 0
              ? {}
              : {
                  lossyPresentation: {
                    relationshipIds: lossyPresentation,
                    message:
                      "These converted edges have occurrences that cannot be reattached (missing endpoint occurrence); apply refuses them unless acceptLossyPresentation is set.",
                  },
                }),
          } as unknown as Record<string, unknown>,
        };
      } finally {
        await (host as { close?: () => Promise<void> }).close?.();
      }
    },
  });
  register({
    name: "diagram_planning_convert_apply",
    mode: "write",
    description:
      "Apply selected legacy-conversion candidates: create native sources (stamped metadata.legacyDiagram; deterministic requestIds), write native dependencies/readinessInputs server-side, verify by read-back, then delete converted diagram nodes/edges and recreate every kept incident edge repointed to its native-backed entity — all in ONE diagram changeset computed from a single fresh read, after verifying previewed content preimages (divergence aborts with PREIMAGE_CHANGED and deletes nothing). Callers select candidate ids (and echo their preimages) from diagram_planning_convert_preview, never content. Re-running after a crash completes from stamps/explicit ids without duplicates. Unconvertible artifacts are left untouched.",
    request: Schema.Struct({
      ...writeFields,
      select: Schema.Array(Schema.String.check(Schema.isMinLength(1))).check(
        Schema.isMaxLength(500),
      ),
      preimages: Schema.optionalKey(Schema.Record(Schema.String, Schema.String)),
      placementPreimages: Schema.optionalKey(Schema.Record(Schema.String, Schema.String)),
      acceptLossyPresentation: Schema.optionalKey(Schema.Boolean),
    }),
    output: Schema.Struct({ ...revision, snapshot, conversion: record }),
    async run(args) {
      const current = await readConversionModel(args.modelId);
      if (current.revision !== args.expectedRevision || current.checksum !== args.expectedChecksum)
        throw new DomainError("CONFLICT", "Read the current model before retrying.", [], 409);
      const service = await diagram();
      // The retired route publishes native records before deleting legacy graph sources.
      if (current.raw?.ownerBound && args.select.length)
        if (current.raw.graphPath) await current.raw.checkDiagramTargets([current.raw.graphPath]);
      const host = await conversionHost(args.modelId, { raw: current.raw });
      try {
        const result = await applyDiagramConversions(
          host,
          current.document,
          current.profile,
          args.modelId,
          args.select,
          {
            ...(args.preimages === undefined ? {} : { expectedPreimages: args.preimages }),
            primarySystemId: current.primarySystemId,
            deleteDiagramArtifacts: async (plan) => {
              if (current.raw) {
                await deleteRawDiagramArtifacts(
                  current.raw,
                  plan,
                  args.placementPreimages,
                  args.acceptLossyPresentation === true,
                );
                return;
              }
              const fresh = await service.getModel(args.modelId);
              for (const [entityId, preimage] of Object.entries(plan.preimages.entities)) {
                const entity = fresh.document.entities[entityId];
                if (!entity || diagramArtifactPreimage(entity) !== preimage)
                  throw new DomainError(
                    "PREIMAGE_CHANGED",
                    `Diagram entity ${entityId} changed since preview; nothing was deleted. Re-preview and retry.`,
                    [
                      {
                        code: "PREIMAGE_CHANGED",
                        severity: "error",
                        message: `Entity ${entityId} changed since preview.`,
                        elementIds: [entityId],
                      },
                    ],
                    409,
                  );
              }
              for (const [relationshipId, preimage] of Object.entries(
                plan.preimages.relationships,
              )) {
                const relationship = fresh.document.relationships[relationshipId];
                if (!relationship || diagramArtifactPreimage(relationship) !== preimage)
                  throw new DomainError(
                    "PREIMAGE_CHANGED",
                    `Diagram relationship ${relationshipId} changed since preview; nothing was deleted. Re-preview and retry.`,
                    [
                      {
                        code: "PREIMAGE_CHANGED",
                        severity: "error",
                        message: `Relationship ${relationshipId} changed since preview.`,
                        elementIds: [relationshipId],
                      },
                    ],
                    409,
                  );
              }
              const profile = service.getModelProfile(fresh.document);
              const removedEntityIds = new Set(plan.entityIds);
              const removedRelationshipIds = new Set(plan.deletedRelationshipIds);
              // C2: placement state must match the preview exactly; a fresh
              // checksum alone never authorizes deleting unpreviewed placements.
              verifyPlacementPreimages(
                fresh.document,
                removedEntityIds,
                removedRelationshipIds,
                args.placementPreimages,
              );
              const replacementIdByEntity = new Map(
                plan.entityReplacements.map((r) => [
                  r.entityId,
                  nativeId(r.sourceType, r.sourceId),
                ]),
              );
              const keptOldIds = new Set(plan.keptEdges.map((kept) => kept.relationshipId));
              // Capture saved placements BEFORE any op so geometry survives
              // conversion under the replacement native-backed entity.
              interface SavedNodeOccurrence {
                readonly viewId: string;
                readonly occurrenceId: string;
                readonly entityId: string;
                readonly occurrence: Record<string, unknown>;
                readonly hint?: unknown;
              }
              interface SavedEdgeOccurrence {
                readonly viewId: string;
                readonly occurrenceId: string;
                readonly relationshipId: string;
                readonly occurrence: Record<string, unknown>;
              }
              const savedNodes: SavedNodeOccurrence[] = [];
              const savedKeptEdges: SavedEdgeOccurrence[] = [];
              const savedConvertedEdges: SavedEdgeOccurrence[] = [];
              const convertedIds = new Set(plan.convertedEdges.map((e) => e.relationshipId));
              for (const view of Object.values(fresh.document.views)) {
                for (const [occurrenceId, node] of Object.entries(view.nodes))
                  if (removedEntityIds.has(node.entityId))
                    savedNodes.push({
                      viewId: view.id,
                      occurrenceId,
                      entityId: node.entityId,
                      occurrence: structuredClone(node) as unknown as Record<string, unknown>,
                      ...(view.nodeHints?.[occurrenceId] === undefined
                        ? {}
                        : { hint: structuredClone(view.nodeHints[occurrenceId]) }),
                    });
                for (const [occurrenceId, edge] of Object.entries(view.edges)) {
                  if (keptOldIds.has(edge.relationshipId))
                    savedKeptEdges.push({
                      viewId: view.id,
                      occurrenceId,
                      relationshipId: edge.relationshipId,
                      occurrence: structuredClone(edge) as unknown as Record<string, unknown>,
                    });
                  else if (convertedIds.has(edge.relationshipId))
                    savedConvertedEdges.push({
                      viewId: view.id,
                      occurrenceId,
                      relationshipId: edge.relationshipId,
                      occurrence: structuredClone(edge) as unknown as Record<string, unknown>,
                    });
                }
              }
              const resolveEndpoint = (
                source: { readonly sourceType: string; readonly sourceId: string } | undefined,
                entityId: string | undefined,
              ): string => {
                if (entityId && fresh.document.entities[entityId]) return entityId;
                if (source) {
                  const nativeEntityId = nativeId(source.sourceType, source.sourceId);
                  if (fresh.document.entities[nativeEntityId]) return nativeEntityId;
                }
                throw new DomainError(
                  "PREIMAGE_CHANGED",
                  "A kept edge endpoint has no native-backed entity in the current model yet; nothing was deleted. Retry after re-reading the model.",
                  [],
                  409,
                );
              };
              // NE2: ops are built against successive states. Node
              // occurrences are removed explicitly; relationship edge
              // occurrences are removed by deleteRelationship itself, so no
              // removeOccurrence is emitted for them (double-delete).
              const ops: Operation[] = [
                ...savedNodes.map(
                  (saved) =>
                    ({
                      kind: "removeOccurrence",
                      viewId: saved.viewId,
                      occurrenceId: saved.occurrenceId,
                    }) as Operation,
                ),
                // R3-C1: kept schedules relationships are KEPT and repointed
                // in place below — deleting them first would lose their
                // dates (the schedule builder then sees the pre-delete edge
                // and emits nothing).
                ...plan.deletedRelationshipIds
                  .filter(
                    (relationshipId) =>
                      !plan.keptEdges.some(
                        (kept) =>
                          kept.kind === "schedules" && kept.relationshipId === relationshipId,
                      ),
                  )
                  .map(
                    (relationshipId) =>
                      ({ kind: "deleteRelationship", relationshipId }) as Operation,
                  ),
                ...plan.entityIds.map(
                  (entityId) => ({ kind: "deleteEntity", entityId }) as Operation,
                ),
              ];
              const keptNewIdByOld = new Map<string, string>();
              const createKeptDirectly = (
                segment: string,
                relationshipId: string,
                fromId: string,
                toId: string,
              ): boolean => {
                const edgeType = profile.edgeTypes.find(
                  (candidate) =>
                    candidate.id === segment ||
                    candidate.localTypeId === segment ||
                    candidate.id.endsWith(`:${segment}`),
                );
                if (!edgeType) return false;
                const kept = plan.keptEdges.find(
                  (k) =>
                    k.relationshipId !== undefined &&
                    keptNewIdByOld.get(k.relationshipId) === relationshipId,
                );
                ops.push({
                  kind: "createRelationship",
                  relationship: {
                    id: relationshipId,
                    type: edgeType.id,
                    sourceId: fromId,
                    targetId: toId,
                    properties: (kept?.properties ?? {}) as never,
                  },
                } as Operation);
                return true;
              };
              for (const kept of plan.keptEdges) {
                const fromId = resolveEndpoint(kept.fromSource, kept.fromEntityId);
                const toId = resolveEndpoint(kept.toSource, kept.toEntityId);
                if (kept.kind === "contains") {
                  const relationshipId = `contains-${randomUUID()}`;
                  keptNewIdByOld.set(kept.relationshipId, relationshipId);
                  try {
                    ops.push(
                      ...operations.planningAttachOperations(fresh.document, profile, {
                        entityId: toId,
                        parentId: fromId,
                        relationshipId,
                      }),
                    );
                  } catch (error) {
                    if (!createKeptDirectly("contains", relationshipId, fromId, toId)) throw error;
                  }
                } else if (kept.kind === "schedules") {
                  // R3-C1: keep the existing relationship (same id, same
                  // occurrence geometry) and repoint endpoints to the
                  // replacement scope/task entities; dates ride along via
                  // properties, never through delete+recreate.
                  keptNewIdByOld.set(kept.relationshipId, kept.relationshipId);
                  const startDate =
                    typeof kept.properties.startDate === "string"
                      ? kept.properties.startDate
                      : null;
                  const finishDate =
                    typeof kept.properties.finishDate === "string"
                      ? kept.properties.finishDate
                      : null;
                  const schedulesType = profile.edgeTypes.find(
                    (candidate) =>
                      candidate.id === "schedules" ||
                      candidate.localTypeId === "schedules" ||
                      candidate.id.endsWith(":schedules"),
                  );
                  ops.push({
                    kind: "updateRelationship",
                    relationshipId: kept.relationshipId,
                    ...(schedulesType === undefined ? {} : { type: schedulesType.id }),
                    sourceId: fromId,
                    targetId: toId,
                    ...(startDate === null || finishDate === null
                      ? { unsetProperties: ["startDate", "finishDate"] }
                      : { properties: { startDate, finishDate } }),
                  } as Operation);
                } else if (kept.kind === "relates") {
                  const relationshipId = `relates-${randomUUID()}`;
                  keptNewIdByOld.set(kept.relationshipId, relationshipId);
                  try {
                    ops.push(
                      ...operations.planningLinkOperations(fresh.document, profile, {
                        id: relationshipId,
                        kind: "relates",
                        sourceId: fromId,
                        targetId: toId,
                      }),
                    );
                  } catch (error) {
                    if (!createKeptDirectly("relates", relationshipId, fromId, toId)) throw error;
                  }
                } else {
                  const edgeType = profile.edgeTypes.find(
                    (candidate) =>
                      candidate.id === kept.rawType ||
                      candidate.localTypeId === kept.rawType ||
                      candidate.id.endsWith(`:${kept.rawType ?? ""}`),
                  );
                  if (!edgeType)
                    throw new DomainError(
                      "PREIMAGE_CHANGED",
                      `Kept edge type ${kept.rawType ?? "unknown"} is unavailable in the current profile; nothing was deleted.`,
                      [],
                      409,
                    );
                  const relationshipId = `converted-${kept.relationshipId}`;
                  keptNewIdByOld.set(kept.relationshipId, relationshipId);
                  ops.push({
                    kind: "createRelationship",
                    relationship: {
                      id: relationshipId,
                      type: edgeType.id,
                      sourceId: fromId,
                      targetId: toId,
                      properties: kept.properties as never,
                    },
                  } as Operation);
                }
              }
              // C1: recreate saved node placements (same occurrence id and
              // geometry, hints restored) on the replacement native-backed
              // entities, in the same changeset.
              const hintsByView = new Map<string, Record<string, unknown>>();
              for (const saved of savedNodes) {
                const replacementId = replacementIdByEntity.get(saved.entityId);
                if (!replacementId || !fresh.document.entities[replacementId])
                  throw new DomainError(
                    "PREIMAGE_CHANGED",
                    `Replacement entity for ${saved.entityId} is not present in the current model; nothing was deleted. Retry after re-reading the model.`,
                    [],
                    409,
                  );
                ops.push({
                  kind: "addNodeOccurrence",
                  viewId: saved.viewId,
                  occurrence: { ...saved.occurrence, entityId: replacementId },
                } as unknown as Operation);
                if (saved.hint !== undefined) {
                  const hints = hintsByView.get(saved.viewId) ?? {};
                  hints[saved.occurrenceId] = saved.hint;
                  hintsByView.set(saved.viewId, hints);
                }
              }
              for (const [viewId, nodeHints] of hintsByView)
                ops.push({ kind: "updateViewLayout", viewId, nodeHints } as unknown as Operation);
              // Recreate kept-edge occurrences with their saved geometry,
              // repointed at the recreated relationships (endpoints keep
              // their preserved node occurrence ids).
              for (const saved of savedKeptEdges) {
                const newRelationshipId = keptNewIdByOld.get(saved.relationshipId);
                if (!newRelationshipId) continue;
                if (newRelationshipId === saved.relationshipId) {
                  // R4-C4(a): schedules keep their id, but removing a
                  // converted endpoint node occurrence cascades to its
                  // incident edge occurrences. Recreate those with the
                  // preserved node occurrence ids + saved geometry.
                  const srcOcc = saved.occurrence.sourceOccurrenceId as string | undefined;
                  const tgtOcc = saved.occurrence.targetOccurrenceId as string | undefined;
                  const savedNodeIds = new Set(savedNodes.map((s) => s.occurrenceId));
                  if (
                    (srcOcc !== undefined && savedNodeIds.has(srcOcc)) ||
                    (tgtOcc !== undefined && savedNodeIds.has(tgtOcc))
                  )
                    ops.push({
                      kind: "addEdgeOccurrence",
                      viewId: saved.viewId,
                      occurrence: { ...saved.occurrence },
                    } as unknown as Operation);
                  continue;
                }
                ops.push({
                  kind: "addEdgeOccurrence",
                  viewId: saved.viewId,
                  occurrence: { ...saved.occurrence, relationshipId: newRelationshipId },
                } as unknown as Operation);
              }
              // R3-C3: preserve converted-edge occurrences by resolving the
              // synthesized native relationship deterministically; anything
              // unresolvable is lossy and refuses deletion unless the caller
              // explicitly opted in via acceptLossyPresentation.
              const resolveSynthesized = async (
                edge: (typeof plan.convertedEdges)[number],
              ): Promise<string | undefined> => {
                const depEntityId = nativeId(
                  edge.dependentSource.sourceType,
                  edge.dependentSource.sourceId,
                );
                const predEntityId = nativeId(
                  edge.predecessorSource.sourceType,
                  edge.predecessorSource.sourceId,
                );
                const byEndpoints = Object.values(fresh.document.relationships).filter(
                  (r) =>
                    r.sourceId === depEntityId &&
                    r.targetId === predEntityId &&
                    !removedRelationshipIds.has(r.id),
                );
                if (edge.edgeKind === "requires") {
                  const candidates = [
                    `native-readiness:${depEntityId}:${edge.predecessorSource.sourceType}:${edge.predecessorSource.sourceId.toLowerCase()}`,
                    `native-readiness:${edge.dependentSource.sourceId}:${edge.predecessorSource.sourceType}:${edge.predecessorSource.sourceId.toLowerCase()}`,
                  ];
                  for (const id of candidates) if (fresh.document.relationships[id]) return id;
                  return byEndpoints.length === 1 ? byEndpoints[0]!.id : undefined;
                }
                const record = await host.getSource(
                  edge.dependentSource.sourceType,
                  edge.dependentSource.sourceId,
                );
                if (record) {
                  const relations = record.object.relations as
                    | { dependencies?: readonly Record<string, unknown>[] }
                    | undefined;
                  const deps = Array.isArray(relations?.dependencies) ? relations.dependencies : [];
                  const sameTarget = deps.filter(
                    (d) =>
                      d.targetType === edge.predecessorSource.sourceType &&
                      typeof d.targetId === "string" &&
                      d.targetId.toLowerCase() === edge.predecessorSource.sourceId.toLowerCase(),
                  );
                  const occurrence = sameTarget.findIndex(
                    (d) => d.type === edge.dependencyType && (d.lagDays ?? 0) === edge.lagDays,
                  );
                  if (occurrence >= 0) {
                    const discriminator = nativeDependencyDiscriminator(
                      record.object,
                      edge.predecessorSource.sourceType,
                      edge.predecessorSource.sourceId,
                      occurrence,
                    );
                    const id = nativeEdgeId(
                      edge.dependentSource.sourceType,
                      edge.dependentSource.sourceId,
                      "dependencies",
                      edge.predecessorSource.sourceType,
                      edge.predecessorSource.sourceId,
                      discriminator,
                    );
                    if (fresh.document.relationships[id]) return id;
                  }
                }
                return byEndpoints.length === 1 ? byEndpoints[0]!.id : undefined;
              };
              const synthesizedByConverted = new Map<string, string>();
              const lossyConverted: string[] = [];
              const preservedNodeOccurrenceIds = new Set(savedNodes.map((s) => s.occurrenceId));
              for (const edge of plan.convertedEdges) {
                const occurrences = savedConvertedEdges.filter(
                  (s) => s.relationshipId === edge.relationshipId,
                );
                const hasAllRoute =
                  fresh.document.allLayout !== undefined &&
                  edge.relationshipId in fresh.document.allLayout.edges;
                if (occurrences.length === 0 && !hasAllRoute) continue;
                const synthesizedId = await resolveSynthesized(edge);
                if (occurrences.length === 0) {
                  // R4-C4(b): All-view-only route — resolution feeds the
                  // allLayout restoration below even with no view occ.
                  // Readiness clauses are virtual (planning-model ids, no
                  // document relationship), so compute the clause id
                  // deterministically when lookup found none.
                  const resolvedId =
                    synthesizedId ??
                    (edge.edgeKind === "requires"
                      ? `native-readiness:${nativeId(edge.dependentSource.sourceType, edge.dependentSource.sourceId)}:${edge.predecessorSource.sourceType}:${edge.predecessorSource.sourceId.toLowerCase()}`
                      : undefined);
                  if (resolvedId !== undefined)
                    synthesizedByConverted.set(edge.relationshipId, resolvedId);
                  else if (!lossyConverted.includes(edge.relationshipId))
                    lossyConverted.push(edge.relationshipId);
                  continue;
                }
                for (const saved of occurrences) {
                  const view = fresh.document.views[saved.viewId];
                  const sourceOcc = saved.occurrence.sourceOccurrenceId as string | undefined;
                  const targetOcc = saved.occurrence.targetOccurrenceId as string | undefined;
                  const endpointsPreserved =
                    synthesizedId !== undefined &&
                    view !== undefined &&
                    (sourceOcc === undefined ||
                      sourceOcc in view.nodes ||
                      preservedNodeOccurrenceIds.has(sourceOcc)) &&
                    (targetOcc === undefined ||
                      targetOcc in view.nodes ||
                      preservedNodeOccurrenceIds.has(targetOcc));
                  if (!endpointsPreserved) {
                    if (!lossyConverted.includes(edge.relationshipId))
                      lossyConverted.push(edge.relationshipId);
                    continue;
                  }
                  synthesizedByConverted.set(edge.relationshipId, synthesizedId);
                  // Legacy precedes edges point predecessor -> dependent;
                  // the synthesized dependency points dependent ->
                  // predecessor. Swap occurrence endpoints when inverted
                  // so the route still matches relationship endpoints.
                  const occEntity = (occId: string | undefined): string | undefined => {
                    if (occId === undefined) return undefined;
                    const freshNode = view.nodes[occId];
                    const legacyEntityId =
                      freshNode?.entityId ??
                      savedNodes.find((s) => s.occurrenceId === occId)?.entityId;
                    if (legacyEntityId === undefined) return undefined;
                    return replacementIdByEntity.get(legacyEntityId) ?? legacyEntityId;
                  };
                  const sourceOccId = saved.occurrence.sourceOccurrenceId as string | undefined;
                  const targetOccId = saved.occurrence.targetOccurrenceId as string | undefined;
                  const depEntityId = nativeId(
                    edge.dependentSource.sourceType,
                    edge.dependentSource.sourceId,
                  );
                  const predEntityId = nativeId(
                    edge.predecessorSource.sourceType,
                    edge.predecessorSource.sourceId,
                  );
                  const inverted =
                    occEntity(sourceOccId) === predEntityId &&
                    occEntity(targetOccId) === depEntityId;
                  const savedPoints = saved.occurrence.routingPoints as
                    | readonly unknown[]
                    | undefined;
                  ops.push({
                    kind: "addEdgeOccurrence",
                    viewId: saved.viewId,
                    occurrence: {
                      ...saved.occurrence,
                      relationshipId: synthesizedId,
                      ...(inverted
                        ? {
                            sourceOccurrenceId: targetOccId,
                            targetOccurrenceId: sourceOccId,
                            // R4-E5: direction reversal flips the route —
                            // bend sequence reverses with the endpoints.
                            ...(savedPoints === undefined
                              ? {}
                              : { routingPoints: [...savedPoints].reverse() }),
                          }
                        : {}),
                    },
                  } as unknown as Operation);
                }
              }
              if (lossyConverted.length > 0 && args.acceptLossyPresentation !== true)
                throw new DomainError(
                  "PREIMAGE_CHANGED",
                  `Converted edge presentation cannot be preserved for ${lossyConverted.join(", ")}; nothing was deleted. Re-preview and retry, or pass acceptLossyPresentation to discard the saved routes.`,
                  [],
                  409,
                );
              // R3-C2b: restore All-view layout entries (positions, pin
              // hints, edge routes) for replacement entities/relationships.
              {
                const all = fresh.document.allLayout;
                if (all) {
                  const nodes: Record<string, unknown> = {};
                  const nodeHints: Record<string, unknown> = {};
                  const edges: Record<string, unknown> = {};
                  for (const [entityId, replacement] of replacementIdByEntity) {
                    if (entityId in all.nodes) nodes[replacement] = all.nodes[entityId];
                    const hint = all.nodeHints?.[entityId];
                    if (hint !== undefined) nodeHints[replacement] = hint;
                  }
                  for (const edge of plan.convertedEdges) {
                    const route = all.edges[edge.relationshipId];
                    const synthesizedId = synthesizedByConverted.get(edge.relationshipId);
                    if (route !== undefined && synthesizedId !== undefined)
                      edges[synthesizedId] = route;
                  }
                  for (const kept of plan.keptEdges) {
                    const route = all.edges[kept.relationshipId];
                    const newId = keptNewIdByOld.get(kept.relationshipId);
                    if (route !== undefined && newId !== undefined && newId !== kept.relationshipId)
                      edges[newId] = route;
                  }
                  if (
                    Object.keys(nodes).length > 0 ||
                    Object.keys(nodeHints).length > 0 ||
                    Object.keys(edges).length > 0
                  )
                    ops.push({
                      kind: "updateViewLayout",
                      viewId: ALL_VIEW_ID,
                      nodes,
                      nodeHints,
                      edges,
                    } as unknown as Operation);
                }
              }
              await service.apply(args.modelId, {
                expectedRevision: fresh.document.revision,
                expectedChecksum: fresh.checksum,
                operations: ops,
              });
            },
          },
        );
        const raw = current.raw
          ? await readDoctorSnapshot(current.raw.files, true, undefined, current.raw.objectFiles)
          : undefined;
        const settled = raw
          ? { document: raw.document, checksum: raw.manifest.checksum }
          : await service.getModel(args.modelId);
        return {
          modelId: settled.document.id,
          revision: settled.document.revision,
          checksum: settled.checksum,
          snapshot: settled as unknown as Record<string, unknown>,
          conversion: result as unknown as Record<string, unknown>,
        };
      } finally {
        await (host as { close?: () => Promise<void> }).close?.();
      }
    },
  });
  for (const name of ["diagram_planning_calculate", "diagram_planning_validate"] as const)
    register({
      name,
      description:
        "Read-only evaluation of authored calendar-day schedules, summary ranges, unscheduled coverage, FS/SS/FF/SF date conflicts, hierarchy validity and synchronization readiness. No automatic schedule solver, resource feasibility, baseline or SP-to-time conversion is implied. Warnings retain incomplete/contradictory plans for review.",
      request: Schema.Struct(scopeFields),
      output: Schema.Struct({
        ...revision,
        valid: Schema.Boolean,
        summary: record,
        diagnostics,
        planning: record,
      }),
      async run({ modelId, scopeId }) {
        const current = await readScope(modelId, scopeId),
          planning = buildPlanningModel(current.document, current.profile, { scopeId });
        return {
          ...revisionOf(current.snapshot),
          valid: planning.valid,
          summary: planning.summary,
          diagnostics: planning.diagnostics,
          planning,
        };
      },
    });
  register({
    name: "diagram_planning_export",
    description:
      "Return a complete versioned JSON/YAML planning document for external spreadsheet conversion: canonical source identities, hierarchy rows, schedules, boundary links, dependency semantics, readiness evidence and model revision/checksum. JSON/YAML represent identical data. maxBytes defaults to 262144, maximum8388608; oversize fails without truncation.",
    request: Schema.Struct({
      ...scopeFields,
      format: Schema.Literals(["json", "yaml"]),
      maxBytes: Schema.optionalKey(
        Schema.Int.check(Schema.isBetween({ minimum: 1024, maximum: 8388608 })),
      ),
    }),
    output: Schema.Struct({
      ...revision,
      format: Schema.Literals(["json", "yaml"]),
      mimeType: Schema.String,
      filename: Schema.String,
      bytes: Schema.Int,
      content: Schema.String,
    }),
    async run({ modelId, scopeId, format, maxBytes }) {
      const current = await readScope(modelId, scopeId);
      const content = serializePlanningExport(
          buildPlanningExport(current.snapshot, current.profile, { scopeId }),
          format,
        ),
        bytes = Buffer.byteLength(content);
      if (bytes > (maxBytes ?? 262144))
        throw new DomainError(
          "PLANNING_EXPORT_TOO_LARGE",
          "The complete export exceeds maxBytes. Select a smaller scope, increase maxBytes or use the editor download.",
          [],
          413,
        );
      return {
        ...revisionOf(current.snapshot),
        format,
        mimeType: format === "json" ? "application/json" : "application/yaml",
        filename: `${modelId}${scopeId ? `-${scopeId}` : ""}-planning.${format}`,
        bytes,
        content,
      };
    },
  });
}
