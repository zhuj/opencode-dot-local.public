import { randomUUID } from "node:crypto";
import * as fs from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import type { DoctorNativeSourceOwner } from "#diagram/dot-local/doctor.js";
import { type DoctorTarget, discoverProject, resolveDoctorTarget } from "./app/doctor-target.ts";
import { assertUnmarkedDiagramRoute, probeDiagramVault } from "./diagrams/dot-local/mount-paths.ts";
import type { DoctorCheckOptions } from "./lib/doctor/checks.ts";
import type { DoctorProbe, DoctorProbeId } from "./lib/doctor/index.ts";
import { DOCTOR_PROBES, doctorExitCode, runDoctorReport } from "./lib/doctor/index.ts";
import { FrameworkError } from "./lib/errors.ts";
import {
  LEGACY_VAULT_EFFECTS,
  type OwnerBoundVaultAdmission,
  probeVaultAdmission,
} from "./lib/vault/owner-admission.ts";
import { isProjectPath, storageFilesystemOptions, storageSymlinkRoots } from "./storage-paths.ts";

type Options = {
  readonly root?: string;
  readonly project?: string;
  readonly checks: readonly DoctorProbeId[];
  readonly application: boolean;
  readonly repair: boolean;
  readonly config?: string;
  readonly cache?: string;
  readonly output?: string;
  readonly budgetMs?: number;
};

const usage = `dot-local storage doctor

Usage: bun src/cli.ts doctor
       bun src/cli.ts doctor --check
       bun src/cli.ts doctor [--project <directory>] [--config <file>] [--repair|--check]
       bun src/cli.ts doctor migrate [--project <directory>]
       bun src/cli.ts doctor preview-placement --project <directory> [--config <file>]
       bun src/cli.ts doctor --root <existing source or storage directory> [--repair|--check]
                      [--project <owning project directory>]
                      [--checks root,inventory,config,source-validation,cache,materialization]
                      [--cache <file>] [--out <directory>] [--budget-ms <number>]

With no arguments, discover the current project (including from subdirectories),
diagnose existing sources and diagram storage, and repair safely recoverable stale
placements with a backup. --check performs the same diagnosis without writing.
For an offline storage upgrade use doctor migrate after stopping all project writers.
--repair explicitly enables storage repairs for a selected --root or --checks run.
Explicit --root or --checks keeps diagnostic-only behavior unless --repair is supplied.
Writable project diagnosis initializes a fresh .local or explicitly selected new project.
Explicit roots and --check never bootstrap storage. Invalid configuration and incomplete
source scans block automatic repair. Hidden or archived sources are preserved.
The JSON report includes diagram findings, completed repairs and backup locations.
The --budget-ms limit applies to source diagnostics, not a started repair transaction.
Exit codes: 0 complete, 1 invalid request, 2 unresolved findings, 3 incomplete diagnosis.
The same options are available with bun dist/cli.js doctor or bun dist/portable/cli.mjs doctor.
`;

type ProbeLoader = (options: DoctorCheckOptions) => Promise<readonly DoctorProbe[]>;

const loadBuiltinProbes: ProbeLoader = async (options) =>
  (await import("./lib/doctor/checks.ts")).createDoctorProbes(options);

function isBuiltinProbeId(id: DoctorProbeId): id is DoctorProbe["id"] {
  return id !== "root" && id !== "inventory";
}

function unavailableProbe(id: DoctorProbe["id"]): DoctorProbe {
  return {
    id,
    run: async () => ({
      status: "blocked",
      coverage: "unknown",
      findings: [
        {
          code: "PROBE_UNAVAILABLE",
          severity: "warning",
          capability: id,
          message: "The requested diagnostic probe is unavailable.",
          actions: ["retry-diagnosis"],
        },
      ],
    }),
  };
}

export async function buildDoctorCliProbes(
  selected: readonly DoctorProbeId[],
  options: DoctorCheckOptions,
  load: ProbeLoader = loadBuiltinProbes,
): Promise<readonly DoctorProbe[]> {
  const requested = [...new Set(selected.filter(isBuiltinProbeId))];
  if (requested.length === 0) return [];
  try {
    const available = await load(options);
    return requested.map(
      (id) => available.find((probe) => probe.id === id) ?? unavailableProbe(id),
    );
  } catch {
    return requested.map(unavailableProbe);
  }
}

