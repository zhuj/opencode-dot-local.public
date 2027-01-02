import { randomUUID } from "node:crypto";
import { lstat, realpath } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { loadDefaultConfig } from "../../config.ts";
import type { FrameworkConfig } from "../../lib/types.ts";
import { type ConfinedDirectory, errorCode } from "../../lib/vault/confined-directory.ts";
import { ConfinedFilesystem } from "../../lib/vault/confined-filesystem.ts";
import { resolveAllowedPath } from "../../lib/vault/index.ts";
import {
  LEGACY_VAULT_EFFECTS,
  type OwnerBoundVaultAdmission,
  probeVaultAdmission,
} from "../../lib/vault/owner-admission.ts";
import { storageSymlinkRoots } from "../../storage-paths.ts";
import {
  classifyLegacyDiagramEdge,
  classifyLegacyDiagramEntity,
  diagramNodeSourceType,
  diagramPrimarySystemId,
} from "../../subsystems/progress/convert.ts";
import { createConversionCoordinationLock } from "../../subsystems/progress/convert-native-lock.ts";
import {
  isRetiredDiagramSystem,
  qualifiedSystemReferenceIds,
  unavailablePinnedSystems,
} from "../composition.js";
import { DomainError } from "../contracts.js";
import { insideMergeRoot } from "../object-merge/native-ownership.js";
import { builtInProfiles } from "../profiles.js";
import { assertSafeId } from "../storage.js";
import {
  discoveredStorageConfig,
  isolatedFrameworkConfig,
  parseSourceData,
  parseStorageConfig,
  STORAGE_CONFIG_FILE,
  type StorageConfig,
} from "./config.js";
import { type DoctorNativeObservation, observeDoctorNative } from "./doctor-native.js";
import {
  convertOwnerBoundDoctorDependencies,
  type OwnerBoundDoctorConversionOutcome,
} from "./doctor-native-conversion.js";
import {
  advanceDoctorManifest,
  type DiagramDoctorFinding,
  type DoctorSnapshot,
  planViewRepairs,
  readDoctorSnapshot,
  type ViewRepair,
} from "./doctor-plan.js";
import {
  assertChildSourceScope,
  inventoryModelParent,
  modelQuota,
  projectPrimaryId,
} from "./model-admission.js";
import {
  assertUnmarkedDiagramRoute,
  openModelDirectory,
  probeDiagramVault,
  withModelChild,
} from "./mount-paths.js";
import {
  type DoctorPublicationPhase,
  hashSource,
  SOURCE_FILE_MAX_BYTES,
  type SourceChange,
  SourceFiles,
} from "./source-files.js";
import { nativeId } from "./source-identities.js";
import { ownsDiagramSource, ownsProjectModelSource } from "./source-ownership.js";

export type { DiagramDoctorFinding } from "./doctor-plan.js";

export interface DiagramDoctorRepair {
  storageId: string;
  path: string;
  backupPath: string;
  removedNodeIds: string[];
  removedEdgeIds: string[];
  removedHintIds: string[];
  removedMembershipIds: string[];
}

export interface DiagramDoctorReport {
  version: 1;
  status: "ok" | "repaired" | "findings" | "blocked" | "not-applicable";
  findings: DiagramDoctorFinding[];
  repairs: DiagramDoctorRepair[];
  storageCount: number;
  recoveredTransactions: number;
  /** Per-storage diagnosis roots (R3-E8): native source root + storage dir per storage id. */
  storages?: readonly {
    readonly id: string;
    readonly storagePath: string;
    readonly sourceRoot: string;
  }[];
}

export interface DiagramDoctorOptions {
  projectRoot: string;
  storagePaths?: readonly string[];
  projectModel?: DoctorProjectModelSelection;
  config?: FrameworkConfig;
  repair: boolean;
  /** Automatic maintenance leaves interrupted journals for explicitly requested recovery. */
  recoverInterrupted?: boolean;
  signal?: AbortSignal;
  /** Internal staged primary-model effect route; diagnosis does not use it. */
  ownerBoundPresentation?: true;
  ownerAdmission?: OwnerBoundVaultAdmission;
  /** Internal staged result handoff, used only after the explicit primary is admitted. */
  onOwnerBoundNativeConversion?: (outcome: OwnerBoundDoctorConversionOutcome) => void;
  /** Internal handoff of the verified source owner; configuration is not part of the report. */
  onNativeSourceOwner?: (owner: DoctorNativeSourceOwner) => void;
}

export interface DoctorNativeSourceOwner {
  readonly storageId: string;
  readonly storagePath: string;
  readonly config: FrameworkConfig;
  readonly withEffectLease: <T>(work: (verify: () => Promise<void>) => Promise<T>) => Promise<T>;
}

interface Target {
  path: string;
  primary: boolean;
  trustRuntime: boolean;
  allowedRoots?: readonly string[];
  childId?: string;
  primaryId?: string;
  objectRoot?: string;
  verifyParent?: () => Promise<void>;
  verifyAdmission?: () => Promise<void>;
  expectedAdmission?: StorageConfig;
}

interface ProjectModelTarget extends Target {
  readonly verifyParent: () => Promise<void>;
  readonly verifyAdmission: () => Promise<void>;
}

/** An in-process selection receipt. No directory handles survive selection. */
export interface DoctorProjectModelSelection {
  readonly projectRoot: string;
  readonly storagePath: string;
  readonly withAdmission: <T>(work: (target: ProjectModelTarget) => Promise<T>) => Promise<T>;
}

interface ProjectModelEvidence {
  readonly state: string;
  readonly directories: readonly [state: string, parent: string, model: string];
  readonly primaryId: string;
  readonly manifest: StorageConfig;
}

function fail(code: string, message: string): never {
  throw new DomainError(code, message, [], 409);
}

