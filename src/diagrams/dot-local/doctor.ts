import { randomUUID } from "node:crypto";
import { lstat, realpath } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { loadDefaultConfig } from "../../config.ts";
import type { FrameworkConfig } from "../../lib/types.ts";
import { errorCode } from "../../lib/vault/confined-directory.ts";
import { ConfinedFilesystem } from "../../lib/vault/confined-filesystem.ts";
import { resolveAllowedPath } from "../../lib/vault/index.ts";
import { storageSymlinkRoots } from "../../storage-paths.ts";
import {
  classifyLegacyDiagramEdge,
  classifyLegacyDiagramEntity,
  diagramNodeSourceType,
  diagramPrimarySystemId,
} from "../../subsystems/progress/convert.ts";
import {
  isRetiredDiagramSystem,
  qualifiedSystemReferenceIds,
  unavailablePinnedSystems,
} from "../composition.js";
import { DomainError } from "../contracts.js";
import { builtInProfiles } from "../profiles.js";
import {
  discoveredStorageConfig,
  isolatedFrameworkConfig,
  parseStorageConfig,
  STORAGE_CONFIG_FILE,
} from "./config.js";
import { type DoctorNativeObservation, observeDoctorNative } from "./doctor-native.js";
import {
  advanceDoctorManifest,
  type DiagramDoctorFinding,
  type DoctorSnapshot,
  planViewRepairs,
  readDoctorSnapshot,
  type ViewRepair,
} from "./doctor-plan.js";
import { assertChildSourceScope, inventoryModelParent, modelQuota } from "./model-admission.js";
import { openModelDirectory } from "./mount-paths.js";
import {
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
  config?: FrameworkConfig;
  repair: boolean;
  signal?: AbortSignal;
  /** Internal handoff of the verified source owner; configuration is not part of the report. */
  onNativeSourceOwner?: (owner: {
    readonly storageId: string;
    readonly storagePath: string;
    readonly config: FrameworkConfig;
  }) => void;
}

interface Target {
  path: string;
  primary: boolean;
  trustRuntime: boolean;
  allowedRoots?: readonly string[];
  childId?: string;
  primaryId?: string;
  objectRoot?: string;
}

function fail(code: string, message: string): never {
  throw new DomainError(code, message, [], 409);
}