function parse(args: readonly string[]): Options {
  const { values } = parseArgs({
    args: [...args],
    strict: true,
    allowPositionals: false,
    options: {
      root: { type: "string" },
      project: { type: "string" },
      checks: { type: "string" },
      check: { type: "boolean" },
      repair: { type: "boolean" },
      config: { type: "string" },
      cache: { type: "string" },
      out: { type: "string" },
      "budget-ms": { type: "string" },
    },
  });
  if (values.root !== undefined && values.project !== undefined && !values.check && !values.repair)
    throw new TypeError(
      "Use --check or --repair to select a model with both --root and --project.",
    );
  if (values.check && values.repair) throw new TypeError("Choose --check or --repair.");
  for (const value of [values.root, values.project, values.config]) {
    if (value !== undefined && !value.trim()) throw new TypeError("Paths must not be empty.");
  }
  const selected: DoctorProbeId[] = [];
  for (const check of values.checks === undefined
    ? values.root === undefined
      ? ["root", "inventory", "source-validation"]
      : ["root", "inventory"]
    : values.checks.split(",")) {
    const known = DOCTOR_PROBES.find((candidate) => candidate === check);
    if (known === undefined) throw new TypeError("Unknown doctor check.");
    selected.push(known);
  }
  const budgetMs = values["budget-ms"] === undefined ? undefined : Number(values["budget-ms"]);
  if (
    budgetMs !== undefined &&
    (!/^\d+$/.test(values["budget-ms"] ?? "") || budgetMs < 1 || budgetMs > 30_000)
  )
    throw new TypeError("Invalid doctor budget.");
  return {
    ...(values.root === undefined ? {} : { root: values.root }),
    ...(values.project === undefined ? {} : { project: values.project }),
    checks: selected,
    application: values.root === undefined || Boolean(values.check || values.repair),
    repair: Boolean(
      values.repair || (values.root === undefined && values.checks === undefined && !values.check),
    ),
    ...(values.config === undefined ? {} : { config: values.config }),
    ...(values.cache === undefined ? {} : { cache: values.cache }),
    ...(values.out === undefined ? {} : { output: values.out }),
    ...(budgetMs === undefined ? {} : { budgetMs }),
  };
}

type NativeConversionOutcome = {
  readonly backupDirectory?: string;
  readonly backups?: readonly {
    readonly storageId: string;
    readonly path: string;
    readonly backupPath: string;
  }[];
  readonly results?: readonly {
    readonly storageId: string;
    readonly recordId: string;
    readonly path: string;
    readonly state: string;
    readonly reason?: string;
  }[];
  readonly groups?: readonly {
    readonly storageId: string;
    readonly backupDirectory?: string;
    readonly results: readonly {
      readonly recordId: string;
      readonly path: string;
      readonly state: string;
      readonly reason?: string;
    }[];
  }[];
  readonly error?: string;
};

type NativeConversionGroup = {
  readonly storageId: string;
  readonly owner?: Omit<DoctorNativeSourceOwner, "storageId">;
  readonly findings: readonly {
    readonly path?: string;
    readonly recordId: string;
    readonly checksum?: string;
  }[];
};

/**
 * NE5/R3-E8/R3-E9: repair-mode native dependsOn conversion, grouped per
 * diagram storage (own source root, backup root and config). Selection
 * comes only from a fresh engine preview restricted to diagnosed
 * (storage, path, recordId) triples. The facade is a narrow read-only
 * FileStore adapter — no framework runtime (no DB, embeddings, sync or
 * watchers are constructed); writes go through the engine's root-direct
 * confined path under the shared coordination lock. Originals are
 * backed up with confined exclusive writes into the diagram storage
 * tree (never the object source root) and hash-verified against the
 * preview checksum BEFORE any conversion write (R3-C5).
 */