const fixedMessages: Record<string, string> = {
  SOURCE_RECOVERY_REQUIRED:
    "An interrupted source transaction was retained. Run doctor without --check to finish its guarded recovery.",
  SHARED_GRAPH_RECOVERY_REQUIRED:
    "A shared graph transaction was retained. Run diagram-recover --storage with the exact project state directory, then retry Doctor.",
  PROJECT_JOURNAL_RECOVERY_REQUIRED:
    "A project-root transaction was retained. Stop project writers and run diagram-recover --storage for the owning project model with the original writer configuration (use --config when needed), then retry Doctor.",
  PRIMARY_MODEL_RECOVERY_REQUIRED:
    "The primary model has an interrupted transaction. Recover that exact model with diagram-recover --storage before retrying Doctor.",
  NATIVE_REPAIR_LOCK_UNAVAILABLE:
    "Doctor could not acquire the configured native writer lock. Stop or wait for native writers, check the storage lock configuration, and retry repair.",
  DOCTOR_PROJECT_MODEL_PATH_REQUIRED:
    "This model path has no proven project owner. Use the logical .local/models/<id> path, or name the owning project with --project.",
  STORAGE_ADMISSION_CHANGED:
    "The selected model directory, identity, or source binding changed. Retry Doctor after source activity stops.",
  SOURCE_RECOVERY_CONFLICT:
    "A source differs from both journal versions. Its journal and original contents were retained; inspect the conflicting source before recovery.",
  SOURCE_RECOVERY_CORRUPT:
    "The pending source journal is invalid. It was retained for manual recovery; no stale-placement cleanup was attempted.",
  SOURCE_BUSY: "Another writer holds this storage. Retry doctor after that operation completes.",
  INVALID_SOURCE_PATH:
    "A source or backup path is unsafe or redirected. Restore its intended path before repair.",
  INVALID_STORAGE_PATH:
    "The model storage route changed or is unsafe. Restore its intended directory before repair.",
  INVALID_SOURCE_FILE:
    "A diagram source has invalid JSON or YAML. Repair its syntax before automatic cleanup.",
  INVALID_STORAGE_CONFIG:
    "The model manifest is invalid. Restore its configuration before automatic cleanup.",
  invalid_document:
    "A diagram source has an invalid schema. Repair its fields before automatic cleanup.",
  SOURCE_READ_FAILED:
    "A source file could not be read. Restore source access before automatic cleanup.",
  SOURCE_CHANGED:
    "Source files changed during diagnosis. No planned cleanup was committed; run doctor again after the writer settles.",
  PATH: "A source or backup path is unsafe. No planned cleanup was committed.",
};

function failure(error: unknown, storageId?: string): DiagramDoctorFinding {
  const code =
    errorCode(error) ?? (error instanceof DomainError ? error.code : "DIAGRAM_DOCTOR_FAILED");
  const message =
    fixedMessages[code] ??
    (error instanceof DomainError
      ? error.message
      : "Diagram storage could not be safely diagnosed or repaired. Check access and source integrity, then retry.");
  return { code, severity: "error", message, ...(storageId ? { storageId } : {}) };
}

async function exists(path: string): Promise<boolean> {
  try {
    await lstat(path);
    return true;
  } catch (error) {
    if (errorCode(error) === "ENOENT") return false;
    throw error;
  }
}

function sameInputs(
  before: DoctorSnapshot,
  nativeBefore: DoctorNativeObservation,
  after: DoctorSnapshot,
  nativeAfter: DoctorNativeObservation,
): void {
  if (
    before.fingerprint !== after.fingerprint ||
    nativeBefore.fingerprint !== nativeAfter.fingerprint
  )
    fail("SOURCE_CHANGED", fixedMessages.SOURCE_CHANGED);
}

const conversionPointer =
  "Convert explicitly with diagram_planning_convert_apply; doctor reports legacy planning artifacts and never writes native sources.";

/**
 * Legacy diagram/native artifacts that only the explicit conversion apply
 * may rewrite. Doctor is source-only (no mounting, diagram-file backups
 * only), so these are findings in both modes and suppress view repairs for
 * the storage instead of committing around them.
 */
/**
 * RETIRED_SYSTEM_PIN: explicit manifest pins composition cannot resolve
 * (same availability semantics as the editor). A pin with no artifacts
 * (qualified types, or bare types when it is the primary pin) is a
 * repairable warning; a pin still in use is an error and is never
 * unpinned by doctor.
 */
function retiredSystemPinFindings(
  snapshot: DoctorSnapshot,
  storageId: string,
): {
  readonly findings: DiagramDoctorFinding[];
  readonly repairableSystemIds: string[];
} {
  const pins: { id: string; version: string }[] = [];
  const seen = new Set<string>();
  for (const pin of [snapshot.config.modeler.profile, ...(snapshot.config.modeler.systems ?? [])]) {
    if (seen.has(pin.id)) continue;
    seen.add(pin.id);
    pins.push({ id: pin.id, version: pin.version });
  }
  const unavailable = unavailablePinnedSystems(pins, builtInProfiles);
  if (unavailable.length === 0) return { findings: [], repairableSystemIds: [] };
  const document = snapshot.document;
  const primarySystemId = diagramPrimarySystemId(snapshot.config);
  const findings: DiagramDoctorFinding[] = [];
  const repairableSystemIds: string[] = [];
  for (const pin of unavailable) {
    const usedIds = qualifiedSystemReferenceIds(document, pin.id);
    if (usedIds.length === 0 && primarySystemId === pin.id) {
      const legacyBareRecorder = (typeId: string): boolean =>
        !typeId.includes(":") &&
        (pin.id === "dependencies" || pin.id === "planning"
          ? classifyLegacyDiagramEntity({ type: typeId } as never, undefined, pin.id) !==
              undefined ||
            classifyLegacyDiagramEdge({ type: typeId } as never, undefined, pin.id) !== undefined
          : true);
      for (const entity of Object.values(document.entities))
        if (legacyBareRecorder(entity.type)) usedIds.push(entity.id);
      for (const relationship of Object.values(document.relationships))
        if (legacyBareRecorder(relationship.type)) usedIds.push(relationship.id);
    }
    const isPrimaryPin = pin.id === snapshot.config.modeler.profile.id;
    // R4-E4: automatic unpinning is limited to the explicit retired set.
    // Any other unavailable pin may belong to an operator profile
    // directory doctor cannot see, so it is reported, never removed.
    const repairable = usedIds.length === 0 && !isPrimaryPin && isRetiredDiagramSystem(pin.id);
    if (repairable) repairableSystemIds.push(pin.id);
    findings.push({
      code: "RETIRED_SYSTEM_PIN",
      severity: repairable ? "warning" : "error",
      storageId,
      path: STORAGE_CONFIG_FILE,
      systemId: pin.id,
      repairable,
      message: repairable
        ? `System "${pin.id}" version "${pin.version}" is pinned but unavailable and unused by this model; doctor --repair removes the pin.`
        : usedIds.length > 0
          ? `System "${pin.id}" version "${pin.version}" is pinned, unavailable, and still used by ${usedIds.length} artifact(s); convert them (diagram conversion) before unpinning. Doctor never unpins a system in use.`
          : `System "${pin.id}" version "${pin.version}" is pinned but unavailable to doctor's built-in catalog and not in its retired set; it may be an operator profile. Doctor reports it and never removes it automatically.`,
      ...(usedIds.length ? { elementIds: usedIds } : {}),
    });
  }
  return { findings, repairableSystemIds };
}

