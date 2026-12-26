import { isDeepStrictEqual } from "node:util";
import { isMap, parseDocument } from "yaml";
import { FrameworkError } from "../lib/errors.ts";
import { checksum } from "../lib/vault/checksums.ts";
import { errorCode } from "../lib/vault/confined-directory.ts";
import type { ConfinedFilesystem } from "../lib/vault/confined-filesystem.ts";

const configFile = ".config.yaml";
const manifestFile = ".migration.yaml";

interface MigrationEntry {
  readonly id: string;
  readonly from: number;
  readonly to: number;
  readonly appliedAt: string;
}

export interface MigrationState {
  readonly currentVersion: number;
  readonly history: readonly MigrationEntry[];
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function version(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

function utcTimestamp(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const match = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d{3}))?Z$/.exec(value);
  const date = new Date(value);
  return (
    !!match &&
    Number.isFinite(date.getTime()) &&
    date.toISOString() === `${match[1]}.${match[2] ?? "000"}Z`
  );
}

function migrationState(value: unknown, filename: string): MigrationState {
  const invalid = () => new FrameworkError("CONFIG", `Invalid migration metadata in ${filename}`);
  if (
    !record(value) ||
    Object.keys(value).length !== 2 ||
    !version(value.currentVersion) ||
    !Array.isArray(value.history)
  )
    throw invalid();
  const history: MigrationEntry[] = [];
  const ids = new Set<string>();
  for (const entry of value.history as readonly unknown[]) {
    const previous = history.at(-1);
    if (
      !record(entry) ||
      Object.keys(entry).length !== 4 ||
      typeof entry.id !== "string" ||
      !entry.id.trim() ||
      ids.has(entry.id) ||
      !version(entry.from) ||
      !version(entry.to) ||
      entry.from >= entry.to ||
      (previous !== undefined && previous.to !== entry.from) ||
      !utcTimestamp(entry.appliedAt)
    )
      throw invalid();
    history.push({ id: entry.id, from: entry.from, to: entry.to, appliedAt: entry.appliedAt });
    ids.add(entry.id);
  }
  const last = history.at(-1);
  if (last && last.to !== value.currentVersion) throw invalid();
  return { currentVersion: value.currentVersion, history };
}

async function metadataFile(files: ConfinedFilesystem, filename: string) {
  const bytes = await files.readBytes(filename).catch((error: unknown) => {
    if (errorCode(error) === "ENOENT") return undefined;
    throw error;
  });
  const doc = parseDocument(
    bytes === undefined ? "" : new TextDecoder("utf-8", { fatal: true }).decode(bytes),
  );
  if (doc.errors.length || doc.warnings.length || (doc.contents !== null && !isMap(doc.contents)))
    throw new FrameworkError("CONFIG", `Expected a YAML mapping in ${filename}`);
  const node = doc.get("migration", true);
  const value: unknown = doc.toJS()?.migration;
  if ((doc.has("migration") || value !== undefined) && !isMap(node))
    throw new FrameworkError("CONFIG", `Invalid migration metadata in ${filename}`);
  const state = node === undefined ? undefined : migrationState(value, filename);
  return { filename, doc, state, expectedChecksum: bytes === undefined ? null : checksum(bytes) };
}

async function readMetadata(files: ConfinedFilesystem) {
  const [config, manifest] = await Promise.all([
    metadataFile(files, configFile),
    metadataFile(files, manifestFile),
  ]);
  if (config.state && manifest.state && !isDeepStrictEqual(config.state, manifest.state))
    throw new FrameworkError(
      "CONFIG",
      "Migration metadata in .config.yaml and .migration.yaml disagree.",
    );
  return { config, manifest, state: config.state ?? manifest.state };
}

export async function readStorageMigration(files: ConfinedFilesystem) {
  const { config, manifest, state } = await readMetadata(files);
  return {
    config: config.state,
    manifest: manifest.state,
    legacyRoot: [".local/.structree", "./.local/.structree"].some(
      (root) => config.doc.get("root") === root,
    ),
    state,
  };
}

async function completeMirrors(
  files: ConfinedFilesystem,
  current: Awaited<ReturnType<typeof readMetadata>>,
  state: MigrationState,
): Promise<void> {
  // Completing one missing mirror is safe after interruption. Existing conflicting history is never replaced.
  for (const file of [current.config, current.manifest]) {
    if (file.state) continue;
    file.doc.set("migration", state);
    const contents = file.doc.toString();
    try {
      await files.write(file.filename, contents, { expectedChecksum: file.expectedChecksum });
    } catch (error) {
      if (!(error instanceof FrameworkError)) throw error;
      if (error.code === "STAGE") {
        // An identical concurrent replacement can win between rename and inode validation.
        const observed = await files.readBytes(file.filename);
        if (!Buffer.from(observed).equals(Buffer.from(contents))) throw error;
      } else if (["CHECKSUM_CONFLICT", "ALREADY_EXISTS"].includes(error.code)) {
        if (!isDeepStrictEqual((await metadataFile(files, file.filename)).state, state))
          throw error;
      } else throw error;
    }
  }
}

export async function stampStorageMigration(
  files: ConfinedFilesystem,
  state: MigrationState,
): Promise<void> {
  const current = await readMetadata(files);
  if (current.state && !isDeepStrictEqual(current.state, state))
    throw new FrameworkError(
      "CONFIG",
      "Migration metadata changed during startup. Retry with the current storage version.",
    );
  await completeMirrors(files, current, state);
  const published = await readMetadata(files);
  if (
    !isDeepStrictEqual(published.config.state, state) ||
    !isDeepStrictEqual(published.manifest.state, state)
  )
    throw new FrameworkError("CONFIG", "Migration metadata changed while completing its mirrors.");
}