async function convertLegacyNativeDependencies(args: {
  readonly projectRoot: string;
  readonly groups: readonly NativeConversionGroup[];
}): Promise<NativeConversionOutcome> {
  const { coreDefinitions } = await import("./registry.ts");
  const { storageMutationGuard } = await import("./subsystems/file-storage.ts");
  const {
    applyProgressDependencyConversions,
    createConversionCoordinationLock,
    previewProgressDependencyConversions,
  } = await import("./subsystems/progress/convert-native.ts");
  const { ConfinedFilesystem } = await import("./lib/vault/confined-filesystem.ts");
  const { hashSource, SOURCE_FILE_MAX_BYTES } = await import("#diagram/dot-local/source-files.js");
  const { FileStore } = await import("./lib/filesystem.ts");
  const { ObjectRegistry } = await import("./lib/registry.ts");
  const { FrameworkError } = await import("./lib/errors.ts");
  const allResults: {
    storageId: string;
    recordId: string;
    path: string;
    state: string;
    reason?: string;
  }[] = [];
  const allBackups: { storageId: string; path: string; backupPath: string }[] = [];
  const groupOutcomes: NonNullable<NativeConversionOutcome["groups"]>[number][] = [];
  let firstBackupDirectory: string | undefined;
  for (const group of args.groups) {
    const blockGroup = (reason: string): void => {
      const results = group.findings.map(({ path, recordId }) => ({
        recordId,
        path: path ?? "",
        state: "failed",
        reason,
      }));
      groupOutcomes.push({ storageId: group.storageId, results });
      for (const result of results) allResults.push({ storageId: group.storageId, ...result });
    };
    if (!group.owner) {
      blockGroup("LOCK_UNAVAILABLE");
      continue;
    }
    const { config: groupConfig, storagePath: backupRoot, withEffectLease } = group.owner;
    const sourceRoot = groupConfig.root;
    const store = new FileStore(new ObjectRegistry(coreDefinitions), groupConfig, {
      access: "read-only",
    });
    let coordination: Awaited<ReturnType<typeof createConversionCoordinationLock>>;
    let backupAdmission: Awaited<ReturnType<typeof probeVaultAdmission>> | undefined;
    const convertGroup = async (verifyAdmission: () => Promise<void>) => {
      await store.initialize();
      const scans = new Map<string, ReturnType<InstanceType<typeof FileStore>["scan"]>>();
      const scanOnce = (type: string, signal?: AbortSignal) => {
        let pending = scans.get(type);
        if (!pending) {
          pending = store.scan(type, signal);
          scans.set(type, pending);
        }
        return pending;
      };
      const facade = {
        definitions: coreDefinitions,
        // Narrow list over ONE cached store scan snapshot (stable
        // total/pages by construction — no cross-page drift), shaped as
        // ObjectListResult. Incomplete scans propagate complete:false so
        // the engine refuses instead of trusting a truncated inventory.
        list: async (
          type: string,
          options?: { offset?: number; limit?: number; cursor?: string },
          signal?: AbortSignal,
        ) => {
          const scan = await scanOnce(type, signal);
          if (!scan.complete)
            return {
              objects: [],
              total: null,
              complete: false as const,
              observedCount: scan.documents.length,
              page: { offset: 0, limit: options?.limit ?? 0, hasMore: false },
              continuation: null,
              observation: {},
            };
          const all = scan.documents;
          const offset = options?.offset ?? 0;
          const limit = options?.limit ?? all.length;
          const objects = all.slice(offset, offset + limit);
          const hasMore = offset + objects.length < all.length;
          return {
            objects,
            total: all.length,
            complete: true as const,
            page: { offset, limit, hasMore },
            continuation: hasMore ? { offset: offset + objects.length } : null,
            observation: {},
          };
        },
        get: (type: string, id: string, signal?: AbortSignal) => store.get(type, id, signal),
        update: async () => {
          throw new FrameworkError(
            "READ_ONLY",
            "Doctor conversion writes through the confined root-direct path only.",
          );
        },
      } as never;
      const preview = await previewProgressDependencyConversions(facade);
      const diagnosed = new Set(
        group.findings.map((f) => `${f.path ?? ""}:${f.recordId.toLowerCase()}`),
      );
      // R4-E3: selection requires the diagnosed checksum to still match
      // the previewed bytes; any mismatch blocks the whole group before
      // backups or writes.
      const checksumBlocked = group.findings.some((finding) => {
        if (finding.checksum === undefined) return false;
        return !preview.candidates.some(
          (c) =>
            c.path === finding.path &&
            c.recordId.toLowerCase() === finding.recordId.toLowerCase() &&
            c.checksum === finding.checksum,
        );
      });
      if (checksumBlocked) {
        const blockedResults = group.findings.map((finding) => ({
          recordId: finding.recordId,
          path: finding.path ?? "",
          state: "failed",
          reason: "PREIMAGE_CHANGED",
        }));
        groupOutcomes.push({ storageId: group.storageId, results: blockedResults });
        for (const r of blockedResults) allResults.push({ storageId: group.storageId, ...r });
        return;
      }
      const candidates = preview.candidates.filter(
        (c) =>
          diagnosed.has(`${c.path}:${c.recordId.toLowerCase()}`) &&
          group.findings
            .filter(
              (f) => f.path === c.path && f.recordId.toLowerCase() === c.recordId.toLowerCase(),
            )
            .every((f) => f.checksum === undefined || f.checksum === c.checksum),
      );
      if (candidates.length === 0) {
        groupOutcomes.push({ storageId: group.storageId, results: [] });
        return;
      }
      // R4-C1: lock is opened BEFORE backups/writes; unavailable lock
      // blocks the whole group with zero native writes.
      await verifyAdmission();
      backupAdmission = await probeVaultAdmission({ vaultPath: backupRoot });
      if (backupAdmission.kind !== "legacy-unmarked") {
        blockGroup("BACKUP_OWNER_UNAVAILABLE");
        return;
      }
      coordination = await createConversionCoordinationLock(groupConfig, args.projectRoot);
      if (coordination === undefined) {
        blockGroup("LOCK_UNAVAILABLE");
        return;
      }
      const ownerLock = coordination;
      const backupDirectory = `.doctor-backups/${randomUUID()}`;
      firstBackupDirectory ??= backupDirectory;
      const sourceFs = new ConfinedFilesystem(sourceRoot, {
        ...storageFilesystemOptions(args.projectRoot),
        createRoot: false,
        readOnly: true,
        followSymlinks: false,
        maxFileBytes: SOURCE_FILE_MAX_BYTES,
      });
      const backupsFs = new ConfinedFilesystem(backupRoot, {
        createRoot: false,
        [LEGACY_VAULT_EFFECTS]: backupAdmission,
        followSymlinks: false,
        maxFileBytes: SOURCE_FILE_MAX_BYTES,
        verifyMutation: verifyAdmission,
      });
      const backups: { path: string; backupPath: string; beforeChecksum: string }[] = [];
      try {
        await verifyAdmission();
        await backupsFs.initialize();
        for (const candidate of candidates) {
          const relative = path.relative(sourceRoot, path.resolve(sourceRoot, candidate.path));
          if (relative.startsWith("..") || path.isAbsolute(relative))
            throw new Error("unsafe candidate path");
          const original = await sourceFs.readText(relative);
          if (hashSource(original) !== candidate.checksum)
            throw new Error("backup source checksum mismatch");
          const backupPath = `${backupDirectory}/${candidate.path}`;
          await backupsFs.write(backupPath, original, { expectedChecksum: null });
          const backed = await backupsFs.readText(backupPath);
          if (hashSource(backed) !== candidate.checksum)
            throw new Error("backup copy checksum mismatch");
          backups.push({ path: candidate.path, backupPath, beforeChecksum: candidate.checksum });
          allBackups.push({ storageId: group.storageId, path: candidate.path, backupPath });
        }
        await backupsFs.write(
          `${backupDirectory}/manifest.json`,
          `${JSON.stringify(
            {
              schema: "diagram-native-conversion-backup/v1",
              storageId: group.storageId,
              createdAt: new Date().toISOString(),
              files: backups.map((b) => ({ ...b, verifiedChecksum: b.beforeChecksum })),
            },
            null,
            2,
          )}\n`,
          { expectedChecksum: null },
        );
      } finally {
        await Promise.all([sourceFs.close(), backupsFs.close()]);
      }
      // StorageDirectoryBinding rejects semantic-owner roots (e.g.
      // objects vaults) at construction; confined writes still enforce
      // symlink-root confinement without the binding guard.
      let guard: ReturnType<typeof storageMutationGuard> | undefined;
      try {
        guard = storageMutationGuard(sourceRoot, path.join(sourceRoot, ".locks"), args.projectRoot);
      } catch {
        guard = undefined;
      }
      const result = await applyProgressDependencyConversions(
        facade,
        candidates.map((c) => c.id),
        {
          root: sourceRoot,
          projectRoot: args.projectRoot,
          guard: async () => {
            await ownerLock.verify();
            await verifyAdmission();
            await guard?.();
          },
          lock: ownerLock.lock,
        },
      );
      const groupResults = result.results.map((r) => ({
        recordId: r.recordId,
        path: candidates.find((c) => c.id === r.id)?.path ?? "",
        state: r.state,
        ...(r.reason === undefined ? {} : { reason: r.reason }),
      }));
      groupOutcomes.push({ storageId: group.storageId, backupDirectory, results: groupResults });
      for (const r of groupResults) allResults.push({ storageId: group.storageId, ...r });
    };
    try {
      await withEffectLease(convertGroup);
    } catch (error) {
      return {
        error: `Native dependsOn conversion did not finish for storage ${group.storageId} (${error instanceof Error ? `${error.name}: ${error.message}`.slice(0, 300) : "unknown error"}); no candidate was reported converted.`,
        ...(allResults.length ? { results: allResults } : {}),
      };
    } finally {
      await coordination?.close();
      await backupAdmission?.close();
      await store.close();
    }
  }
  return {
    ...(firstBackupDirectory === undefined ? {} : { backupDirectory: firstBackupDirectory }),
    backups: allBackups,
    results: allResults,
    groups: groupOutcomes,
  };
}

