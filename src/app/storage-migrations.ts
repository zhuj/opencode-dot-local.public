import { lstat, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { FrameworkError } from "../lib/errors.ts";
import { errorCode } from "../lib/vault/confined-directory.ts";
import type { ConfinedFilesystem } from "../lib/vault/confined-filesystem.ts";
import { projectStateFilesystem } from "../storage-paths.ts";
import { detectV2Sources } from "./legacy-storage-layout.ts";
import {
  type MigrationState,
  readStorageMigration,
  stampStorageMigration,
} from "./storage-migration-state.ts";

const currentLayoutVersion = 3;
const firstModernVersion = 3;
const legacyVersion = 2;
const firstPublicationId = "261217-v2-to-v3";

function offlineMigrationRequired(): FrameworkError {
  return new FrameworkError(
    "CONFIG",
    "Existing storage requires an offline migration. Stop all project writers and run dot-local doctor migrate.",
  );
}

function missing(error: unknown): [] {
  if (errorCode(error) === "ENOENT") return [];
  throw error;
}

async function entryExists(filename: string): Promise<boolean> {
  try {
    await lstat(filename);
    return true;
  } catch (error) {
    if (errorCode(error) === "ENOENT") return false;
    throw error;
  }
}

async function storageLayout(files: ConfinedFilesystem) {
  const entries = await files.readDirectory().catch(missing);
  const names = new Set(entries.map(({ name }) => name));
  if (names.has("model.yaml"))
    throw new FrameworkError(
      "CONFIG",
      names.has("models")
        ? "Both project and legacy diagram storage exist. Inspect them separately with doctor --root before restarting."
        : "Standalone diagram storage is not a migration target. Open it with editor --storage or inspect it with doctor --root.",
    );
  const modernRoots = entries.filter(({ name }) => name === "objects" || name === "models");
  for (const entry of modernRoots) await files.ensureDirectory(entry.name, false);
  return {
    modern: modernRoots.length > 0,
    v1:
      names.has(".subsystem-layout-v1") ||
      names.has(".local.yaml") ||
      (entries.some((entry) => entry.name === ".progress" && entry.isDirectory()) &&
        (await files.readDirectory(".progress").catch(missing)).some(
          ({ name }) => name === ".objects",
        )),
  };
}

function scriptDirectory(): URL {
  const module = new URL(import.meta.url);
  const folder = module.pathname.endsWith(".ts")
    ? "../../dist/migration/"
    : module.pathname.endsWith("/libs/common.js")
      ? "../migration/"
      : "./migration/";
  return new URL(folder, module);
}

async function migrationPlan(from: number) {
  const directory = scriptDirectory();
  const steps = (await readdir(directory, { withFileTypes: true })).flatMap((entry) => {
    const [, id, from, to, online] =
      /^(\d{6}-v([1-9]\d*)-to-v([1-9]\d*))(\.online)?\.mjs$/.exec(entry.name) ?? [];
    if (!id || !entry.isFile()) return [];
    return [{ name: entry.name, id, from: Number(from), to: Number(to), online: !!online }];
  });
  const plan: typeof steps = [];
  for (let version = from; version < currentLayoutVersion; ) {
    const matches = steps.filter((step) => step.from === version);
    const [step] = matches;
    if (matches.length !== 1 || !step || step.to <= version || step.to > currentLayoutVersion)
      throw new FrameworkError(
        "CONFIG",
        `Expected one installed migration from storage v${version}.`,
      );
    plan.push(step);
    version = step.to;
  }
  return { directory, plan };
}

async function runStep(script: URL, source: string): Promise<void> {
  const child = Bun.spawn(
    [process.execPath, "--no-install", fileURLToPath(script), source, "--apply"],
    {
      stdin: "ignore",
      stdout: "ignore",
      stderr: "pipe",
    },
  );
  const [code, stderr] = await Promise.all([child.exited, new Response(child.stderr).text()]);
  if (code !== 0)
    throw new FrameworkError(
      "CONFIG",
      stderr.trim() || `Storage migration failed with exit code ${code}.`,
    );
}

async function readPublishedMigration(projectRoot: string) {
  const files = projectStateFilesystem(projectRoot);
  try {
    return await readStorageMigration(files);
  } finally {
    await files.close();
  }
}

type StorageDisposition =
  | { readonly kind: "absent" }
  | { readonly kind: "current"; readonly state: MigrationState; readonly needsStamp: boolean }
  | { readonly kind: "upgrade"; readonly version: number };

async function classifyProjectStorage(
  files: ConfinedFilesystem,
  source: string,
): Promise<StorageDisposition> {
  const present = await entryExists(source);
  if ((await entryExists(`${source}.v3`)) || (!present && (await entryExists(`${source}.old`))))
    throw new FrameworkError(
      "CONFIG",
      "Storage migration was interrupted. Stop writers and inspect .local.old and .local.v3 before restarting.",
    );
  if (!present) return { kind: "absent" };
  const layout = await storageLayout(files);
  const metadata = await readStorageMigration(files);
  if (
    (await entryExists(`${source}.old`)) &&
    (!metadata.config ||
      !metadata.manifest ||
      !metadata.config.history.some(
        ({ id, from, to }) =>
          id === firstPublicationId && from === legacyVersion && to === firstModernVersion,
      ))
  )
    throw new FrameworkError(
      "CONFIG",
      "Storage publication is not confirmed: .local.old exists without matching v2-to-v3 history in both metadata files. Stop writers and inspect the original and published storage before restarting.",
    );
  const version =
    metadata.state?.currentVersion ?? (layout.modern ? firstModernVersion : legacyVersion);
  if (layout.v1)
    throw new FrameworkError("CONFIG", "Legacy storage is not supported by this migration.");
  if (version > currentLayoutVersion)
    throw new FrameworkError("CONFIG", "Storage is newer than this dot-local release.");
  const legacy = metadata.legacyRoot || (await detectV2Sources(files));
  if (layout.modern && (version < firstModernVersion || legacy))
    throw new FrameworkError("CONFIG", "Mixed v2 and v3 storage; no migration was attempted.");
  if (!(layout.modern || legacy || metadata.state)) return { kind: "absent" };
  if (version === currentLayoutVersion) {
    if (!layout.modern)
      throw new FrameworkError(
        "CONFIG",
        "Versioned storage is missing its expected objects or models root.",
      );
    return {
      kind: "current",
      state: metadata.state ?? { currentVersion: version, history: [] },
      needsStamp: !metadata.config || !metadata.manifest,
    };
  }
  return { kind: "upgrade", version };
}

/** Bare doctor needs an existing project state boundary, not an arbitrary empty cwd. */
export async function isFreshDoctorVault(projectRoot: string, explicitProject: boolean) {
  const files = projectStateFilesystem(projectRoot);
  try {
    const source = path.join(projectRoot, ".local");
    if (!(await entryExists(source))) {
      if (!explicitProject) return false;
    } else {
      const entries = await files.readDirectory();
      if (entries.some(({ name }) => ![".config.yaml", ".gitignore"].includes(name))) return false;
    }
    return (await classifyProjectStorage(files, source)).kind === "absent";
  } finally {
    await files.close();
  }
}

/** Admit existing project repair without stamping metadata or loading a migration. */
export async function assertProjectDoctorRepair(projectRoot: string): Promise<void> {
  const files = projectStateFilesystem(projectRoot);
  try {
    const layout = await classifyProjectStorage(files, path.join(projectRoot, ".local"));
    if (layout.kind === "upgrade") throw offlineMigrationRequired();
  } finally {
    await files.close();
  }
}

export async function runStorageMigrations(projectRoot: string, mode: "startup" | "explicit") {
  const files = projectStateFilesystem(projectRoot);
  const source = path.join(projectRoot, ".local");
  try {
    const layout = await classifyProjectStorage(files, source);
    if (layout.kind === "absent") return { currentVersion: null, applied: [] };
    if (layout.kind === "current") {
      if (layout.needsStamp) await stampStorageMigration(files, layout.state);
      return { currentVersion: layout.state.currentVersion, applied: [] };
    }
    if (mode === "startup" && layout.version <= legacyVersion) throw offlineMigrationRequired();
    const { directory, plan } = await migrationPlan(layout.version);
    if (mode === "startup" && plan.some((step) => !step.online)) throw offlineMigrationRequired();
    // Offline scripts replace the state directory. Do not carry its old admission across a step.
    await files.close();
    const applied: string[] = [];
    for (const step of plan) {
      await runStep(new URL(step.name, directory), source);
      // Each script owns publication and must stamp both mirrors as part of its upgrade.
      const updated = await readPublishedMigration(projectRoot);
      const entry = updated.state?.history.at(-1);
      if (
        updated.config?.currentVersion !== step.to ||
        updated.manifest?.currentVersion !== step.to ||
        entry?.id !== step.id ||
        entry.from !== step.from
      )
        throw new FrameworkError(
          "CONFIG",
          `Migration did not record its completed step: ${step.name}`,
        );
      applied.push(step.id);
    }
    return { currentVersion: currentLayoutVersion, applied };
  } finally {
    await files.close();
  }
}
