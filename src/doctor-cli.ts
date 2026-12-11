import { randomUUID } from "node:crypto";
import * as fs from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import { resolveDoctorTarget } from "./app/doctor-target.ts";
import type { DoctorCheckOptions } from "./lib/doctor/checks.ts";
import type { DoctorProbe, DoctorProbeId } from "./lib/doctor/index.ts";
import { DOCTOR_PROBES, doctorExitCode, runDoctorReport } from "./lib/doctor/index.ts";
import type { FrameworkConfig } from "./lib/types.ts";
import { isProjectPath, storageSymlinkRoots } from "./storage-paths.ts";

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
       bun src/cli.ts doctor --root <existing source or storage directory> [--repair|--check]
                      [--checks root,inventory,config,source-validation,cache,materialization]
                      [--cache <file>] [--out <directory>] [--budget-ms <number>]

With no arguments, discover the current project (including from subdirectories),
diagnose existing sources and diagram storage, and repair safely recoverable stale
placements with a backup. --check performs the same diagnosis without writing.
--repair explicitly enables storage repairs for a selected --root or --checks run.
Explicit --root or --checks keeps diagnostic-only behavior unless --repair is supplied.
Missing storage is reported, never initialized. Invalid configuration and incomplete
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
  if (values.root !== undefined && values.project !== undefined)
    throw new TypeError("Choose --root or --project.");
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
  readonly owner?: { readonly config: FrameworkConfig; readonly storagePath: string };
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
  const { hashSource, SOURCE_FILE_MAX_BYTES } = await import(
    "./diagrams/dot-local/source-files.js"
  );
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
    const { config: groupConfig, storagePath: backupRoot } = group.owner;
    const sourceRoot = groupConfig.root;
    const store = new FileStore(new ObjectRegistry(coreDefinitions), groupConfig, {
      access: "read-only",
    });
    let coordination: Awaited<ReturnType<typeof createConversionCoordinationLock>>;
    try {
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
        continue;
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
        continue;
      }
      // R4-C1: lock is opened BEFORE backups/writes; unavailable lock
      // blocks the whole group with zero native writes.
      coordination = await createConversionCoordinationLock(groupConfig, args.projectRoot);
      if (coordination === undefined) {
        blockGroup("LOCK_UNAVAILABLE");
        continue;
      }
      const ownerLock = coordination;
      const backupDirectory = `.doctor-backups/${randomUUID()}`;
      firstBackupDirectory ??= backupDirectory;
      const backupsFs = new ConfinedFilesystem(backupRoot, {
        createRoot: false,
        maxFileBytes: SOURCE_FILE_MAX_BYTES,
      });
      const backups: { path: string; backupPath: string; beforeChecksum: string }[] = [];
      try {
        await backupsFs.initialize();
        for (const candidate of candidates) {
          const relative = path.relative(sourceRoot, path.resolve(sourceRoot, candidate.path));
          if (relative.startsWith("..") || path.isAbsolute(relative))
            throw new Error("unsafe candidate path");
          const original = await fs.readFile(path.resolve(sourceRoot, candidate.path), "utf8");
          if (hashSource(original) !== candidate.checksum)
            throw new Error("backup source checksum mismatch");
          const backupPath = `${backupDirectory}/${candidate.path}`;
          await backupsFs.write(backupPath, original, { expectedChecksum: null });
          const backed = await fs.readFile(path.resolve(backupRoot, backupPath), "utf8");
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
        await backupsFs.close();
      }
      // StorageDirectoryBinding rejects semantic-owner roots (e.g.
      // .structree vaults) at construction; confined writes still enforce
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
    } catch (error) {
      return {
        error: `Native dependsOn conversion did not finish for storage ${group.storageId} (${error instanceof Error ? `${error.name}: ${error.message}`.slice(0, 300) : "unknown error"}); no candidate was reported converted.`,
        ...(allResults.length ? { results: allResults } : {}),
      };
    } finally {
      await coordination?.close();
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

export async function runDoctorCli(args: readonly string[]): Promise<number> {
  if (args.length === 1 && (args[0] === "--help" || args[0] === "-h")) {
    process.stdout.write(usage);
    return 0;
  }
  try {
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
    const sourceOwners = new Map<string, NonNullable<NativeConversionGroup["owner"]>>();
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
                repair: options.repair,
                ...(target.storagePaths === undefined ? {} : { storagePaths: target.storagePaths }),
                ...(target.config === undefined ? {} : { config: target.config }),
                ...(options.repair
                  ? {
                      onNativeSourceOwner: ({ storageId, ...owner }) => {
                        sourceOwners.set(storageId, owner);
                      },
                    }
                  : {}),
              }),
            )
            .catch(() => ({
              version: 1 as const,
              status: "blocked" as const,
              findings: [
                {
                  code: "DOCTOR_DIAGRAM_UNAVAILABLE",
                  severity: "error" as const,
                  message:
                    "Diagram diagnosis or repair did not finish. Preserve existing recovery files and rerun --check.",
                },
              ],
              repairs: [],
              storageCount: 0,
              recoveredTransactions: 0,
            }));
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
    const nativeConversion =
      options.repair && legacyNativeFindings.length > 0
        ? await convertLegacyNativeDependencies({
            projectRoot: target.projectRoot,
            groups: [...groupsByStorage.values()],
          })
        : undefined;
    const convertedKeys = new Set(
      (nativeConversion?.results ?? [])
        .filter((r) => r.state === "applied" || r.state === "already-applied")
        .map((r) => `${r.storageId}:${r.path}:${r.recordId.toLowerCase()}`),
    );
    const allLegacyConverted =
      nativeConversion !== undefined &&
      legacyNativeFindings.every((finding) =>
        (finding.elementIds ?? []).every((id) =>
          convertedKeys.has(`${finding.storageId ?? ""}:${finding.path ?? ""}:${id.toLowerCase()}`),
        ),
      );
    const diagramOut = nativeConversion === undefined ? diagram : { ...diagram, nativeConversion };
    const incomplete = report.status === "incomplete" || diagram.status === "blocked";
    process.stdout.write(
      `${JSON.stringify({
        ...report,
        status: incomplete ? "incomplete" : "complete",
        mode: options.repair ? "repair" : "check",
        diagram: diagramOut,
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