function blockedDiagram(code: string, message: string) {
  return {
    version: 1 as const,
    status: "blocked" as const,
    findings: [{ code, severity: "error" as const, message }],
    repairs: [],
    storageCount: 0,
    recoveredTransactions: 0,
  };
}

function probeDoctorVault(target: DoctorTarget, bindingRequired?: true) {
  if (target.config) return probeDiagramVault(target.config, bindingRequired);
  return probeVaultAdmission({
    vaultPath: target.sourceRoot,
    ...(isProjectPath(target.projectRoot, target.sourceRoot)
      ? { allowedSymlinkRoots: storageSymlinkRoots(target.projectRoot) }
      : {}),
    ...(bindingRequired ? { bindingRequired } : {}),
  });
}

export async function runApplicationDoctor(
  target: DoctorTarget,
  repair: boolean,
  mode?: "owner-bound",
) {
  if (!repair) return runApplicationDoctorWithAdmission(target, false);
  let admission: Awaited<ReturnType<typeof probeDoctorVault>>;
  try {
    admission = await probeDoctorVault(target, mode === "owner-bound" ? true : undefined);
  } catch (error) {
    const code = error instanceof FrameworkError ? error.code : undefined;
    if (code === "VAULT_OWNER_UNVERIFIABLE" && mode === "owner-bound") {
      // A clean staged retry needs no write authority. Run the same model admission and
      // source/journal observations as a check, never as a legacy repair.
      const observed = await runApplicationDoctorWithAdmission(target, false, undefined, true);
      if (observed.diagram.status === "ok") return observed;
    }
    const diagram =
      code === "VAULT_COORDINATOR_CONFLICT"
        ? blockedDiagram(
            code,
            "The explicit SQLite coordinator conflicts with the vault owner record.",
          )
        : code === "VAULT_OWNER_UNVERIFIABLE"
          ? blockedDiagram(
              "DOCTOR_OWNER_BOUND_REPAIR_UNAVAILABLE",
              "Doctor could not verify the storage owner. No automatic repair was attempted.",
            )
          : blockedDiagram(
              "DOCTOR_DIAGRAM_UNAVAILABLE",
              "Doctor could not check storage owner admission. No automatic repair was attempted.",
            );
    return { diagram, allLegacyConverted: false };
  }
  try {
    return await runApplicationDoctorWithAdmission(
      target,
      true,
      admission.kind === "owner-bound" ? admission : undefined,
    );
  } finally {
    await admission.close();
  }
}