function legacyConversionFindings(
  snapshot: DoctorSnapshot,
  native: DoctorNativeObservation,
  storageId: string,
): DiagramDoctorFinding[] {
  const findings: DiagramDoctorFinding[] = [];
  const primarySystemId = diagramPrimarySystemId(snapshot.config);
  const document = snapshot.document;
  const backed = (entityId: string): boolean => {
    const entity = document.entities[entityId];
    const sourceType = entity?.properties.sourceType,
      sourceId = entity?.properties.sourceId;
    return (
      typeof sourceType === "string" &&
      typeof sourceId === "string" &&
      native.nodes.has(nativeId(sourceType, sourceId))
    );
  };
  const convertibleEndpoint = (entityId: string): boolean =>
    backed(entityId) ||
    (document.entities[entityId] !== undefined &&
      classifyLegacyDiagramEntity(document.entities[entityId]!, undefined, primarySystemId) !==
        undefined);
  for (const entity of Object.values(document.entities)) {
    const kind = classifyLegacyDiagramEntity(entity, undefined, primarySystemId);
    if (!kind || backed(entity.id)) continue;
    const reached =
      kind === "milestone" &&
      (entity.properties.state === "reached" || entity.properties.status === "completed");
    const evidence =
      typeof entity.properties.evidence === "string" ? entity.properties.evidence : undefined;
    if (reached && !evidence?.trim()) {
      findings.push({
        code: "LEGACY_PLANNING_UNCONVERTIBLE",
        severity: "error",
        storageId,
        message: `Reached milestone ${entity.id} has no evidence note, so it cannot become a completed native milestone. ${conversionPointer}`,
        elementIds: [entity.id],
      });
      continue;
    }
    findings.push({
      code: "LEGACY_PLANNING_CONVERTIBLE",
      severity: "warning",
      storageId,
      message: `Legacy diagram ${kind} ${entity.id} can convert to a native ${diagramNodeSourceType[kind]} source. ${conversionPointer}`,
      elementIds: [entity.id],
    });
  }
  for (const relationship of Object.values(document.relationships)) {
    const edgeKind = classifyLegacyDiagramEdge(relationship, undefined, primarySystemId);
    if (edgeKind !== "dependsOn" && edgeKind !== "precedes" && edgeKind !== "requires") continue;
    if (
      !convertibleEndpoint(relationship.sourceId) ||
      !convertibleEndpoint(relationship.targetId)
    ) {
      findings.push({
        code: "LEGACY_PLANNING_UNCONVERTIBLE",
        severity: "error",
        storageId,
        message: `Legacy ${edgeKind} relationship ${relationship.id} has an endpoint that cannot resolve to a native source. ${conversionPointer}`,
        elementIds: [relationship.id, relationship.sourceId, relationship.targetId],
      });
      continue;
    }
    const decision = String(relationship.properties.decision ?? "pending");
    const evidence = relationship.properties.evidence;
    if (
      edgeKind === "requires" &&
      decision !== "pending" &&
      !(typeof evidence === "string" && evidence.trim())
    ) {
      findings.push({
        code: "LEGACY_PLANNING_UNCONVERTIBLE",
        severity: "error",
        storageId,
        message: `Legacy requires relationship ${relationship.id} records a ${decision} decision without evidence. ${conversionPointer}`,
        elementIds: [relationship.id],
      });
      continue;
    }
    findings.push({
      code: "LEGACY_PLANNING_CONVERTIBLE",
      severity: "warning",
      storageId,
      message: `Legacy ${edgeKind} relationship ${relationship.id} can convert to native relations. ${conversionPointer}`,
      elementIds: [relationship.id, relationship.sourceId, relationship.targetId],
    });
  }
  for (const legacy of native.legacyNativeDependsOn)
    findings.push({
      code: "LEGACY_NATIVE_DEPENDS_ON",
      severity: "warning",
      storageId,
      path: legacy.path,
      message: `Native work item ${legacy.id} still carries string[] relations.dependsOn. Convert with doctor --repair (backed up, claimed records refused) or progress_convert_apply after progress_convert_preview; doctor --check never writes native sources.`,
      elementIds: [legacy.id],
      checksum: legacy.checksum,
    });
  return findings;
}

function repairableFinding(repair: ViewRepair, storageId: string): DiagramDoctorFinding {
  return {
    code: "ORPHAN_VIEW_PLACEMENTS",
    severity: "warning",
    storageId,
    path: repair.file.path,
    viewId: repair.file.key,
    message:
      "This view contains provably missing placements, dangling edge endpoints, hints or generated memberships. Run doctor without --check to back up and repair them.",
    elementIds: [
      ...new Set([
        ...repair.removedNodeIds,
        ...repair.removedEdgeIds,
        ...repair.removedHintIds,
        ...repair.removedMembershipIds,
      ]),
    ],
  };
}

function backupManifest(
  directory: string,
  snapshot: DoctorSnapshot,
  originals: readonly DoctorSnapshot["manifest"][],
  changes: readonly SourceChange[],
) {
  return `${JSON.stringify(
    {
      schema: "diagram-doctor-backup/v1",
      storageId: snapshot.config.modeler.id,
      createdAt: new Date().toISOString(),
      beforeRevision: snapshot.config.modeler.revision,
      afterRevision: snapshot.config.modeler.revision + 1,
      files: originals.map((file) => ({
        path: file.path,
        backupPath: `${directory}/${file.path}`,
        beforeChecksum: file.checksum,
        afterChecksum: hashSource(changes.find((change) => change.path === file.path)!.contents!),
      })),
    },
    null,
    2,
  )}\n`;
}

function recordViewRepairs(
  report: DiagramDoctorReport,
  storageId: string,
  backupDirectory: string,
  planned: readonly ViewRepair[],
): void {
  report.repairs.push(
    ...planned.map((repair) => ({
      storageId,
      path: repair.file.path,
      backupPath: `${backupDirectory}/${repair.file.path}`,
      removedNodeIds: repair.removedNodeIds,
      removedEdgeIds: repair.removedEdgeIds,
      removedHintIds: repair.removedHintIds,
      removedMembershipIds: repair.removedMembershipIds,
    })),
  );
}

/** Write all exact backups before publishing any source change. Existing editor recovery understands the unchanged journal format. */
async function backupChanges(
  root: string,
  snapshot: DoctorSnapshot,
  planned: readonly ViewRepair[],
  changes: readonly SourceChange[],
  { verify, signal }: { verify: () => Promise<void>; signal?: AbortSignal },
): Promise<string> {
  const admission = await probeVaultAdmission({ vaultPath: root });
  if (admission.kind !== "legacy-unmarked") {
    await admission.close();
    throw new DomainError(
      "VAULT_PUBLICATION_REFUSED",
      "Doctor backups require an unmarked storage route.",
      [],
      409,
    );
  }
  const directory = `.doctor-backups/${randomUUID()}`;
  const backups = new ConfinedFilesystem(root, {
    createRoot: false,
    maxFileBytes: SOURCE_FILE_MAX_BYTES,
    verifyMutation: verify,
    [LEGACY_VAULT_EFFECTS]: admission,
  });
  try {
    await backups.initialize();
    const originals = [snapshot.manifest, ...planned.map((repair) => repair.file)];
    for (const file of originals) {
      signal?.throwIfAborted();
      await backups.write(
        `${directory}/${file.path}`,
        file.contents,
        { expectedChecksum: null },
        signal,
      );
    }
    await backups.write(
      `${directory}/manifest.json`,
      backupManifest(directory, snapshot, originals, changes),
      { expectedChecksum: null },
      signal,
    );
    return directory;
  } finally {
    try {
      await backups.close();
    } finally {
      await admission.close();
    }
  }
}