const fixedMessages: Record<string, string> = {
  SOURCE_RECOVERY_REQUIRED:
    "An interrupted source transaction was retained. Run doctor without --check to finish its guarded recovery.",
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

/** Write all exact backups before publishing any source change. Existing editor recovery understands the unchanged journal format. */
async function backupChanges(
  root: string,
  snapshot: DoctorSnapshot,
  planned: readonly ViewRepair[],
  changes: readonly SourceChange[],
  signal?: AbortSignal,
): Promise<string> {
  const directory = `.doctor-backups/${randomUUID()}`;
  const backups = new ConfinedFilesystem(root, {
    createRoot: false,
    maxFileBytes: SOURCE_FILE_MAX_BYTES,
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
      `${JSON.stringify(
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
            afterChecksum: hashSource(
              changes.find((change) => change.path === file.path)!.contents!,
            ),
          })),
        },
        null,
        2,
      )}\n`,
      { expectedChecksum: null },
      signal,
    );
    return directory;
  } finally {
    await backups.close();
  }
}

/** Source-only doctor: no model mounting, schema initialization, providers, SQLite, or watchers. */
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
  const seenPaths = new Set<string>(),
    seenIds = new Set<string>();
  let projectConfig = options.config;

  async function inspect(target: Target): Promise<DoctorSnapshot | undefined> {
    let storageId: string | undefined;
    try {
      options.signal?.throwIfAborted();
      const logical = resolve(target.path);
      const route = () =>
        target.allowedRoots
          ? resolveAllowedPath(logical, target.allowedRoots, { allowMissing: false })
          : realpath(logical);
      const physical = await route();
      if (target.childId && physical !== logical)
        fail("INVALID_STORAGE_PATH", fixedMessages.INVALID_STORAGE_PATH);
      if (seenPaths.has(physical)) return;
      seenPaths.add(physical);
      const directory = await openModelDirectory(physical);
      try {
        const files = new SourceFiles(physical, { existing: true, ownsSource: ownsDiagramSource });
        const manifest = await files.read(STORAGE_CONFIG_FILE);
        const shared =
          manifest !== undefined &&
          parseStorageConfig(manifest, physical, target.trustRuntime).modeler.sourceScope?.kind ===
            "project";
        const objectRoot = target.primary
          ? dirname(physical)
          : shared
            ? target.objectRoot
            : undefined;
        const objectFiles =
          objectRoot && objectRoot !== physical
            ? new SourceFiles(objectRoot, { existing: true, ownsSource: ownsProjectModelSource })
            : files;
        const verify = async () => {
          await directory.verify();
          if ((await route()) !== physical)
            fail("INVALID_STORAGE_PATH", fixedMessages.INVALID_STORAGE_PATH);
        };
        const pending = await files.hasPendingTransaction();
        const objectPending = objectFiles !== files && (await objectFiles.hasPendingTransaction());
        if ((pending || objectPending) && !options.repair)
          fail("SOURCE_RECOVERY_REQUIRED", fixedMessages.SOURCE_RECOVERY_REQUIRED);
        const work = async (): Promise<DoctorSnapshot> => {
          await verify();
          const before = await readDoctorSnapshot(
            files,
            target.trustRuntime,
            options.signal,
            objectFiles,
          );
          storageId = before.config.modeler.id;
          report.storageCount++;
          if (seenIds.has(storageId))
            fail(
              "DUPLICATE_STORAGE_ID",
              "Multiple selected models share an identity. Restore distinct model IDs before repair.",
            );
          seenIds.add(storageId);
          if (target.childId) {
            if (!discoveredStorageConfig(before.manifest.contents, physical, target.childId))
              fail(
                "STORAGE_ADMISSION_CHANGED",
                "The child model manifest changed during discovery. Retry doctor after source activity stops.",
              );
            assertChildSourceScope(before.config, target.primaryId);
          } else if (before.config.modeler.sourceScope)
            fail(
              "SOURCE_SCOPE_MISMATCH",
              "This selected model has a child source binding. Run doctor from its owning project instead.",
            );
          const shared = before.config.modeler.sourceScope?.kind === "project";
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
          if (
            !options.repair ||
            (!plan.repairs.length && retiredPins.repairableSystemIds.length === 0) ||
            conversionFindings.length > 0 ||
            plan.findings.some((finding) => finding.severity === "error")
          ) {
            // Read-only diagnostics cannot assume a source scan was atomic.
            await verify();
            if (
              !options.repair &&
              ((await files.hasPendingTransaction()) ||
                (objectFiles !== files && (await objectFiles.hasPendingTransaction())))
            )
              fail("SOURCE_RECOVERY_REQUIRED", fixedMessages.SOURCE_RECOVERY_REQUIRED);
            const checked = await readDoctorSnapshot(
              files,
              target.trustRuntime,
              options.signal,
              objectFiles,
            );
            const nativeChecked = await observeDoctorNative(nativeConfig, options.signal);
            sameInputs(before, native, checked, nativeChecked);
            if (
              nativeConfig &&
              conversionFindings.some(({ code }) => code === "LEGACY_NATIVE_DEPENDS_ON")
            )
              options.onNativeSourceOwner?.({
                storageId,
                storagePath: physical,
                config: nativeConfig,
              });
            report.findings.push(
              ...plan.findings,
              ...conversionFindings,
              ...retiredPins.findings,
              ...(conversionFindings.length
                ? []
                : plan.repairs.map((repair) => repairableFinding(repair, storageId!))),
            );
            return checked;
          }
          const manifest = advanceDoctorManifest(before, retiredPins.repairableSystemIds);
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
          const backupDirectory = await backupChanges(
            physical,
            before,
            plan.repairs,
            changes,
            options.signal,
          );
          await verify();
          const checked = await readDoctorSnapshot(
            files,
            target.trustRuntime,
            options.signal,
            objectFiles,
          );
          const nativeChecked = await observeDoctorNative(nativeConfig, options.signal);
          sameInputs(before, native, checked, nativeChecked);
          options.signal?.throwIfAborted();
          await files.commit(changes);
          if (retiredPins.repairableSystemIds.length > 0)
            report.repairs.push({
              storageId: storageId!,
              path: STORAGE_CONFIG_FILE,
              backupPath: `${backupDirectory}/${STORAGE_CONFIG_FILE}`,
              removedNodeIds: [],
              removedEdgeIds: [],
              removedHintIds: [],
              removedMembershipIds: [],
            });
          report.repairs.push(
            ...plan.repairs.map((repair) => ({
              storageId: storageId!,
              path: repair.file.path,
              backupPath: `${backupDirectory}/${repair.file.path}`,
              removedNodeIds: repair.removedNodeIds,
              removedEdgeIds: repair.removedEdgeIds,
              removedHintIds: repair.removedHintIds,
              removedMembershipIds: repair.removedMembershipIds,
            })),
          );
          await verify();
          const after = await readDoctorSnapshot(
            files,
            target.trustRuntime,
            options.signal,
            objectFiles,
          );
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
        // The repair lease first replays an interrupted ordinary source transaction.
        // A diagnostic never recovers or creates a lease directory.
        const result = options.repair
          ? objectFiles === files
            ? await files.withLock(work)
            : await objectFiles.withLock(() => files.withLock(work))
          : await work();
        if (options.repair) report.recoveredTransactions += Number(pending) + Number(objectPending);
        return result;
      } finally {
        await directory.close();
      }
    } catch (error) {
      report.findings.push(failure(error, storageId));
      return;
    }
  }

  try {
    if (options.storagePaths) {
      if (!options.storagePaths.length || options.storagePaths.length > modelQuota)
        fail("STORAGE_DISCOVERY_LIMIT", "Select between one and 128 existing model storages.");
      for (const path of options.storagePaths) {
        const primary =
          options.config !== undefined && resolve(path) === join(projectRoot, ".local", ".diagram");
        await inspect({
          path,
          primary,
          trustRuntime: !primary,
          ...(primary ? { allowedRoots: storageSymlinkRoots(projectRoot) } : {}),
        });
      }
    } else {
      const logical = join(projectRoot, ".local", ".diagram");
      const allowedRoots = storageSymlinkRoots(projectRoot);
      const primaryPath = await resolveAllowedPath(logical, allowedRoots, { allowMissing: true });
      if (await exists(primaryPath)) {
        projectConfig ??= await loadDefaultConfig({ projectRoot });
        const primary = await inspect({
          path: logical,
          primary: true,
          trustRuntime: false,
          allowedRoots,
        });
        if (primary) {
          const parentPath = join(primaryPath, ".models");
          if (await exists(parentPath)) {
            const parent = await openModelDirectory(parentPath);
            try {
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
                await parent.verify();
                await inspect({
                  path: child.path,
                  primary: false,
                  trustRuntime: false,
                  childId: child.id,
                  primaryId: primary.config.modeler.id,
                  objectRoot: dirname(primaryPath),
                });
              }
            } finally {
              await parent.close();
            }
          }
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