async function runApplicationDoctorWithAdmission(
  target: DoctorTarget,
  repair: boolean,
  admission?: OwnerBoundVaultAdmission,
  ownerBoundPresentation = admission !== undefined,
) {
  const selected = target.projectModel?.storagePath ?? target.storagePaths?.[0];
  if (
    ownerBoundPresentation &&
    ((admission && admission.physicalRoot !== target.sourceRoot) ||
      target.explicitStandalone ||
      !selected ||
      (target.storagePaths && target.storagePaths.length !== 1) ||
      path.dirname(selected) !== path.join(target.projectRoot, ".local", "models") ||
      target.sourceRoot !== path.join(target.projectRoot, ".local", "objects"))
  )
    return {
      diagram: blockedDiagram(
        "DOCTOR_OWNER_BOUND_REPAIR_UNAVAILABLE",
        "Owner-bound Doctor repair requires a directly selected primary model and its canonical project vault.",
      ),
      allLegacyConverted: false,
    };
  if (repair && target.storagePaths?.length !== 0 && !target.explicitStandalone) {
    try {
      const { assertProjectDoctorRepair } = await import("./app/storage-migrations.ts");
      await assertProjectDoctorRepair(target.projectRoot);
    } catch (error) {
      const message =
        error instanceof FrameworkError && error.code === "CONFIG"
          ? error.message
          : "Project storage could not be safely classified for repair. Inspect the storage layout and its migration metadata before retrying.";
      return {
        diagram: blockedDiagram("DOCTOR_PROJECT_LAYOUT_BLOCKED", message),
        allLegacyConverted: false,
      };
    }
  }
  const sourceOwners = new Map<string, NonNullable<NativeConversionGroup["owner"]>>();
  let nativeConversion: NativeConversionOutcome | undefined;
  const diagram =
    target.storagePaths?.length === 0
      ? {
          version: 1 as const,
          status: "not-applicable" as const,
          findings: [],
          repairs: [],
          storageCount: 0,
          recoveredTransactions: 0,
        }
      : await import("#diagram/dot-local/doctor.js")
          .then(({ runDiagramDoctor }) =>
            runDiagramDoctor({
              projectRoot: target.projectRoot,
              repair,
              ...(target.storagePaths === undefined ? {} : { storagePaths: target.storagePaths }),
              ...(target.projectModel === undefined ? {} : { projectModel: target.projectModel }),
              ...(target.config === undefined ? {} : { config: target.config }),
              ...(ownerBoundPresentation
                ? {
                    ownerBoundPresentation: true as const,
                    ownerAdmission: admission,
                    onOwnerBoundNativeConversion: (outcome: NativeConversionOutcome) => {
                      nativeConversion = outcome;
                    },
                  }
                : {}),
              ...(repair && !ownerBoundPresentation
                ? {
                    onNativeSourceOwner: ({ storageId, ...owner }) => {
                      sourceOwners.set(storageId, owner);
                    },
                  }
                : {}),
            }),
          )
          .catch(() =>
            blockedDiagram(
              "DOCTOR_DIAGRAM_UNAVAILABLE",
              "Diagram diagnosis or repair did not finish. Preserve existing recovery files and rerun --check.",
            ),
          );
  // NE5/R3-E8: in repair mode only, convert diagnosed legacy native
  // dependsOn records grouped PER STORAGE (own source root, backup
  // root and config). --check never reaches this branch.
  const legacyNativeFindings = (
    diagram.findings as readonly {
      readonly code: string;
      readonly storageId?: string;
      readonly path?: string;
      readonly elementIds?: readonly string[];
      readonly checksum?: string;
    }[]
  ).filter((finding) => finding.code === "LEGACY_NATIVE_DEPENDS_ON");
  for (const finding of diagram.findings)
    if (finding.code === "DUPLICATE_STORAGE_ID" && "storageId" in finding && finding.storageId)
      sourceOwners.delete(finding.storageId);
  const groupsByStorage = new Map<string, NativeConversionGroup>();
  for (const finding of legacyNativeFindings) {
    const storageId = finding.storageId ?? "";
    const owner = sourceOwners.get(storageId);
    const group =
      groupsByStorage.get(storageId) ??
      ({
        storageId,
        ...(owner === undefined ? {} : { owner }),
        findings: [],
      } satisfies NativeConversionGroup);
    groupsByStorage.set(storageId, group);
    for (const recordId of finding.elementIds ?? [])
      (group.findings as { path?: string; recordId: string; checksum?: string }[]).push({
        ...(finding.path === undefined ? {} : { path: finding.path }),
        recordId,
        ...(finding.checksum === undefined ? {} : { checksum: finding.checksum }),
      });
  }
  if (repair && !ownerBoundPresentation && legacyNativeFindings.length > 0) {
    nativeConversion = await convertLegacyNativeDependencies({
      projectRoot: target.projectRoot,
      groups: [...groupsByStorage.values()],
    });
  }
  const convertedKeys = new Set(
    (nativeConversion?.results ?? [])
      .filter((r) => r.state === "applied" || r.state === "already-applied")
      .map((r) => `${r.storageId}:${r.path}:${r.recordId.toLowerCase()}`),
  );
  const allLegacyConverted =
    nativeConversion !== undefined &&
    (!ownerBoundPresentation || nativeConversion.error === undefined) &&
    legacyNativeFindings.every((finding) =>
      (finding.elementIds ?? []).every((id) =>
        convertedKeys.has(`${finding.storageId ?? ""}:${finding.path ?? ""}:${id.toLowerCase()}`),
      ),
    );
  const diagramOut = nativeConversion === undefined ? diagram : { ...diagram, nativeConversion };
  return { diagram: diagramOut, allLegacyConverted };
}