/** A repair may advance the revision, but cannot change the admitted graph route. */
export function assertDoctorModelAdmission(admitted: StorageConfig, current: StorageConfig): void {
  const before = admitted.modeler.sourceScope;
  const after = current.modeler.sourceScope;
  if (
    admitted.modeler.id !== current.modeler.id ||
    admitted.modeler.managedBy !== current.modeler.managedBy ||
    admitted.root !== current.root ||
    before?.kind !== after?.kind ||
    (before?.kind === "project" &&
      after?.kind === "project" &&
      before.primaryModelId !== after.primaryModelId)
  ) {
    fail("STORAGE_ADMISSION_CHANGED", fixedMessages.STORAGE_ADMISSION_CHANGED);
  }
}

function admitDoctorManifest(
  target: Target,
  contents: string | undefined,
  physical: string,
): StorageConfig {
  if (contents === undefined) {
    fail(
      "MISSING_STORAGE_CONFIG",
      "Restore model.yaml or use explicit diagram recovery before repair.",
    );
  }
  if (target.childId) {
    const config = discoveredStorageConfig(contents, physical, target.childId);
    if (!config)
      fail(
        "STORAGE_ADMISSION_CHANGED",
        "The selected child model is not admitted for project repair.",
      );
    assertChildSourceScope(config, target.primaryId);
    return config;
  }
  const config = parseStorageConfig(contents, physical, target.trustRuntime);
  if (target.primary && config.modeler.id !== basename(physical)) {
    fail("INVALID_STORAGE_PATH", fixedMessages.INVALID_STORAGE_PATH);
  }
  if (config.modeler.sourceScope) {
    fail(
      "SOURCE_SCOPE_MISMATCH",
      "This selected model has a child source binding. Run doctor from its owning project instead.",
    );
  }
  return config;
}

function projectRootForDoctorModel(storage: string): string | undefined {
  const parent = dirname(resolve(storage));
  const state = dirname(parent);
  return basename(parent) === "models" && basename(state) === ".local" ? dirname(state) : undefined;
}

async function directoryIdentity(directory: ConfinedDirectory): Promise<string> {
  const { dev, ino } = await directory.handle.stat({ bigint: true });
  return `${dev}:${ino}`;
}

interface ProjectModelRoute {
  readonly projectRoot: string;
  readonly storage: string;
  readonly physicalSelection?: string;
  readonly expected?: ProjectModelEvidence;
}

async function withDoctorProjectModel<T>(
  { projectRoot, storage, physicalSelection, expected }: ProjectModelRoute,
  work: (target: ProjectModelTarget, evidence: ProjectModelEvidence) => Promise<T>,
): Promise<T> {
  const id = basename(storage);
  assertSafeId(id);
  const statePath = join(projectRoot, ".local");
  const allowedRoots = storageSymlinkRoots(projectRoot);
  const resolveState = () => resolveAllowedPath(statePath, allowedRoots, { allowMissing: false });
  const state = await resolveState();
  const stateDirectory = await openModelDirectory(state);
  try {
    return await withModelChild(stateDirectory, { id: "models" }, (parent) =>
      withModelChild(parent, { id }, async (model) => {
        if (physicalSelection !== undefined && model.absolute !== physicalSelection)
          fail(
            "DOCTOR_PROJECT_MODEL_PATH_REQUIRED",
            fixedMessages.DOCTOR_PROJECT_MODEL_PATH_REQUIRED,
          );
        const directories = [
          await directoryIdentity(stateDirectory),
          await directoryIdentity(parent),
          await directoryIdentity(model),
        ] as const;
        if (
          expected &&
          (state !== expected.state ||
            directories.some((identity, index) => identity !== expected.directories[index]))
        )
          fail("STORAGE_ADMISSION_CHANGED", fixedMessages.STORAGE_ADMISSION_CHANGED);
        const verifyParent = async () => {
          if ((await resolveState()) !== state)
            fail("INVALID_STORAGE_PATH", fixedMessages.INVALID_STORAGE_PATH);
          await stateDirectory.verify();
          await parent.verify();
          await model.verify();
        };
        const primaryId = await projectPrimaryId(parent);
        if (!primaryId) fail("SOURCE_SCOPE_MISMATCH", "The primary project model is missing.");
        if (expected && primaryId !== expected.primaryId)
          fail("STORAGE_ADMISSION_CHANGED", fixedMessages.STORAGE_ADMISSION_CHANGED);
        const target: Target = {
          path: model.absolute,
          primary: id === primaryId,
          trustRuntime: false,
          ...(id !== primaryId ? { childId: id, primaryId, objectRoot: state } : {}),
          verifyParent,
        };
        const reader = new SourceFiles(model.absolute, {
          existing: true,
          verifyRoot: verifyParent,
        });
        const readAdmission = async () =>
          admitDoctorManifest(target, await reader.read(STORAGE_CONFIG_FILE), model.absolute);
        const manifest = await readAdmission();
        if (expected) assertDoctorModelAdmission(expected.manifest, manifest);
        return work(
          {
            ...target,
            expectedAdmission: manifest,
            verifyParent,
            verifyAdmission: async () => {
              assertDoctorModelAdmission(manifest, await readAdmission());
              if ((await projectPrimaryId(parent)) !== primaryId)
                fail("STORAGE_ADMISSION_CHANGED", fixedMessages.STORAGE_ADMISSION_CHANGED);
            },
          },
          { state, directories, primaryId, manifest },
        );
      }),
    );
  } finally {
    await stateDirectory.close();
  }
}

/** Normalize only a direct model under an authorized project state route, without writes. */
export async function selectDoctorProjectModel(
  owner: string | (() => Promise<string>),
  requested: string,
): Promise<DoctorProjectModelSelection | undefined> {
  const storage = resolve(requested);
  const hasManifest = () =>
    exists(join(storage, STORAGE_CONFIG_FILE)).catch((error: unknown) => {
      if (errorCode(error) === "ENOTDIR") return false;
      throw error;
    });
  if (basename(dirname(storage)) !== "models") {
    // A standalone path is not an alternate name for a direct project model.
    if ((await hasManifest()) && basename(dirname(await realpath(storage))) === "models")
      fail("DOCTOR_PROJECT_MODEL_PATH_REQUIRED", fixedMessages.DOCTOR_PROJECT_MODEL_PATH_REQUIRED);
    return;
  }
  let projectRoot = resolve(typeof owner === "string" ? owner : await owner());
  const id = basename(storage);
  const logicalState = join(projectRoot, ".local");
  let physicalSelection: string | undefined;
  if (storage !== join(logicalState, "models", id)) {
    if (!(await hasManifest())) return;
    const state = await resolveAllowedPath(logicalState, storageSymlinkRoots(projectRoot), {
      allowMissing: false,
    }).catch((error: unknown) => {
      if (["PATH", "CONFIG", "ENOENT", "ENOTDIR"].includes(errorCode(error) ?? "")) return;
      throw error;
    });
    if (state && storage === join(state, "models", id)) {
      physicalSelection = storage;
    } else {
      // A physical state may itself be named .local. Only a logical link can
      // identify a different owner when no project was explicitly selected.
      const linkedOwner =
        typeof owner === "function" ? projectRootForDoctorModel(storage) : undefined;
      if (!linkedOwner || !(await lstat(join(linkedOwner, ".local"))).isSymbolicLink())
        fail(
          "DOCTOR_PROJECT_MODEL_PATH_REQUIRED",
          fixedMessages.DOCTOR_PROJECT_MODEL_PATH_REQUIRED,
        );
      projectRoot = linkedOwner;
    }
  }
  const logicalStorage = join(projectRoot, ".local", "models", id);
  return withDoctorProjectModel(
    {
      projectRoot,
      storage: logicalStorage,
      ...(physicalSelection === undefined ? {} : { physicalSelection }),
    },
    async (_target, evidence) =>
      Object.freeze({
        projectRoot,
        storagePath: logicalStorage,
        withAdmission: <T>(work: (target: ProjectModelTarget) => Promise<T>) =>
          withDoctorProjectModel(
            { projectRoot, storage: logicalStorage, expected: evidence },
            work,
          ),
      }),
  );
}

