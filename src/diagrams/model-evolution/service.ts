import { randomUUID } from "node:crypto";
import {
  type Diagnostic,
  DomainError,
  type ModelDocument,
  type ModelSnapshot,
  type Profile,
} from "../contracts.js";
import { applyOperations, parseChangeSet, validateDocument } from "../domain.js";
import type {
  SourceMutationResult,
  SourceObject,
  SourcePatch,
  StorageBackend,
} from "../dot-local/storage-contracts.js";
import { viewSourceRefreshIds } from "../dynamic-views.js";
import { MAX_MODEL_ENTITIES, MAX_MODEL_RELATIONSHIPS, MAX_MODEL_VIEWS } from "../model-limits.js";
import type { ModelService } from "../service.js";
import { EvolutionArtifactStore } from "./artifact-store.js";
import { artifactChecksum, canonical, digest, equal } from "./canonical.js";
import { getModelChangeRecipe, modelChangeCatalog } from "./catalog.js";
import {
  type CaptureSnapshotRequest,
  type EvolutionApplyRequest,
  type EvolutionApplyResult,
  type EvolutionArtifactSummary,
  type EvolutionCatalog,
  type EvolutionDiff,
  type EvolutionGuard,
  type EvolutionScenario,
  type EvolutionSnapshot,
  type EvolutionStateRef,
  isNativeEntity,
  isNativeRelationship,
  type ModelChangePreview,
  type ModelChangeRequest,
  type ModelEvolutionOptions,
  type NativePatchIntent,
  type OperationChangeRequest,
  type RecipeResult,
  type ScenarioMergeApplyRequest,
  type ScenarioMergePreview,
  type ScenarioMergeRequest,
  type SnapshotCoverage,
} from "./contracts.js";
import { combineDiffs, diffDocuments, diffNativeSources, mergeDocuments } from "./diff.js";
import {
  nativeIntentFromRecords,
  prepareNativePatches,
  projectNativePatches,
} from "./native-adapter.js";
import { assertAuthoredOperations, documentOperations } from "./operations.js";
import { fail, localType, record, validateValues } from "./recipe-helpers.js";

interface State {
  snapshot: ModelSnapshot;
  profile: Profile;
  scenario?: EvolutionScenario;
  nativeSources: Record<string, SourceObject>;
  nativeSchemas: Record<string, Record<string, unknown>>;
  coverage?: SnapshotCoverage;
  lineageSnapshotId?: string;
  scopeIds?: { entities: string[]; relationships: string[]; views: string[] };
}
interface Pending {
  preview: ModelChangePreview | ScenarioMergePreview;
  before: ModelSnapshot;
  profile: Profile;
  nativeSources: Record<string, SourceObject>;
  proposedNativeSources: Record<string, SourceObject>;
  createdAt: number;
  bytes: number;
  result?: EvolutionApplyResult;
}
type MergeMetadata = Pick<
  ScenarioMergePreview,
  | "scenarioId"
  | "scenarioRevision"
  | "scenarioChecksum"
  | "snapshotId"
  | "conflicts"
  | "unresolvedConflictIds"
>;
interface GuardedNativeBackend extends StorageBackend {
  patchSourceGuarded?(
    modelId: string,
    type: string,
    id: string,
    input: SourcePatch & {
      expectedRevision: number;
      expectedModelChecksum: string;
      unsetPaths?: string[][];
    },
  ): Promise<SourceMutationResult & { before: ModelSnapshot }>;
}
const emptyDiff = (): EvolutionDiff => ({
  changes: [],
  counts: { semantic: 0, membership: 0, geometry: 0, definition: 0 },
  complete: true,
});
const diagnostics = (error: unknown): Diagnostic[] =>
  error instanceof DomainError
    ? error.details.length
      ? error.details
      : [{ code: error.code, message: error.message, severity: "error", elementIds: [] }]
    : [
        {
          code: "EVOLUTION_INVALID",
          message: error instanceof Error ? error.message : "Invalid model change.",
          severity: "error",
          elementIds: [],
        },
      ];
const summary = (artifact: EvolutionSnapshot | EvolutionScenario): EvolutionArtifactSummary => ({
  id: artifact.id,
  name: artifact.name,
  createdAt: artifact.createdAt,
  modelId: artifact.modelId,
  checksum: artifact.checksum,
  kind: artifact.kind,
  scope: artifact.coverage.scope,
  modelComplete: artifact.coverage.modelComplete,
  ...(artifact.kind === "scenario"
    ? { revision: artifact.revision, sourceSnapshotId: artifact.sourceSnapshotId }
    : {}),
});
const name = (value: unknown): string => {
  if (typeof value !== "string" || !value.trim() || value.length > 200)
    fail("Supply a name of at most 200 characters.");
  return (value as string).trim();
};