async function runDoctorMigrate(args: readonly string[]): Promise<number> {
  const { values } = parseArgs({
    args: [...args],
    options: { project: { type: "string" }, help: { type: "boolean", short: "h" } },
  });
  if (values.help) {
    process.stdout.write(
      "Usage: dot-local doctor migrate [--project <directory>]\nStop all project writers before upgrading.\n",
    );
    return 0;
  }
  if (values.project !== undefined && !values.project.trim())
    throw new TypeError("Project path must not be empty.");
  const projectRoot =
    values.project === undefined
      ? await discoverProject(process.cwd())
      : path.resolve(values.project);
  if (!(await fs.stat(projectRoot)).isDirectory())
    throw new TypeError("Project directory is not a directory.");
  await assertUnmarkedDiagramRoute(
    path.join(projectRoot, ".local", "objects"),
    storageSymlinkRoots(projectRoot),
  );
  const { runStorageMigrations } = await import("./app/storage-migrations.ts");
  const report = await runStorageMigrations(projectRoot, "explicit");
  process.stdout.write(`${JSON.stringify({ status: "complete", ...report })}\n`);
  return 0;
}

async function runPlacementPreview(args: readonly string[]): Promise<number> {
  const { values } = parseArgs({
    args: [...args],
    options: { project: { type: "string" }, config: { type: "string" } },
  });
  if (!values.project?.trim() || values.config?.trim() === "")
    throw new TypeError("Specify --project <directory> and nonempty configuration paths.");
  const selection = await resolveDoctorTarget({
    cwd: process.cwd(),
    application: true,
    project: values.project,
    ...(values.config ? { configFile: values.config } : {}),
  });
  if (selection.status === "blocked" || !selection.target.config) {
    process.stdout.write(
      `${JSON.stringify({
        schema: "object-placement-preview/v1",
        complete: false,
        diagnostics: [{ code: selection.status === "blocked" ? selection.code : "NO_CONFIG" }],
        candidates: [],
      })}\n`,
    );
    return 3;
  }
  const { previewPlacement } = await import("./app/placement-preview.ts");
  const report = await previewPlacement({
    projectRoot: selection.target.projectRoot,
    config: selection.target.config,
  });
  process.stdout.write(`${JSON.stringify(report)}\n`);
  return report.complete ? 0 : 3;
}