async function withCleanDoctorLease<T>(
  owner: SourceFiles,
  work: () => Promise<T>,
  pending: () => never,
  existingJournal?: true,
): Promise<T> {
  let entered = false;
  try {
    return await owner.withLock(
      () => {
        entered = true;
        return work();
      },
      { recover: false, ...(existingJournal ? { existingJournal } : {}) },
    );
  } catch (error) {
    if (!entered && errorCode(error) === "SOURCE_RECOVERY_REQUIRED") pending();
    throw error;
  }
}

function projectJournalGuard(projectRoot: string, graphRoot: string, nativeRoot: string) {
  const owner = new SourceFiles(projectRoot, { existing: true });
  // Match the project's joint writer: take this lease only for sibling vaults
  // within the same project. A pending journal with any other configuration
  // still requires the operator to identify the original writer's configuration.
  const usesProjectLease =
    graphRoot !== owner.root &&
    !insideMergeRoot(graphRoot, nativeRoot) &&
    insideMergeRoot(projectRoot, graphRoot) &&
    insideMergeRoot(projectRoot, nativeRoot);
  const pending = () =>
    fail("PROJECT_JOURNAL_RECOVERY_REQUIRED", fixedMessages.PROJECT_JOURNAL_RECOVERY_REQUIRED);
  const check = async () => {
    if (await owner.hasPendingTransaction()) pending();
  };
  return {
    check,
    async run<T>(work: () => Promise<T>): Promise<T> {
      await check();
      return usesProjectLease ? withCleanDoctorLease(owner, work, pending) : work();
    },
  };
}

interface DoctorEffectSources {
  readonly model: SourceFiles;
  readonly graph: SourceFiles | undefined;
  readonly primary: SourceFiles | undefined;
  readonly project: ReturnType<typeof projectJournalGuard> | undefined;
}

const sharedRecoveryRequired = () =>
  fail("SHARED_GRAPH_RECOVERY_REQUIRED", fixedMessages.SHARED_GRAPH_RECOVERY_REQUIRED);

function withDoctorEffectLeases<T>(
  sources: DoctorEffectSources,
  recoverModel: boolean,
  work: () => Promise<T>,
  existingJournal?: true,
): Promise<T> {
  const model = () =>
    sources.model.withLock(work, {
      recover: recoverModel,
      ...(existingJournal ? { existingJournal } : {}),
    });
  const primary = () =>
    sources.primary
      ? withCleanDoctorLease(sources.primary, model, () =>
          fail("PRIMARY_MODEL_RECOVERY_REQUIRED", fixedMessages.PRIMARY_MODEL_RECOVERY_REQUIRED),
        )
      : model();
  const graph = () =>
    sources.graph
      ? withCleanDoctorLease(sources.graph, primary, sharedRecoveryRequired, existingJournal)
      : primary();
  return sources.project ? sources.project.run(graph) : graph();
}

async function withNativeRepairFence<T>(
  config: FrameworkConfig | undefined,
  scope: { readonly projectRoot: string; readonly signal?: AbortSignal },
  work: (verify: () => Promise<void>) => Promise<T>,
): Promise<T> {
  const unavailable = () =>
    fail("NATIVE_REPAIR_LOCK_UNAVAILABLE", fixedMessages.NATIVE_REPAIR_LOCK_UNAVAILABLE);
  scope.signal?.throwIfAborted();
  const lock = config
    ? await createConversionCoordinationLock(
        {
          ...config,
          sync: {
            ...config.sync,
            allowedSymlinkRoots: config.sync.allowedSymlinkRoots ?? [scope.projectRoot],
          },
        },
        scope.projectRoot,
      )
    : undefined;
  if (!lock) return unavailable();
  let entered = false;
  try {
    return await lock.lock(() => {
      entered = true;
      return work(lock.verify);
    }, scope.signal);
  } catch (error) {
    scope.signal?.throwIfAborted();
    if (!entered) unavailable();
    throw error;
  } finally {
    await lock.close();
  }
}