/** Durable artifacts are isolated from native/project stores; live changes use their existing guarded writers. */
export class ModelEvolutionService {
  readonly store: EvolutionArtifactStore;
  readonly options: ModelEvolutionOptions;
  private readonly pending = new Map<string, Pending>();
  private pendingBytes = 0;
  private readonly now: () => number;
  constructor(
    readonly models: ModelService,
    options: ModelEvolutionOptions | string,
  ) {
    this.options = typeof options === "string" ? { artifactDirectory: options } : options;
    this.store = new EvolutionArtifactStore(this.options);
    this.now = this.options.now ?? Date.now;
  }
  private guard(snapshot: ModelSnapshot, request: EvolutionGuard) {
    if (
      !Number.isSafeInteger(request.expectedRevision) ||
      typeof request.expectedChecksum !== "string" ||
      snapshot.document.revision !== request.expectedRevision ||
      snapshot.checksum !== request.expectedChecksum
    )
      throw new DomainError(
        "CONFLICT",
        "The state changed since it was reviewed. Reload and preview again.",
        [],
        409,
      );
  }
  private checkLimits(document: ModelDocument) {
    for (const [field, limit] of [
      ["entities", this.options.maxEntities ?? MAX_MODEL_ENTITIES],
      ["relationships", this.options.maxRelationships ?? MAX_MODEL_RELATIONSHIPS],
      ["views", this.options.maxViews ?? MAX_MODEL_VIEWS],
    ] as const)
      if (Object.keys(document[field]).length > limit)
        throw new DomainError(
          "EVOLUTION_CAPTURE_LIMIT",
          `The state exceeds the ${field} limit (${limit}). Choose a smaller scope.`,
          [],
          413,
        );
  }
  private async live(modelId: string): Promise<State> {
    const snapshot = await this.models.getModel(modelId),
      profile = this.models.getModelProfile(snapshot.document);
    return { snapshot, profile, nativeSources: {}, nativeSchemas: {} };
  }
  private async isolated(scenarioId: string): Promise<State> {
    const scenario = await this.getScenario(scenarioId);
    return {
      snapshot: { document: scenario.document, checksum: scenario.checksum },
      profile: scenario.profile,
      scenario,
      nativeSources: scenario.nativeSources,
      nativeSchemas: scenario.nativeSchemas,
    };
  }
  private catalogState(state: State): EvolutionCatalog {
    return {
      recipes: modelChangeCatalog({ document: state.snapshot.document, profile: state.profile }),
      revision: state.snapshot.document.revision,
      checksum: state.snapshot.checksum,
      objects: [
        ...Object.values(state.snapshot.document.entities).map((entity) => ({
          id: entity.id,
          label: entity.label,
          type: entity.type,
          kind: "entity" as const,
          native: isNativeEntity(entity),
        })),
        ...Object.values(state.snapshot.document.relationships).map((edge) => ({
          id: edge.id,
          label: edge.label ?? edge.id,
          type: edge.type,
          kind: "relationship" as const,
          native: isNativeRelationship(edge, state.profile),
        })),
      ].sort((a, b) => a.id.localeCompare(b.id)),
    };
  }
  async catalog(modelId: string): Promise<EvolutionCatalog> {
    return this.catalogState(await this.live(modelId));
  }
  async catalogForScenario(scenarioId: string): Promise<EvolutionCatalog> {
    return this.catalogState(await this.isolated(scenarioId));
  }
  private async loadNative(state: State, entityIds?: string[]): Promise<void> {
    const backend = this.options.nativeSources;
    for (const entity of Object.values(state.snapshot.document.entities)) {
      if (
        !isNativeEntity(entity) ||
        (entityIds && !entityIds.includes(entity.id)) ||
        state.nativeSources[entity.id]
      )
        continue;
      if (state.scenario)
        throw new DomainError(
          "NATIVE_SOURCE_UNAVAILABLE",
          "This scenario has no captured record for the native object. Live data is never loaded into an isolated scenario.",
          [],
          409,
        );
      if (!backend)
        throw new DomainError(
          "NATIVE_SOURCE_UNAVAILABLE",
          "This model service has no authoritative native source adapter.",
          [],
          409,
        );
      const type = String(entity.properties.sourceType),
        id = String(entity.properties.sourceId),
        source = await backend.getSource(state.snapshot.document.id, type, id);
      if (source.partial || source.checksum !== entity.properties.sourceChecksum)
        throw new DomainError(
          "CONFLICT",
          "A native record is partial or changed during the observation. Refresh before retrying.",
          [],
          409,
        );
      state.nativeSources[entity.id] = structuredClone(source);
      if (!state.nativeSchemas[type])
        state.nativeSchemas[type] = await backend.sourceSchema(state.snapshot.document.id, type);
    }
  }
  private build(
    state: State,
    request: ModelChangeRequest,
  ): { result: RecipeResult; recipe: NonNullable<ModelChangePreview["recipe"]> } {
    const recipe = getModelChangeRecipe(request.recipeId, request.version),
      values = validateValues(recipe.parameters, request.values);
    if (
      !modelChangeCatalog({ document: state.snapshot.document, profile: state.profile }).some(
        (item) => item.id === recipe.id,
      )
    )
      fail(
        "This recipe is not compatible with the captured profile.",
        "MODEL_CHANGE_TYPE_UNAVAILABLE",
      );
    for (const parameter of recipe.parameters) {
      const raw = values[parameter.id];
      if (raw === undefined || !["object", "objects"].includes(parameter.kind)) continue;
      const ids = Array.isArray(raw) ? raw : [raw];
      for (const id of ids) {
        const collection =
          parameter.objectKind === "relationship"
            ? state.snapshot.document.relationships
            : state.snapshot.document.entities;
        const object = collection[String(id)];
        if (!object) fail(`Selected object ${id} is unavailable.`, "MODEL_CHANGE_OBJECT_MISSING");
        if (
          parameter.types?.length &&
          !parameter.types.includes(
            localType(state.profile, object!.type, parameter.objectKind ?? "entity"),
          )
        )
          fail(`${parameter.label} has an incompatible type.`);
      }
    }
    return {
      result: recipe.build({ document: state.snapshot.document, profile: state.profile }, values),
      recipe: { id: recipe.id, version: recipe.version, label: recipe.label },
    };
  }
  private async preview(
    state: State,
    target: ModelChangePreview["target"],
    guard: EvolutionGuard,
    build: () => { result: RecipeResult; recipe?: ModelChangePreview["recipe"] },
    mergeMetadata?: MergeMetadata,
  ): Promise<ModelChangePreview> {
    this.guard(state.snapshot, guard);
    this.checkLimits(state.snapshot.document);
    const base: ModelChangePreview = {
      valid: false,
      target,
      baseRevision: state.snapshot.document.revision,
      baseChecksum: state.snapshot.checksum,
      profileChecksum: digest(state.profile),
      operations: [],
      nativePatches: [],
      diff: emptyDiff(),
      warnings: [],
      diagnostics: [],
      ...mergeMetadata,
    };
    try {
      const { result, recipe } = build();
      base.recipe = recipe;
      base.operations = structuredClone(result.operations);
      base.warnings = result.warnings ?? [];
      base.lineage = result.lineage;
      if (!state.scenario && viewSourceRefreshIds(result.operations).length)
        fail(
          "Source-query changes and refreshes require the reviewed view-update API so their exact derived result stays bound to the preview. Use reviewed view updates, then preview the model change separately.",
          "EVOLUTION_VIEW_REVIEW_REQUIRED",
        );
      assertAuthoredOperations(state.snapshot.document, state.profile, result.operations);
      if (result.operations.length && (result.nativePatches?.length ?? 0) > 0)
        fail(
          "A mixed native-source and semantic batch cannot be committed atomically. Split it into explicitly reviewed changes.",
          "NATIVE_BATCH_UNSUPPORTED",
        );
      await this.loadNative(state, result.nativePatches?.map((patch) => patch.entityId) ?? []);
      const native = await prepareNativePatches(
        state.snapshot.document,
        state.profile,
        result.nativePatches ?? [],
        state.nativeSources,
        state.nativeSchemas,
        state.scenario ? undefined : this.options.nativeSources,
      );
      base.nativePatches = native;
      if (!state.scenario && native.length > 1)
        fail(
          "The live source adapter supports one owning native record per guarded change. Multi-record changes require an atomic subsystem transaction.",
          "NATIVE_BATCH_UNSUPPORTED",
        );
      if (
        !state.scenario &&
        native.length &&
        !(this.options.nativeSources as GuardedNativeBackend | undefined)?.patchSourceGuarded
      )
        fail(
          "Native preview/apply requires a writer that atomically checks the model and owning source checksums.",
          "NATIVE_GUARDED_WRITE_UNAVAILABLE",
        );
      let proposed = structuredClone(state.snapshot.document),
        proposedSources = structuredClone(state.nativeSources);
      if (native.length) {
        const projected = projectNativePatches(
          proposed,
          state.profile,
          native,
          state.nativeSources,
        );
        proposed = projected.document;
        proposedSources = projected.sources;
        proposed.revision++;
      } else if (result.operations.length) {
        const change = parseChangeSet({
          expectedRevision: guard.expectedRevision,
          expectedChecksum: guard.expectedChecksum,
          operations: result.operations,
        });
        if (state.scenario) proposed = applyOperations(proposed, state.profile, change.operations);
        else {
          const checked = await this.models.preview(proposed.id, change);
          base.diagnostics = checked.diagnostics;
          if (
            !checked.valid ||
            !checked.snapshot ||
            checked.diagnostics.some((item) => item.severity === "error")
          )
            return base;
          proposed = checked.snapshot.document;
        }
      }
      this.checkLimits(proposed);
      const errors = validateDocument(proposed, state.profile).filter(
        (item) => item.severity === "error",
      );
      if (errors.length) {
        base.diagnostics.push(...errors);
        return base;
      }
      base.proposed = proposed;
      base.diff = combineDiffs(
        diffDocuments(state.snapshot.document, proposed, this.options.maxChanges),
        diffNativeSources(
          state.snapshot.document,
          state.nativeSources,
          proposedSources,
          this.options.maxChanges,
        ),
        this.options.maxChanges,
      );
      if (native.length)
        base.warnings.push(
          "Native source fields own the change. Old derived relationship occurrences may disappear; refresh saved view sources separately to include the replacement links.",
        );
      base.valid = true;
      this.remember(base, state, proposedSources);
      return structuredClone(base);
    } catch (error) {
      if (error instanceof DomainError && error.code === "CONFLICT") throw error;
      base.valid = false;
      delete base.previewId;
      delete base.expiresAt;
      base.diagnostics.push(...diagnostics(error));
      return base;
    }
  }
  private remember(
    preview: ModelChangePreview,
    state: State,
    proposedSources: Record<string, SourceObject>,
  ) {
    const now = this.now(),
      ttl = this.options.previewTtlMs ?? 15 * 60_000;
    const remove = (id: string) => {
      const item = this.pending.get(id);
      if (item) {
        this.pendingBytes -= item.bytes;
        this.pending.delete(id);
      }
    };
    for (const [id, item] of this.pending) if (now - item.createdAt > ttl) remove(id);
    const payloadBytes = Buffer.byteLength(
      canonical({
        preview,
        before: state.snapshot,
        profile: state.profile,
        nativeSources: state.nativeSources,
        proposedNativeSources: proposedSources,
      }),
    );
    const bytes = payloadBytes * 2; // Reserve the exact result receipt as well as its prepared input.
    if (
      payloadBytes > (this.options.maxPreviewBytes ?? 16 * 1024 * 1024) ||
      bytes > (this.options.maxPendingBytes ?? 64 * 1024 * 1024)
    )
      throw new DomainError(
        "EVOLUTION_PREVIEW_LIMIT",
        "The prepared preview exceeds its byte budget. Choose a smaller model or scenario scope.",
        [],
        413,
      );
    while (
      this.pending.size >= 64 ||
      this.pendingBytes + bytes > (this.options.maxPendingBytes ?? 64 * 1024 * 1024)
    )
      remove(this.pending.keys().next().value!);
    preview.previewId = `preview-${randomUUID()}`;
    preview.expiresAt = new Date(now + ttl).toISOString();
    this.pending.set(preview.previewId, {
      preview: structuredClone(preview),
      before: structuredClone(state.snapshot),
      profile: structuredClone(state.profile),
      nativeSources: structuredClone(state.nativeSources),
      proposedNativeSources: structuredClone(proposedSources),
      createdAt: now,
      bytes,
    });
    this.pendingBytes += bytes;
  }
  async previewChange(modelId: string, request: ModelChangeRequest) {
    const state = await this.live(modelId);
    return this.preview(state, { kind: "live", id: modelId }, request, () =>
      this.build(state, request),
    );
  }
  async previewScenarioChange(scenarioId: string, request: ModelChangeRequest) {
    const state = await this.isolated(scenarioId);
    return this.preview(state, { kind: "scenario", id: scenarioId }, request, () =>
      this.build(state, request),
    );
  }
  async previewOperations(modelId: string, request: OperationChangeRequest) {
    const state = await this.live(modelId);
    return this.preview(state, { kind: "live", id: modelId }, request, () => ({
      result: { operations: parseChangeSet(request).operations },
    }));
  }
  async previewScenarioOperations(scenarioId: string, request: OperationChangeRequest) {
    const state = await this.isolated(scenarioId);
    return this.preview(state, { kind: "scenario", id: scenarioId }, request, () => ({
      result: { operations: parseChangeSet(request).operations },
    }));
  }
  private prepared(target: ModelChangePreview["target"], request: EvolutionApplyRequest): Pending {
    const item = this.pending.get(request.previewId);
    if (!item || this.now() - item.createdAt > (this.options.previewTtlMs ?? 15 * 60_000))
      throw new DomainError(
        "EVOLUTION_PREVIEW_EXPIRED",
        "The prepared preview is unavailable or expired. Preview again.",
        [],
        409,
      );
    if (
      item.preview.target.kind !== target.kind ||
      item.preview.target.id !== target.id ||
      request.expectedRevision !== item.preview.baseRevision ||
      request.expectedChecksum !== item.preview.baseChecksum
    )
      throw new DomainError(
        "EVOLUTION_PREVIEW_MISMATCH",
        "The preview does not match this state and guard.",
        [],
        409,
      );
    return item;
  }
  async applyChange(
    modelId: string,
    request: EvolutionApplyRequest,
  ): Promise<EvolutionApplyResult> {
    const item = this.prepared({ kind: "live", id: modelId }, request);
    if ("scenarioId" in item.preview)
      throw new DomainError(
        "EVOLUTION_MERGE_APPLY_REQUIRED",
        "Use the scenario merge endpoint for this preview.",
        [],
        409,
      );
    return this.applyLive(modelId, request, item);
  }
  private async applyLive(
    modelId: string,
    request: EvolutionApplyRequest,
    item: Pending,
  ): Promise<EvolutionApplyResult> {
    if (item.result) return structuredClone({ ...item.result, replayed: true });
    const current = await this.models.getModel(modelId);
    this.guard(current, request);
    if (digest(this.models.getModelProfile(current.document)) !== item.preview.profileChecksum)
      throw new DomainError("CONFLICT", "The model profile changed after preview.", [], 409);
    if (item.preview.nativePatches.length) {
      const patch = item.preview.nativePatches[0]!,
        backend = this.options.nativeSources as GuardedNativeBackend | undefined;
      if (!backend?.patchSourceGuarded)
        throw new DomainError(
          "NATIVE_GUARDED_WRITE_UNAVAILABLE",
          "Native guarded writer is unavailable.",
          [],
          409,
        );
      const result = await this.models.withMandatoryWrite(modelId, () =>
        backend.patchSourceGuarded!(modelId, patch.sourceType, patch.sourceId, {
          patch: patch.patch,
          expectedChecksum: patch.expectedChecksum,
          expectedRevision: request.expectedRevision,
          expectedModelChecksum: request.expectedChecksum,
          ...(patch.unsetPaths ? { unsetPaths: patch.unsetPaths } : {}),
        }),
      );
      item.result = {
        committed: true,
        before: result.before,
        native: {
          sourceType: patch.sourceType,
          sourceId: patch.sourceId,
          checksum: result.source ? result.source.checksum : result.receipt.checksum,
        },
        ...(result.snapshot
          ? { snapshot: result.snapshot, projection: { status: "fresh" as const } }
          : { projection: result.projection }),
      };
    } else if (!item.preview.operations.length) {
      item.result = { committed: false, before: item.before, snapshot: current };
    } else {
      const snapshot = await this.models.apply(
        modelId,
        {
          expectedRevision: request.expectedRevision,
          expectedChecksum: request.expectedChecksum,
          operations: item.preview.operations,
        },
        { reviewProfileDigest: item.preview.profileChecksum },
      );
      item.result = { committed: true, before: item.before, snapshot };
    }
    return structuredClone(item.result);
  }
  async applyScenarioChange(
    scenarioId: string,
    request: EvolutionApplyRequest,
  ): Promise<EvolutionApplyResult> {
    const item = this.prepared({ kind: "scenario", id: scenarioId }, request);
    if (item.result) return structuredClone({ ...item.result, replayed: true });
    return this.store.lock(scenarioId, async () => {
      const scenario = await this.getScenario(scenarioId);
      this.guard({ document: scenario.document, checksum: scenario.checksum }, request);
      if (digest(scenario.profile) !== item.preview.profileChecksum)
        throw new DomainError("CONFLICT", "Scenario profile changed after preview.", [], 409);
      if (!item.preview.proposed)
        throw new DomainError(
          "EVOLUTION_PREVIEW_INVALID",
          "The preview contains no candidate state.",
        );
      if (!item.preview.operations.length && !item.preview.nativePatches.length)
        return { committed: false, scenario };
      const lineage = [...scenario.lineage, ...(item.preview.lineage ?? [])];
      if (lineage.length > 256)
        throw new DomainError(
          "EVOLUTION_LINEAGE_LIMIT",
          "The scenario lineage limit has been reached; no edits were applied.",
          [],
          413,
        );
      const next: EvolutionScenario = {
        ...scenario,
        document: structuredClone(item.preview.proposed),
        nativeSources: structuredClone(item.proposedNativeSources),
        revision: scenario.revision + 1,
        updatedAt: new Date(this.now()).toISOString(),
        lineage,
        checksum: "",
      };
      next.document.revision = next.revision;
      next.checksum = artifactChecksum(next);
      item.result = { committed: true, scenario: await this.store.replaceScenario(next) };
      return structuredClone(item.result);
    });
  }
  async captureSnapshot(
    modelId: string,
    request: CaptureSnapshotRequest,
  ): Promise<EvolutionSnapshot> {
    const state = await this.live(modelId);
    this.guard(state.snapshot, request);
    name(request.name);
    const observed = {
      entities: Object.keys(state.snapshot.document.entities).length,
      relationships: Object.keys(state.snapshot.document.relationships).length,
      views: Object.keys(state.snapshot.document.views).length,
    };
    const document = structuredClone(state.snapshot.document),
      scope = request.scope;
    if (!scope || !["model", "view"].includes(scope.kind))
      fail("Choose model or view snapshot scope.");
    if (scope.kind === "view") {
      if (typeof scope.viewId !== "string") fail("View snapshot requires a viewId.");
      if (scope.viewId === "@all") document.views = {};
      else {
        const view = document.views[scope.viewId];
        if (!view)
          throw new DomainError("view_not_found", "The snapshot view does not exist.", [], 404);
        const entityIds = new Set(Object.values(view.nodes).map((node) => node.entityId)),
          relationshipIds = new Set(Object.values(view.edges).map((edge) => edge.relationshipId));
        for (const id of relationshipIds) {
          const edge = document.relationships[id];
          if (edge) {
            entityIds.add(edge.sourceId);
            entityIds.add(edge.targetId);
          }
        }
        document.entities = Object.fromEntries(
          Object.entries(document.entities).filter(([id]) => entityIds.has(id)),
        );
        document.relationships = Object.fromEntries(
          Object.entries(document.relationships).filter(([id]) => relationshipIds.has(id)),
        );
        document.views = { [view.id]: view };
        delete document.allLayout;
      }
    }
    this.checkLimits(document);
    state.snapshot = { ...state.snapshot, document };
    const warnings: string[] = [];
    let sourceHealth: SnapshotCoverage["sourceHealth"] = "complete";
    if (this.options.nativeSources || Object.values(document.entities).some(isNativeEntity)) {
      sourceHealth = "unknown";
      if (this.options.nativeSources) {
        try {
          await this.loadNative(state);
          const status = await this.options.nativeSources.storageStatus(modelId);
          const issues = status.issues.filter((issue) => issue.severity !== "info");
          warnings.push(...issues.map((issue) => `${issue.code}: ${issue.message}`).slice(0, 50));
          sourceHealth = issues.length ? "partial" : "complete";
          const nativeIndex =
            record(status.index) && record(status.index.native) ? status.index.native : undefined;
          if (nativeIndex?.complete === false || nativeIndex?.pending === true) {
            sourceHealth = "partial";
            warnings.push("The native inventory reports incomplete or pending source coverage.");
          }
        } catch (error) {
          if (error instanceof DomainError && error.code === "CONFLICT") throw error;
          sourceHealth = "partial";
          warnings.push(
            `Native capture incomplete: ${error instanceof Error ? error.message : "unavailable source"}`,
          );
        }
      } else
        warnings.push(
          "No native source adapter was supplied. Captured graph facts remain readable; native editing is unavailable.",
        );
    }
    const current = await this.models.getModel(modelId);
    this.guard(current, request);
    if (digest(this.models.getModelProfile(current.document)) !== digest(state.profile))
      throw new DomainError("CONFLICT", "The profile changed during capture.", [], 409);
    const captured = {
      entities: Object.keys(document.entities).length,
      relationships: Object.keys(document.relationships).length,
      views: Object.keys(document.views).length,
    };
    const coverage: SnapshotCoverage = {
      scope: structuredClone(scope),
      modelComplete: scope.kind === "model" && sourceHealth === "complete",
      capturedComplete: sourceHealth === "complete",
      sourceHealth,
      captured,
      observed,
      omitted: {
        entities: observed.entities - captured.entities,
        relationships: observed.relationships - captured.relationships,
        views: observed.views - captured.views,
      },
      warnings,
    };
    const artifact: EvolutionSnapshot = {
      schemaVersion: 1,
      kind: "snapshot",
      id: `snapshot-${randomUUID()}`,
      name: name(request.name),
      createdAt: new Date(this.now()).toISOString(),
      ...(request.note !== undefined ? { note: String(request.note).slice(0, 4000) } : {}),
      modelId,
      modelRevision: request.expectedRevision,
      modelChecksum: request.expectedChecksum,
      checksum: "",
      profile: structuredClone(state.profile),
      document,
      coverage,
      nativeSources: state.nativeSources,
      nativeSchemas: state.nativeSchemas,
    };
    artifact.checksum = artifactChecksum(artifact);
    return this.store.create(artifact);
  }
  async getSnapshot(snapshotId: string): Promise<EvolutionSnapshot> {
    const value = await this.store.read(snapshotId);
    if (value.kind !== "snapshot")
      throw new DomainError("EVOLUTION_KIND_INVALID", "Expected a snapshot.", [], 400);
    return value;
  }
  async listSnapshots(modelId: string): Promise<EvolutionArtifactSummary[]> {
    const summaries: EvolutionArtifactSummary[] = [];
    for await (const artifact of this.store.iterate("snapshot", modelId))
      summaries.push(summary(artifact));
    return summaries;
  }
  async createScenario(snapshotId: string, input: { name: string }): Promise<EvolutionScenario> {
    const snapshot = await this.getSnapshot(snapshotId),
      document = structuredClone(snapshot.document);
    document.revision = 0;
    // A scoped capture can retain external navigation lineage as historical evidence; isolated editing starts with only captured parents.
    for (const view of Object.values(document.views))
      if (view.parentViewId && !document.views[view.parentViewId]) delete view.parentViewId;
    const scenario: EvolutionScenario = {
      schemaVersion: 1,
      kind: "scenario",
      id: `scenario-${randomUUID()}`,
      name: name(input.name),
      createdAt: new Date(this.now()).toISOString(),
      updatedAt: new Date(this.now()).toISOString(),
      sourceSnapshotId: snapshot.id,
      modelId: snapshot.modelId,
      revision: 0,
      checksum: "",
      profile: structuredClone(snapshot.profile),
      document,
      coverage: structuredClone(snapshot.coverage),
      nativeSources: structuredClone(snapshot.nativeSources),
      nativeSchemas: structuredClone(snapshot.nativeSchemas),
      lineage: [],
    };
    scenario.checksum = artifactChecksum(scenario);
    return this.store.create(scenario);
  }
  async getScenario(scenarioId: string): Promise<EvolutionScenario> {
    const value = await this.store.read(scenarioId);
    if (value.kind !== "scenario")
      throw new DomainError("EVOLUTION_KIND_INVALID", "Expected a scenario.", [], 400);
    return value;
  }
  async listScenarios(modelId: string): Promise<EvolutionArtifactSummary[]> {
    const summaries: EvolutionArtifactSummary[] = [];
    for await (const artifact of this.store.iterate("scenario", modelId))
      summaries.push(summary(artifact));
    return summaries;
  }
  private async stateRef(ref: EvolutionStateRef): Promise<State> {
    if (ref.kind === "live") return this.live(ref.modelId);
    if (ref.kind === "scenario") {
      const state = await this.isolated(ref.scenarioId),
        baseline = await this.getSnapshot(state.scenario!.sourceSnapshotId);
      return {
        ...state,
        coverage: baseline.coverage,
        lineageSnapshotId: baseline.id,
        scopeIds: {
          entities: [
            ...new Set([
              ...Object.keys(baseline.document.entities),
              ...Object.keys(state.snapshot.document.entities),
            ]),
          ],
          relationships: [
            ...new Set([
              ...Object.keys(baseline.document.relationships),
              ...Object.keys(state.snapshot.document.relationships),
            ]),
          ],
          views: [
            ...new Set([
              ...Object.keys(baseline.document.views),
              ...Object.keys(state.snapshot.document.views),
            ]),
          ],
        },
      };
    }
    if (ref.kind === "snapshot") {
      const artifact = await this.getSnapshot(ref.snapshotId);
      return {
        snapshot: { document: artifact.document, checksum: artifact.checksum },
        profile: artifact.profile,
        nativeSources: artifact.nativeSources,
        nativeSchemas: artifact.nativeSchemas,
        coverage: artifact.coverage,
        lineageSnapshotId: artifact.id,
        scopeIds: {
          entities: Object.keys(artifact.document.entities),
          relationships: Object.keys(artifact.document.relationships),
          views: Object.keys(artifact.document.views),
        },
      };
    }
    throw new DomainError(
      "EVOLUTION_STATE_INVALID",
      "Choose a live model, snapshot, or scenario.",
      [],
      400,
    );
  }
  async compareStates(before: EvolutionStateRef, after: EvolutionStateRef): Promise<EvolutionDiff> {
    const [a, b] = await Promise.all([this.stateRef(before), this.stateRef(after)]),
      left = structuredClone(a.snapshot.document),
      right = structuredClone(b.snapshot.document);
    const partial = [a, b].filter((state) => state.coverage && !state.coverage.modelComplete);
    const sharedBaseline = !!a.lineageSnapshotId && a.lineageSnapshotId === b.lineageSnapshotId;
    if (partial.length) {
      for (const key of ["entities", "relationships", "views"] as const) {
        const scopes = partial.map(
          (state) => new Set(state.scopeIds?.[key] ?? Object.keys(state.snapshot.document[key])),
        );
        for (const document of [left, right])
          document[key] = Object.fromEntries(
            Object.entries(document[key]).filter(([id]) =>
              sharedBaseline
                ? scopes.some((scope) => scope.has(id))
                : scopes.every((scope) => scope.has(id)),
            ),
          ) as never;
      }
      const capturesAllLayout = partial.every(
        (state) =>
          state.coverage!.scope.kind === "model" || state.coverage!.scope.viewId === "@all",
      );
      if (!capturesAllLayout) {
        delete left.allLayout;
        delete right.allLayout;
      } else {
        const entities = new Set([...Object.keys(left.entities), ...Object.keys(right.entities)]),
          relationships = new Set([
            ...Object.keys(left.relationships),
            ...Object.keys(right.relationships),
          ]);
        for (const document of [left, right])
          if (document.allLayout) {
            document.allLayout.nodes = Object.fromEntries(
              Object.entries(document.allLayout.nodes).filter(([id]) => entities.has(id)),
            );
            document.allLayout.edges = Object.fromEntries(
              Object.entries(document.allLayout.edges).filter(([id]) => relationships.has(id)),
            );
            if (document.allLayout.nodeHints)
              document.allLayout.nodeHints = Object.fromEntries(
                Object.entries(document.allLayout.nodeHints).filter(([id]) => entities.has(id)),
              );
          }
      }
    }
    for (const state of [a, b])
      if (!state.coverage && this.options.nativeSources)
        await this.loadNative(state, Object.keys(state === a ? left.entities : right.entities));
    const nativeFor = (
      state: State,
      document: ModelDocument,
      other: State,
      otherDocument: ModelDocument,
    ) =>
      Object.fromEntries(
        Object.entries(state.nativeSources).filter(
          ([id]) =>
            Object.hasOwn(document.entities, id) &&
            (other.nativeSources[id] || !otherDocument.entities[id]),
        ),
      );
    const nativeDiff = diffNativeSources(
      left,
      nativeFor(a, left, b, right),
      nativeFor(b, right, a, left),
      this.options.maxChanges,
    );
    for (const state of [a, b])
      if (!state.coverage) {
        const checked = await this.models.getModel(state.snapshot.document.id);
        this.guard(checked, {
          expectedRevision: state.snapshot.document.revision,
          expectedChecksum: state.snapshot.checksum,
        });
      }
    return {
      ...combineDiffs(
        diffDocuments(left, right, this.options.maxChanges),
        nativeDiff,
        this.options.maxChanges,
      ),
      comparisonScope: partial.length ? "captured-identities" : "whole-model",
      ...(partial.length
        ? {
            warnings: [
              "Comparison is limited to identities covered by both states. Objects outside a partial capture are unknown, not additions or deletions.",
            ],
          }
        : {}),
    };
  }
  async previewScenarioMerge(
    scenarioId: string,
    request: ScenarioMergeRequest = {},
  ): Promise<ScenarioMergePreview> {
    const scenario = await this.getScenario(scenarioId),
      baseline = await this.getSnapshot(scenario.sourceSnapshotId),
      state = await this.live(scenario.modelId);
    if (request.expectedRevision !== undefined || request.expectedChecksum !== undefined)
      this.guard(state.snapshot, {
        expectedRevision: request.expectedRevision!,
        expectedChecksum: request.expectedChecksum!,
      });
    if (
      request.expectedScenarioRevision !== undefined ||
      request.expectedScenarioChecksum !== undefined
    )
      this.guard(
        { document: scenario.document, checksum: scenario.checksum },
        {
          expectedRevision: request.expectedScenarioRevision!,
          expectedChecksum: request.expectedScenarioChecksum!,
        },
      );
    const profileChecksum = digest(state.profile);
    const result: ScenarioMergePreview = {
      valid: false,
      target: { kind: "live", id: scenario.modelId },
      baseRevision: state.snapshot.document.revision,
      baseChecksum: state.snapshot.checksum,
      profileChecksum,
      operations: [],
      nativePatches: [],
      diff: emptyDiff(),
      warnings: [],
      diagnostics: [],
      scenarioId,
      scenarioRevision: scenario.revision,
      scenarioChecksum: scenario.checksum,
      snapshotId: baseline.id,
      conflicts: [],
      unresolvedConflictIds: [],
    };
    try {
      if (
        profileChecksum !== digest(scenario.profile) ||
        profileChecksum !== digest(baseline.profile)
      )
        fail(
          "Pinned profiles differ. Explicitly migrate the scenario before merging.",
          "EVOLUTION_PROFILE_MISMATCH",
        );
      if (
        !equal(baseline.document.profile, scenario.document.profile) ||
        !equal(baseline.document.systems, scenario.document.systems) ||
        baseline.document.name !== scenario.document.name
      )
        fail(
          "Scenario model name or vocabulary pins changed outside the supported operation contract. Migrate those definitions explicitly before merging.",
          "EVOLUTION_DEFINITION_CHANGE_UNSUPPORTED",
        );
      const target = structuredClone(scenario.document),
        origin = structuredClone(baseline.document),
        current = state.snapshot.document;
      // Native graph projections are reconciled only through their owning source records.
      const nativeIds = Object.keys(baseline.nativeSources);
      for (const id of nativeIds) {
        if (origin.entities[id]) target.entities[id] = structuredClone(origin.entities[id]!);
      }
      const nativeEdgeIds = new Set(
        [...Object.values(origin.relationships), ...Object.values(target.relationships)]
          .filter((edge) => isNativeRelationship(edge, state.profile))
          .map((edge) => edge.id),
      );
      const regenerated = new Set(
        [...nativeEdgeIds].filter(
          (id) => origin.relationships[id] && !scenario.document.relationships[id],
        ),
      );
      for (const view of Object.values(target.views)) {
        const originalView = origin.views[view.id];
        if (!originalView) continue;
        for (const occurrence of Object.values(originalView.edges))
          if (
            regenerated.has(occurrence.relationshipId) &&
            !view.edges[occurrence.id] &&
            view.nodes[occurrence.sourceOccurrenceId] &&
            view.nodes[occurrence.targetOccurrenceId]
          ) {
            view.edges[occurrence.id] = structuredClone(occurrence);
            if (originalView.sourceMembership?.edgeIds.includes(occurrence.id)) {
              view.sourceMembership ??= { nodeIds: [], edgeIds: [] };
              if (!view.sourceMembership.edgeIds.includes(occurrence.id))
                view.sourceMembership.edgeIds.push(occurrence.id);
            }
          }
      }
      if (origin.allLayout && target.allLayout)
        for (const id of regenerated)
          if (origin.allLayout.edges[id] && !target.allLayout.edges[id])
            target.allLayout.edges[id] = structuredClone(origin.allLayout.edges[id]!);
      for (const id of nativeEdgeIds) {
        if (origin.relationships[id])
          target.relationships[id] = structuredClone(origin.relationships[id]!);
        else delete target.relationships[id];
      }
      const nativeDoc = (
        document: ModelDocument,
        records: Record<string, SourceObject>,
      ): ModelDocument => ({
        ...structuredClone(document),
        relationships: {},
        views: {},
        allLayout: undefined,
        flexCardTypes: undefined,
        entities: Object.fromEntries(
          Object.entries(records).map(([id, source]) => [
            id,
            {
              id,
              type: "native-capture",
              label: id,
              properties: {},
              metadata: { nativeSource: source.object as import("../contracts.js").ObjectMetadata },
            },
          ]),
        ),
      });
      const liveNative: Record<string, SourceObject> = {};
      for (const id of nativeIds) {
        if (!current.entities[id]) continue;
        await this.loadNative(state, [id]);
        if (state.nativeSources[id]) liveNative[id] = state.nativeSources[id]!;
      }
      const baseNative = nativeDoc(origin, baseline.nativeSources),
        currentNative = nativeDoc(current, liveNative),
        targetNative = nativeDoc(target, scenario.nativeSources);
      const plainInitial = mergeDocuments(origin, current, target, {}, this.options.maxChanges),
        nativeInitial = mergeDocuments(
          baseNative,
          currentNative,
          targetNative,
          {},
          this.options.maxChanges,
        );
      const allConflicts = [...plainInitial.conflicts, ...nativeInitial.conflicts],
        known = new Set(allConflicts.map((conflict) => conflict.id));
      for (const id of Object.keys(request.resolutions ?? {}))
        if (!known.has(id))
          throw new DomainError(
            "EVOLUTION_RESOLUTION_STALE",
            "A resolution no longer corresponds to a current conflict.",
            [],
            409,
          );
      const filter = (ids: string[]) =>
        Object.fromEntries(
          Object.entries(request.resolutions ?? {}).filter(([id]) => ids.includes(id)),
        );
      const plain = mergeDocuments(
        origin,
        current,
        target,
        filter(plainInitial.conflicts.map((c) => c.id)),
        this.options.maxChanges,
      );
      const native = mergeDocuments(
        baseNative,
        currentNative,
        targetNative,
        filter(nativeInitial.conflicts.map((c) => c.id)),
        this.options.maxChanges,
      );
      result.conflicts = [...plain.conflicts, ...native.conflicts];
      result.unresolvedConflictIds = [
        ...plain.unresolvedConflictIds,
        ...native.unresolvedConflictIds,
      ];
      result.diff = diffDocuments(current, plain.document, this.options.maxChanges);
      result.proposed = plain.document;
      if (result.unresolvedConflictIds.length) {
        result.diagnostics.push({
          code: "EVOLUTION_CONFLICTS_UNRESOLVED",
          message: "Choose an explicit resolution for every conflict before applying.",
          severity: "error",
          elementIds: [],
        });
        return result;
      }
      const intents: NativePatchIntent[] = [];
      for (const id of [
        ...new Set([...Object.keys(liveNative), ...Object.keys(native.document.entities)]),
      ]) {
        const previous = liveNative[id],
          object = native.document.entities[id]?.metadata?.nativeSource;
        if (!previous || !record(object)) {
          if (previous || object)
            fail(
              "Native creation or deletion requires its subsystem transaction.",
              "NATIVE_CHANGE_UNSUPPORTED",
            );
          continue;
        }
        if (!equal(previous.object, object))
          intents.push(nativeIntentFromRecords(id, previous, { ...previous, object }));
      }
      // Match the current native transport fields so ordinary operations never attempt to write projections.
      for (const id of nativeIds)
        if (current.entities[id] && plain.document.entities[id])
          plain.document.entities[id] = structuredClone(current.entities[id]!);
      for (const id of [
        ...new Set([
          ...Object.keys(plain.document.relationships),
          ...Object.keys(current.relationships),
        ]),
      ]) {
        const edge = current.relationships[id] ?? plain.document.relationships[id];
        if (edge && isNativeRelationship(edge, state.profile)) {
          if (current.relationships[id])
            plain.document.relationships[id] = structuredClone(current.relationships[id]!);
          else delete plain.document.relationships[id];
        }
      }
      const operations = documentOperations(current, plain.document, state.profile);
      const proposal = await this.preview(
        state,
        result.target,
        { expectedRevision: current.revision, expectedChecksum: state.snapshot.checksum },
        () => ({
          result: {
            operations,
            nativePatches: intents,
            warnings: baseline.coverage.modelComplete
              ? []
              : [
                  "Only captured identities and explicitly added scenario identities are candidates for merging. Uncaptured live objects are preserved unless an explicit dependency conflict resolution changes them.",
                ],
          },
        }),
        {
          scenarioId,
          scenarioRevision: scenario.revision,
          scenarioChecksum: scenario.checksum,
          snapshotId: baseline.id,
          conflicts: result.conflicts,
          unresolvedConflictIds: result.unresolvedConflictIds,
        },
      );
      Object.assign(result, proposal, {
        scenarioId,
        scenarioRevision: scenario.revision,
        scenarioChecksum: scenario.checksum,
        snapshotId: baseline.id,
        conflicts: result.conflicts,
        unresolvedConflictIds: result.unresolvedConflictIds,
      });
      return result;
    } catch (error) {
      if (error instanceof DomainError && error.code === "CONFLICT") throw error;
      result.diagnostics.push(...diagnostics(error));
      return result;
    }
  }
  async applyScenarioMerge(
    scenarioId: string,
    request: ScenarioMergeApplyRequest,
  ): Promise<EvolutionApplyResult> {
    const scenario = await this.getScenario(scenarioId),
      item = this.prepared({ kind: "live", id: scenario.modelId }, request),
      preview = item.preview;
    if (
      !("scenarioId" in preview) ||
      preview.scenarioId !== scenarioId ||
      preview.scenarioRevision !== request.expectedScenarioRevision ||
      preview.scenarioChecksum !== request.expectedScenarioChecksum
    )
      throw new DomainError(
        "EVOLUTION_PREVIEW_MISMATCH",
        "The merge preview does not match this scenario guard.",
        [],
        409,
      );
    if (item.result) return structuredClone({ ...item.result, replayed: true });
    return this.store.lock(scenarioId, async () => {
      const current = await this.getScenario(scenarioId);
      if (
        current.revision !== request.expectedScenarioRevision ||
        current.checksum !== request.expectedScenarioChecksum
      )
        throw new DomainError("CONFLICT", "The scenario changed after merge preview.", [], 409);
      return this.applyLive(current.modelId, request, item);
    });
  }
}

export const createModelEvolutionService = (
  models: ModelService,
  options: ModelEvolutionOptions | string,
): ModelEvolutionService => new ModelEvolutionService(models, options);