export async function runDoctorCli(args: readonly string[]): Promise<number> {
  if (args[0] === "migrate") {
    try {
      return await runDoctorMigrate(args.slice(1));
    } catch (error) {
      const message = error instanceof Error ? error.message : "Storage migration failed.";
      process.stderr.write(`${JSON.stringify({ status: "failed", error: message })}\n`);
      return 1;
    }
  }
  if (args.length === 1 && (args[0] === "--help" || args[0] === "-h")) {
    process.stdout.write(usage);
    return 0;
  }
  try {
    if (args[0] === "preview-placement") return await runPlacementPreview(args.slice(1));
    const options = parse(args);
    const selection = await resolveDoctorTarget({
      cwd: process.cwd(),
      application: options.application,
      ...(options.root === undefined ? {} : { root: options.root }),
      ...(options.project === undefined ? {} : { project: options.project }),
      ...(options.config === undefined ? {} : { configFile: options.config }),
    });
    if (selection.status === "blocked") {
      process.stdout.write(
        `${JSON.stringify({
          version: 1,
          status: "incomplete",
          mode: options.repair ? "repair" : "check",
          requestedProbes: options.checks,
          probes: [],
          findings: [{ code: selection.code, severity: "error", message: selection.message }],
        })}\n`,
      );
      return 3;
    }
    const target = selection.target;
    if (
      options.repair &&
      options.root === undefined &&
      target.config &&
      target.sourceRoot === path.join(target.projectRoot, ".local", "objects")
    ) {
      const { isFreshDoctorVault, runStorageMigrations } = await import(
        "./app/storage-migrations.ts"
      );
      if (await isFreshDoctorVault(target.projectRoot, options.project !== undefined)) {
        const admission = await probeDoctorVault(target);
        try {
          if (admission.kind !== "owner-bound") {
            await assertUnmarkedDiagramRoute(
              path.join(target.projectRoot, ".local"),
              storageSymlinkRoots(target.projectRoot),
            );
            const { ensureSubsystemLayout } = await import("./subsystems/layout.ts");
            await ensureSubsystemLayout(target.projectRoot, target.config);
            await runStorageMigrations(target.projectRoot, "startup", target.config);
          }
        } finally {
          await admission.close();
        }
      }
    }
    const storagePolicy = isProjectPath(target.projectRoot, target.sourceRoot)
      ? { allowedSymlinkRoots: storageSymlinkRoots(target.projectRoot) }
      : {};
    let definitions: DoctorCheckOptions["definitions"];
    if (options.checks.some((id) => id === "source-validation" || id === "materialization")) {
      try {
        definitions = (await import("./registry.ts")).coreDefinitions;
      } catch {
        // Schema-dependent probes block without disabling unrelated optional checks.
      }
    }
    const builtinProbes = await buildDoctorCliProbes(options.checks, {
      ...storagePolicy,
      ...(definitions === undefined ? {} : { definitions }),
      sourceRoot: target.sourceRoot,
      projectRoot: target.projectRoot,
      ...(target.configFile === undefined ? {} : { configFile: target.configFile }),
      ...(options.cache === undefined ? {} : { cacheFile: path.resolve(options.cache) }),
      ...(options.output === undefined
        ? {}
        : { materializedDirectory: path.resolve(options.output) }),
    });
    const report = await runDoctorReport({
      ...storagePolicy,
      root: target.sourceRoot,
      probes: options.checks,
      builtinProbes,
      ...(options.budgetMs === undefined ? {} : { budgetMs: options.budgetMs }),
    });
    if (!options.application) {
      process.stdout.write(`${JSON.stringify(report)}\n`);
      return doctorExitCode(report);
    }
    const { diagram, allLegacyConverted } = await runApplicationDoctor(target, options.repair);
    const incomplete = report.status === "incomplete" || diagram.status === "blocked";
    process.stdout.write(
      `${JSON.stringify({
        ...report,
        status: incomplete ? "incomplete" : "complete",
        mode: options.repair ? "repair" : "check",
        diagram,
      })}\n`,
    );
    if (incomplete) return 3;
    if (
      !allLegacyConverted &&
      (diagram.status === "findings" ||
        diagram.findings.some((finding) => finding.severity === "error"))
    )
      return 2;
    if (
      allLegacyConverted &&
      diagram.findings.some(
        (finding) => finding.code !== "LEGACY_NATIVE_DEPENDS_ON" && finding.severity === "error",
      )
    )
      return 2;
    return doctorExitCode(report);
  } catch {
    process.stdout.write(
      `${JSON.stringify({ version: 1, status: "failed", error: "Invalid doctor request." })}\n`,
    );
    return 1;
  }
}