/** Source-only doctor: no model mounting, schema initialization, providers, indexes, or watchers. */
export async function runDiagramDoctor(
  options: DiagramDoctorOptions,
): Promise<DiagramDoctorReport> {
  const report: DiagramDoctorReport = {
    version: 1,
    status: "not-applicable",
    findings: [],
    repairs: [],
    storageCount: 0,
    recoveredTransactions: 0,
  };
  const projectRoot = resolve(options.projectRoot);
  const staged = options.ownerBoundPresentation === true;
  const seenPaths = new Set<string>(),
    seenIds = new Set<string>();
  let projectConfig = options.config;

  async function inspect(
    target: Target,
    selection?: DoctorProjectModelSelection,
  ): Promise<DoctorSnapshot | undefined> {
    let storageId: string | undefined;
    let effect: { directory: string; phase?: DoctorPublicationPhase } | undefined;
    try {
      options.signal?.throwIfAborted();
      await target.verifyParent?.();
      const logical = resolve(target.path);
      const route = () =>
        target.allowedRoots
          ? resolveAllowedPath(logical, target.allowedRoots, { allowMissing: false })
          : realpath(logical);
      const physical = await route();
      if ((target.childId || target.verifyParent) && physical !== logical)
        fail("INVALID_STORAGE_PATH", fixedMessages.INVALID_STORAGE_PATH);
      if (seenPaths.has(physical)) return;
      seenPaths.add(physical);
      const directory = await openModelDirectory(physical);
      try {
        const verify = async () => {
          await target.verifyParent?.();
          await directory.verify();
          if ((await route()) !== physical)
            fail("INVALID_STORAGE_PATH", fixedMessages.INVALID_STORAGE_PATH);
        };
        const admissionReader = new SourceFiles(physical, { existing: true, verifyRoot: verify });
        const readAdmission = async () => {
          const contents = await admissionReader.read(STORAGE_CONFIG_FILE);
          if (staged && contents !== undefined) {
            const parsed = parseSourceData(contents, STORAGE_CONFIG_FILE);
            const authored =
              parsed && typeof parsed === "object" ? Reflect.get(parsed, "root") : undefined;
            if (authored !== undefined && authored !== "objects")
              fail(
                "DOCTOR_OWNER_BOUND_REPAIR_UNAVAILABLE",
                "The authored model root is not the canonical project layout.",
              );
          }
          return admitDoctorManifest(target, contents, physical);
        };
        const admitted = await readAdmission();
        if (target.expectedAdmission)
          assertDoctorModelAdmission(target.expectedAdmission, admitted);
        const assertAdmitted = (current: StorageConfig) =>
          assertDoctorModelAdmission(admitted, current);
        const admitSnapshotManifest = (contents: string) => {
          const current = admitDoctorManifest(target, contents, physical);
          assertAdmitted(current);
          return current;
        };
        const stagedVault = staged ? projectConfig : undefined;
        if (
          staged &&
          (!selection ||
            !stagedVault ||
            !target.primary ||
            admitted.modeler.sourceScope ||
            admitted.root !== "objects" ||
            physical !== join(projectRoot, ".local", "models", admitted.modeler.id) ||
            stagedVault.root !== join(projectRoot, ".local", "objects") ||
            (await realpath(stagedVault.root)) !== stagedVault.root ||
            stagedVault.sync.confinement === "portable")
        )
          fail(
            "DOCTOR_OWNER_BOUND_REPAIR_UNAVAILABLE",
            "Owner-bound Doctor repair requires the directly admitted primary and its real descriptor-confined project vault.",
          );
        if (options.repair && !staged) {
          await assertUnmarkedDiagramRoute(physical);
          const native =
            target.primary || admitted.modeler.sourceScope?.kind === "project"
              ? projectConfig
              : isolatedFrameworkConfig(admitted, physical, target.trustRuntime);
          if (native) {
            const probe = await probeDiagramVault(native);
            try {
              if (probe.kind === "owner-bound")
                fail(
                  "DOCTOR_OWNER_BOUND_REPAIR_UNAVAILABLE",
                  "Legacy Doctor cannot repair an owner-bound vault.",
                );
            } finally {
              await probe.close();
            }
          }
        }
        const recover = options.repair && !staged && options.recoverInterrupted !== false;
        const verifyAdmission = staged
          ? async () => {
              await target.verifyAdmission?.();
              assertAdmitted(await readAdmission());
            }
          : (target.verifyAdmission ?? (async () => assertAdmitted(await readAdmission())));
        // Check the manifest at the lease/effect boundary, not on every source read.
        let checkingEffectAdmission = recover || target.verifyAdmission !== undefined;
        let verifyNativeFence: (() => Promise<void>) | undefined;
        const verifyLease = async () => {
          if (checkingEffectAdmission) await verifyAdmission();
          else await verify();
          await verifyNativeFence?.();
        };
        const files = new SourceFiles(physical, {
          existing: true,
          ownsSource: ownsDiagramSource,
          verifyRoot: verifyLease,
          ...(stagedVault
            ? {
                ownerVault: stagedVault,
                ...(options.ownerAdmission ? { ownerAdmission: options.ownerAdmission } : {}),
              }
            : {}),
        });
        const shared = admitted.modeler.sourceScope?.kind === "project";
        const objectRoot = target.primary
          ? dirname(dirname(physical))
          : shared
            ? target.objectRoot
            : undefined;
        const objectFiles =
          objectRoot && objectRoot !== physical
            ? new SourceFiles(objectRoot, {
                existing: true,
                ownsSource: ownsProjectModelSource,
                verifyRoot: verify,
                ...(stagedVault
                  ? {
                      ownerVault: stagedVault,
                      ...(options.ownerAdmission ? { ownerAdmission: options.ownerAdmission } : {}),
                    }
                  : {}),
              })
            : files;
        const graph = objectFiles === files ? undefined : objectFiles;
        const projectJournal =
          graph && projectConfig
            ? projectJournalGuard(projectRoot, graph.root, projectConfig.root)
            : undefined;
        const primaryPath =
          shared && target.primaryId ? join(dirname(physical), target.primaryId) : undefined;
        const primary =
          primaryPath && options.repair
            ? new SourceFiles(primaryPath, { existing: true, verifyRoot: verify })
            : undefined;
        if (primary && primary.root !== primaryPath)
          fail("INVALID_STORAGE_PATH", fixedMessages.INVALID_STORAGE_PATH);
        const effectSources = { model: files, graph, primary, project: projectJournal };
        const requireCleanGraph = async () => {
          if (await graph?.hasPendingTransaction()) sharedRecoveryRequired();
        };
        await target.verifyAdmission?.();
        await projectJournal?.check();
        await requireCleanGraph();
        const pending = await files.hasPendingTransaction();
        if (pending && !recover)
          fail(
            "SOURCE_RECOVERY_REQUIRED",
            staged
              ? "The selected model has a retained journal. Use explicit staged diagram recovery to inspect its recovery disposition."
              : fixedMessages.SOURCE_RECOVERY_REQUIRED,
          );
        const snapshot = () =>
          readDoctorSnapshot(
            files,
            target.trustRuntime,
            options.signal,
            objectFiles,
            admitSnapshotManifest,
          );
        const work = async (): Promise<DoctorSnapshot> => {
          checkingEffectAdmission = false;
          await verify();
          const before = await snapshot();
          storageId = before.config.modeler.id;
          report.storageCount++;
          if (seenIds.has(storageId))
            fail(
              "DUPLICATE_STORAGE_ID",
              "Multiple selected models share an identity. Restore distinct model IDs before repair.",
            );
          seenIds.add(storageId);
          const nativeConfig =
            target.primary || shared
              ? projectConfig
              : isolatedFrameworkConfig(before.config, physical, target.trustRuntime);
          report.storages = [
            ...(report.storages ?? []),
            {
              id: storageId,
              storagePath: physical,
              sourceRoot: nativeConfig?.root ?? resolve(physical, before.config.root),
            },
          ];
          const native = await observeDoctorNative(nativeConfig, options.signal);
          const plan = planViewRepairs(before, native);
          const conversionFindings = legacyConversionFindings(before, native, storageId);
          const retiredPins = retiredSystemPinFindings(before, storageId);
          const repairablePins = staged ? [] : retiredPins.repairableSystemIds;
          if (
            !options.repair ||
            (!plan.repairs.length && repairablePins.length === 0) ||
            conversionFindings.length > 0 ||
            plan.findings.some((finding) => finding.severity === "error")
          ) {
            // Read-only diagnostics cannot assume a source scan was atomic.
            await verify();
            if (!options.repair || staged) {
              await requireCleanGraph();
              if (await files.hasPendingTransaction())
                fail("SOURCE_RECOVERY_REQUIRED", fixedMessages.SOURCE_RECOVERY_REQUIRED);
            }
            const checked = await snapshot();
            const nativeChecked = await observeDoctorNative(nativeConfig, options.signal);
            if (staged && !options.repair && (!native.complete || !nativeChecked.complete))
              fail(
                "DOCTOR_NATIVE_EVIDENCE_UNAVAILABLE",
                "Doctor could not confirm a clean result from incomplete native evidence.",
              );
            sameInputs(before, native, checked, nativeChecked);
            if (!options.repair || staged) await projectJournal?.check();
            if (
              options.repair &&
              !staged &&
              options.onNativeSourceOwner &&
              nativeConfig &&
              conversionFindings.some(({ code }) => code === "LEGACY_NATIVE_DEPENDS_ON")
            ) {
              // A handoff outlives the diagnosis handles. Preserve identities and
              // reopen under the same admission and lock order before mutation.
              const admission =
                selection ??
                (target.verifyParent
                  ? await selectDoctorProjectModel(
                      projectRoot,
                      join(projectRoot, ".local", "models", basename(physical)),
                    )
                  : undefined);
              if (target.verifyParent && !admission)
                fail("STORAGE_ADMISSION_CHANGED", fixedMessages.STORAGE_ADMISSION_CHANGED);
              await verify();
              options.onNativeSourceOwner({
                storageId,
                storagePath: physical,
                config: nativeConfig,
                withEffectLease: <T>(effect: (verify: () => Promise<void>) => Promise<T>) => {
                  const apply = async (current: Target): Promise<T> => {
                    if (admission && current.path !== physical)
                      fail("STORAGE_ADMISSION_CHANGED", fixedMessages.STORAGE_ADMISSION_CHANGED);
                    const verifyPath = async () => {
                      await current.verifyParent?.();
                      if ((await route()) !== physical)
                        fail("STORAGE_ADMISSION_CHANGED", fixedMessages.STORAGE_ADMISSION_CHANGED);
                    };
                    const reopen = (original: SourceFiles, verifyRoot: () => Promise<void>) => {
                      const candidate = new SourceFiles(original.root, {
                        existing: true,
                        verifyRoot,
                      });
                      if (candidate.workspaceId !== original.workspaceId)
                        fail("STORAGE_ADMISSION_CHANGED", fixedMessages.STORAGE_ADMISSION_CHANGED);
                      return candidate;
                    };
                    const reader = reopen(files, verifyPath);
                    const verifyEffect = async () => {
                      await current.verifyAdmission?.();
                      assertAdmitted(
                        admitDoctorManifest(
                          current,
                          await reader.read(STORAGE_CONFIG_FILE),
                          physical,
                        ),
                      );
                    };
                    return withDoctorEffectLeases(
                      {
                        model: reopen(files, verifyEffect),
                        graph: graph && reopen(graph, verifyEffect),
                        primary: primary && reopen(primary, verifyEffect),
                        project: projectJournal,
                      },
                      false,
                      () => effect(verifyEffect),
                    );
                  };
                  return admission ? admission.withAdmission(apply) : apply(target);
                },
              });
            }
            report.findings.push(
              ...plan.findings,
              ...conversionFindings,
              ...retiredPins.findings,
              ...(conversionFindings.length
                ? []
                : plan.repairs.map((repair) => repairableFinding(repair, storageId!))),
            );
            if (
              options.repair &&
              stagedVault &&
              options.onOwnerBoundNativeConversion &&
              native.legacyNativeDependsOn.length
            ) {
              checkingEffectAdmission = true;
              const verifyEffect = async () => {
                await verifyAdmission();
                await projectJournal?.check();
                await requireCleanGraph();
              };
              const outcome = await convertOwnerBoundDoctorDependencies({
                storageId,
                model: files,
                config: stagedVault,
                diagnosed: native.legacyNativeDependsOn,
                withEffectLease: (effect) =>
                  withDoctorEffectLeases(effectSources, false, effect, true),
                verifyAdmission: verifyEffect,
                verifyReviewed: async () => {
                  await verifyEffect();
                  sameInputs(
                    before,
                    native,
                    await snapshot(),
                    await observeDoctorNative(stagedVault, options.signal),
                  );
                },
                ...(options.signal ? { signal: options.signal } : {}),
              });
              options.onOwnerBoundNativeConversion(outcome);
            }
            return checked;
          }
          const manifest = advanceDoctorManifest(before, repairablePins);
          const changes: SourceChange[] = [
            ...plan.repairs.map((repair) => ({
              path: repair.file.path,
              expectedChecksum: repair.file.checksum,
              contents: repair.contents,
            })),
            {
              path: STORAGE_CONFIG_FILE,
              expectedChecksum: before.manifest.checksum,
              contents: manifest,
            },
          ];
          const publish = async (verifyFence?: () => Promise<void>) => {
            await verifyAdmission();
            const checked = await snapshot();
            const nativeChecked = await observeDoctorNative(nativeConfig, options.signal);
            sameInputs(before, native, checked, nativeChecked);
            const backupDirectory = await backupChanges(physical, before, plan.repairs, changes, {
              verify: async () => {
                await (target.verifyAdmission ?? verify)();
                await verifyFence?.();
              },
              ...(options.signal ? { signal: options.signal } : {}),
            });
            options.signal?.throwIfAborted();
            checkingEffectAdmission = target.verifyAdmission !== undefined;
            verifyNativeFence = verifyFence;
            try {
              await files.commit(changes);
              return backupDirectory;
            } finally {
              checkingEffectAdmission = false;
              verifyNativeFence = undefined;
            }
          };
          // If refusing to infer native absence changes the plan, the second
          // observation and its effects must share the ordinary native writer lock.
          const conservative =
            native.complete && plan.repairs.length
              ? planViewRepairs(before, { ...native, complete: false }).repairs
              : plan.repairs;
          const needsNativeFence =
            conservative.length !== plan.repairs.length ||
            plan.repairs.some((repair, index) => repair.contents !== conservative[index]?.contents);
          let backupDirectory: string;
          if (stagedVault) {
            if (!native.complete)
              fail(
                "DOCTOR_NATIVE_EVIDENCE_UNAVAILABLE",
                "The native observation is incomplete; no placement is safe to remove.",
              );
            backupDirectory = `.doctor-backups/${randomUUID()}`;
            const selected = { directory: backupDirectory };
            effect = selected;
            const originals = [before.manifest, ...plan.repairs.map(({ file }) => file)];
            const frozenChanges = Object.freeze(changes.map((entry) => Object.freeze(entry)));
            const backups = Object.freeze([
              ...originals.map((file) =>
                Object.freeze({ path: `${backupDirectory}/${file.path}`, contents: file.contents }),
              ),
              Object.freeze({
                path: `${backupDirectory}/manifest.json`,
                contents: backupManifest(backupDirectory, before, originals, frozenChanges),
              }),
            ]);
            checkingEffectAdmission = true;
            await withDoctorEffectLeases(
              effectSources,
              false,
              () =>
                files.withNativePublication(
                  async () => {
                    const evidence = await files.doctorEvidence(options.signal);
                    const verifyEvidence = async () => {
                      await verifyAdmission();
                      await projectJournal?.check();
                      await requireCleanGraph();
                      const checked = await snapshot();
                      const checkedNative = await observeDoctorNative(nativeConfig, options.signal);
                      sameInputs(before, native, checked, checkedNative);
                      if (
                        !checkedNative.complete ||
                        (await files.doctorEvidence(options.signal)) !== evidence
                      )
                        fail("SOURCE_CHANGED", fixedMessages.SOURCE_CHANGED);
                    };
                    await verifyEvidence();
                    await files.commitDoctorRepair(frozenChanges, {
                      backupDirectory,
                      backups,
                      verifyEvidence,
                      verifyAdmission,
                      ...(options.signal ? { signal: options.signal } : {}),
                      onEffect: (phase) => {
                        effect = { ...selected, phase };
                        if (phase === "committed")
                          recordViewRepairs(
                            report,
                            before.config.modeler.id,
                            backupDirectory,
                            plan.repairs,
                          );
                      },
                    });
                  },
                  async () =>
                    fail(
                      "DOCTOR_OWNER_BOUND_REPAIR_UNAVAILABLE",
                      "The Doctor journal has no admitted native owner.",
                    ),
                  options.signal,
                ),
              true,
            );
          } else {
            backupDirectory = needsNativeFence
              ? await withNativeRepairFence(
                  nativeConfig,
                  { projectRoot, ...(options.signal && { signal: options.signal }) },
                  publish,
                )
              : await publish();
          }
          if (repairablePins.length > 0)
            report.repairs.push({
              storageId: storageId!,
              path: STORAGE_CONFIG_FILE,
              backupPath: `${backupDirectory}/${STORAGE_CONFIG_FILE}`,
              removedNodeIds: [],
              removedEdgeIds: [],
              removedHintIds: [],
              removedMembershipIds: [],
            });
          if (staged)
            report.findings.push(
              ...retiredPins.findings.filter(({ severity }) => severity !== "error"),
            );
          else recordViewRepairs(report, storageId, backupDirectory, plan.repairs);
          await verify();
          const after = await snapshot();
          const afterNative = await observeDoctorNative(nativeConfig, options.signal);
          const remaining = planViewRepairs(after, afterNative);
          const afterRetired = retiredSystemPinFindings(after, storageId);
          report.findings.push(
            ...remaining.findings,
            ...afterRetired.findings.filter((finding) => finding.severity === "error"),
            ...remaining.repairs.map((repair) => repairableFinding(repair, storageId!)),
          );
          return after;
        };
        const result =
          options.repair && !staged
            ? await withDoctorEffectLeases(effectSources, recover, work)
            : await work();
        if (recover) report.recoveredTransactions += Number(pending);
        return result;
      } finally {
        await directory.close();
      }
    } catch (error) {
      const finding = failure(error, storageId);
      if (effect?.phase === "committed") {
        report.findings.push({
          ...finding,
          code: "DOCTOR_COMMITTED_DIAGNOSTICS_INCOMPLETE",
          path: effect.directory,
          message:
            "Doctor committed its repair and kept the verified backups, but could not complete follow-up verification.",
        });
      } else {
        report.findings.push(finding);
        if (effect?.phase) {
          const pendingDoctor = effect.phase === "journal-linked";
          report.findings.push({
            ...finding,
            code: pendingDoctor ? "SOURCE_DOCTOR_RECOVERY_REQUIRED" : "DOCTOR_BACKUP_ONLY",
            path: effect.directory,
            message: pendingDoctor
              ? "Doctor linked its prepared journal and did not confirm completion. Retain it and the backups for explicit recovery review; automatic replay is refused."
              : "Doctor did not publish a source journal. Complete or partial backup artifacts may remain at the recorded path.",
          });
        }
      }
      return;
    }
  }

  const inspectSelection = (selection: DoctorProjectModelSelection) =>
    selection.withAdmission(async (target) => {
      projectConfig ??= await loadDefaultConfig({ projectRoot });
      await inspect(target, selection);
    });

  try {
    if (staged && !options.projectModel && options.storagePaths?.length !== 1)
      fail(
        "DOCTOR_OWNER_BOUND_REPAIR_UNAVAILABLE",
        "Select one existing project primary model explicitly.",
      );
    if (options.projectModel) {
      const selection = options.projectModel;
      if (
        selection.projectRoot !== projectRoot ||
        (options.storagePaths &&
          (options.storagePaths.length !== 1 || options.storagePaths[0] !== selection.storagePath))
      )
        fail("STORAGE_ADMISSION_CHANGED", fixedMessages.STORAGE_ADMISSION_CHANGED);
      await inspectSelection(selection);
    } else if (options.storagePaths) {
      if (!options.storagePaths.length || options.storagePaths.length > modelQuota)
        fail("STORAGE_DISCOVERY_LIMIT", "Select between one and 128 existing model storages.");
      for (const path of options.storagePaths) {
        const selection = await selectDoctorProjectModel(projectRoot, path);
        if (selection) await inspectSelection(selection);
        else await inspect({ path, primary: false, trustRuntime: true });
      }
    } else {
      const statePath = join(projectRoot, ".local");
      const allowedRoots = storageSymlinkRoots(projectRoot);
      const state = await resolveAllowedPath(statePath, allowedRoots, { allowMissing: true });
      const parentPath = join(state, "models");
      if (await exists(parentPath)) {
        const parent = await openModelDirectory(parentPath);
        const verifyParent = async () => {
          if (
            (await resolveAllowedPath(statePath, allowedRoots, { allowMissing: false })) !== state
          )
            fail("INVALID_STORAGE_PATH", fixedMessages.INVALID_STORAGE_PATH);
          await parent.verify();
        };
        try {
          const id = await projectPrimaryId(parent);
          if (id) {
            projectConfig ??= await loadDefaultConfig({ projectRoot });
            const primary = await inspect({
              path: join(parent.absolute, id),
              primary: true,
              trustRuntime: false,
              verifyParent,
            });
            if (primary) {
              const inventory = await inventoryModelParent(parent, {
                primaryId: primary.config.modeler.id,
                explicitPaths: seenPaths,
              });
              report.findings.push(
                ...inventory.issues
                  .filter((issue) => issue.code !== "SOURCE_RECOVERY_REQUIRED")
                  .map((issue) => ({
                    code: issue.code,
                    severity: "error" as const,
                    message: issue.message,
                    elementIds: issue.elementIds,
                  })),
              );
              if (inventory.candidates.length >= modelQuota)
                fail(
                  "STORAGE_DISCOVERY_LIMIT",
                  "This project has too many child models for one bounded doctor run. Select a storage explicitly.",
                );
              for (const child of inventory.candidates) {
                await verifyParent();
                await inspect({
                  path: child.path,
                  primary: false,
                  trustRuntime: false,
                  childId: child.id,
                  primaryId: primary.config.modeler.id,
                  objectRoot: state,
                  verifyParent,
                });
              }
            }
          }
        } finally {
          await parent.close();
        }
      }
    }
  } catch (error) {
    report.findings.push(failure(error));
  }
  report.status = report.findings.some((finding) => finding.severity === "error")
    ? "blocked"
    : report.findings.length
      ? "findings"
      : report.repairs.length || report.recoveredTransactions
        ? "repaired"
        : report.storageCount
          ? "ok"
          : "not-applicable";
  return report;
}
