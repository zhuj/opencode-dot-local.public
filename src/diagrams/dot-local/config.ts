import { createHash } from "node:crypto";
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { isMap, parseDocument, stringify } from "yaml";
import { z } from "zod";
import { defineConfig, type FrameworkConfigInput } from "../../lib/config.ts";
import type { FrameworkConfig } from "../../lib/types.ts";
import { DomainError, type ModelDocument } from "../contracts.js";
import { flexCardTypesSchema } from "../flex-cards.js";
import { identityAliasesSchema } from "../object-merge/schemas.js";
import { identifierSchema, versionSchema } from "../profiles.js";
import { DEFAULT_GIT_SYNC_CONFIG, type GitSyncConfig } from "./git-sync.js";

export const STORAGE_CONFIG_FILE = "model.yaml";
const pin = z.object({ id: identifierSchema, version: versionSchema }).strict();
const timer = z.number().int().min(100).max(86_400_000);
const sourceScopeSchema = z.discriminatedUnion("kind", [
  z
    .object({ version: z.literal(1), kind: z.literal("project"), primaryModelId: identifierSchema })
    .strict(),
  z.object({ version: z.literal(1), kind: z.literal("isolated") }).strict(),
]);
export type SourceScopeBinding = z.infer<typeof sourceScopeSchema>;
const gitSchema = z
  .object({
    commit: z
      .object({
        enabled: z.boolean().default(false),
        idleMs: timer.default(60_000),
        maxIntervalMs: timer.default(900_000),
      })
      .strict()
      .default(DEFAULT_GIT_SYNC_CONFIG.commit),
    push: z
      .object({
        enabled: z.boolean().default(false),
        idleMs: timer.default(900_000),
        maxIntervalMs: timer.default(3_600_000),
        remote: z.string().min(1).max(256).optional(),
      })
      .strict()
      .default(DEFAULT_GIT_SYNC_CONFIG.push),
  })
  .strict()
  .default(DEFAULT_GIT_SYNC_CONFIG);
const modelerSchema = z
  .object({
    schemaVersion: z.literal(1).default(1),
    id: identifierSchema,
    name: z.string().trim().min(1).max(200),
    revision: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).default(0),
    managedBy: z.literal("glsp-modeler").optional(),
    sourceScope: sourceScopeSchema.optional(),
    profile: pin.default({ id: "universal", version: "1.0.0" }),
    systems: z.array(pin).max(256).optional(),
    flexCardTypes: flexCardTypesSchema.optional(),
    identityAliases: identityAliasesSchema.optional(),
    format: z.enum(["yaml", "json"]).default("yaml"),
    debounceMs: z.number().int().min(10).max(60_000).default(150),
    rescanIntervalMs: z.number().int().min(100).max(3_600_000).default(60_000),
  })
  .strict();

export interface StorageConfig extends Record<string, unknown> {
  root: string;
  modeler: z.infer<typeof modelerSchema>;
  git: GitSyncConfig;
  sqlite: Record<string, unknown>;
  embeddings: Record<string, unknown>;
}

export function storagePath(input: string): string {
  const expanded =
    input === "~" ? homedir() : input.startsWith("~/") ? join(homedir(), input.slice(2)) : input;
  if (!expanded || expanded.includes("\0"))
    throw new DomainError(
      "INVALID_STORAGE_PATH",
      "A storage needs a valid filesystem path.",
      [],
      400,
    );
  return resolve(expanded);
}

export function withinStorage(root: string, input: string): string {
  const target = resolve(root, input);
  const local = relative(root, target);
  if (local === ".." || local.startsWith(`..${sep}`) || isAbsolute(local))
    throw new DomainError(
      "INVALID_STORAGE_CONFIG",
      "Source and cache paths must remain inside the selected storage.",
    );
  return target;
}

export function parseSourceData(contents: string, filename: string): unknown {
  try {
    if (filename.endsWith(".json")) return JSON.parse(contents);
    const document = parseDocument(contents, {
      uniqueKeys: true,
      merge: false,
      logLevel: "silent",
    });
    if (document.errors.length || document.warnings.length) throw new Error("Invalid YAML");
    return document.toJS({ maxAliasCount: 30 });
  } catch {
    throw new DomainError(
      "INVALID_SOURCE_FILE",
      `Cannot parse ${filename.slice(0, 160)}. Repair its JSON or YAML before editing.`,
      [],
      422,
    );
  }
}

export function sourceText(value: unknown, filename: string): string {
  return filename.endsWith(".json")
    ? `${JSON.stringify(value, null, 2)}\n`
    : stringify(value, { lineWidth: 100, aliasDuplicateObjects: false });
}

export function newStorageConfig(
  root: string,
  document?: ModelDocument,
  sourceScope?: SourceScopeBinding,
): StorageConfig {
  const digest = createHash("sha256").update(root).digest("hex").slice(0, 16);
  return {
    root: "objects",
    sqlite: { path: ".cache/index.sqlite", driver: "bun", lockPath: ".cache/objects-lock.sqlite" },
    embeddings: { provider: "disabled" },
    writes: { checksumGuard: true },
    modeler: {
      schemaVersion: 1,
      id: document?.id ?? `storage-${digest}`,
      name:
        document?.name ?? (basename(root) === ".local" ? basename(dirname(root)) : basename(root)),
      revision: document?.revision ?? 0,
      profile: document?.profile ?? { id: "universal", version: "1.0.0" },
      ...(document ? { managedBy: "glsp-modeler" as const } : {}),
      ...(sourceScope ? { sourceScope } : {}),
      ...(document?.systems ? { systems: document.systems } : {}),
      ...(document?.flexCardTypes
        ? { flexCardTypes: structuredClone(document.flexCardTypes) }
        : {}),
      ...(document?.identityAliases
        ? { identityAliases: structuredClone(document.identityAliases) }
        : {}),
      format: "yaml",
      debounceMs: 150,
      rescanIntervalMs: 60_000,
    },
    git: structuredClone(DEFAULT_GIT_SYNC_CONFIG),
  };
}

function storageMapping(contents: string): Record<string, unknown> {
  const raw = parseSourceData(contents, STORAGE_CONFIG_FILE);
  if (!raw || typeof raw !== "object" || Array.isArray(raw))
    throw new DomainError("INVALID_STORAGE_CONFIG", "model.yaml must contain a mapping.");
  return raw as Record<string, unknown>;
}

function parseStorageMapping(
  value: Record<string, unknown>,
  root: string,
  trustRuntime: boolean,
): StorageConfig {
  const defaults = newStorageConfig(root);
  const result = modelerSchema.safeParse(value.modeler ?? defaults.modeler);
  const git = gitSchema.safeParse(trustRuntime ? (value.git ?? {}) : {});
  if (!result.success || !git.success)
    throw new DomainError(
      "INVALID_STORAGE_CONFIG",
      "model.yaml has invalid modeler or Git settings.",
      [],
      422,
    );
  // Automatic discovery and the standard project editor trust model identity and
  // presentation only. Only explicitly selected legacy storages configure runtime effects.
  if (!trustRuntime) return { ...defaults, modeler: result.data };
  const directory = typeof value.root === "string" ? value.root : "objects";
  const sqlite =
    value.sqlite && typeof value.sqlite === "object" && !Array.isArray(value.sqlite)
      ? (value.sqlite as Record<string, unknown>)
      : {};
  const embeddings =
    value.embeddings && typeof value.embeddings === "object" && !Array.isArray(value.embeddings)
      ? (value.embeddings as Record<string, unknown>)
      : { provider: "disabled" };
  const sourceDirectory = withinStorage(root, directory);
  if (
    relative(root, sourceDirectory)
      .split(sep)
      .some((part) =>
        [".cache", ".transactions", ".locks", ".git", ".object-mcp-operations"].includes(
          part.toLowerCase(),
        ),
      )
  ) {
    throw new DomainError(
      "INVALID_STORAGE_CONFIG",
      "The authoritative source root must stay outside cache, Git and recovery directories.",
    );
  }
  const dbPath = typeof sqlite.path === "string" ? sqlite.path : ".cache/index.sqlite";
  const db = withinStorage(root, dbPath);
  if (!relative(join(root, ".cache"), db) || relative(join(root, ".cache"), db).startsWith(".."))
    throw new DomainError(
      "INVALID_STORAGE_CONFIG",
      "The derived SQLite cache must be a file below .cache.",
    );
  if (sqlite.driver !== undefined && sqlite.driver !== "bun")
    throw new DomainError(
      "INVALID_STORAGE_CONFIG",
      "This editor uses Bun SQLite. Set sqlite.driver to bun.",
    );
  if (embeddings.apiKey !== undefined)
    throw new DomainError(
      "INVALID_STORAGE_CONFIG",
      "Use embeddings.apiKeyEnv instead of storing a secret in a source-controlled configuration.",
    );
  return {
    ...value,
    root: directory,
    modeler: result.data,
    git: git.data,
    sqlite: { ...sqlite, path: dbPath, driver: "bun", lockPath: ".cache/objects-lock.sqlite" },
    embeddings,
  };
}

export function parseStorageConfig(
  contents: string,
  root: string,
  trustRuntime = true,
): StorageConfig {
  return parseStorageMapping(storageMapping(contents), root, trustRuntime);
}

/** Automatic admission never treats an authored custom root as the default vault. */
export function discoveredStorageConfig(
  contents: string,
  root: string,
  id: string,
): StorageConfig | undefined {
  const value = storageMapping(contents);
  const config = parseStorageMapping(value, root, false);
  if (config.modeler.managedBy !== "glsp-modeler" || config.modeler.id !== id) return;
  if (
    config.modeler.sourceScope?.kind !== "project" &&
    value.root !== undefined &&
    (typeof value.root !== "string" || resolve(root, value.root) !== join(root, config.root))
  ) {
    throw new DomainError(
      "EXPLICIT_STORAGE_REQUIRED",
      "This isolated model declares a custom source root. Stop any previous writer and open the trusted storage explicitly with --storage.",
      [],
      409,
    );
  }
  return config;
}

/** Runtime policy must never be serialized as the authored manifest. */
export function sourceWithModel(contents: string, model: ModelDocument): string {
  const manifest = parseDocument(contents, { uniqueKeys: true, merge: false, logLevel: "silent" });
  const layout = manifest.get("modeler", true);
  if (
    manifest.errors.length ||
    manifest.warnings.length ||
    !isMap(manifest.contents) ||
    (layout !== undefined && !isMap(layout))
  ) {
    throw new DomainError(
      "INVALID_STORAGE_CONFIG",
      "The model manifest needs an editable modeler mapping.",
      [],
      422,
    );
  }
  const { id, name, revision, profile, systems, flexCardTypes, identityAliases } = model;
  for (const [key, value] of Object.entries({
    id,
    name,
    revision,
    profile,
    systems,
    flexCardTypes,
    identityAliases,
  })) {
    if (value !== undefined) manifest.setIn(["modeler", key], value);
    else if (layout) manifest.deleteIn(["modeler", key]);
  }
  return manifest.toString({ lineWidth: 0 });
}

/** Pass only upstream configuration keys. Application metadata remains in the same file. */
export function frameworkConfig(config: StorageConfig, root: string): Record<string, unknown> {
  const keys = ["chunking", "search", "mcp", "journalRetention"];
  const extra = Object.fromEntries(
    keys.filter((key) => config[key] !== undefined).map((key) => [key, config[key]]),
  );
  const sync = {
    ...(config.sync && typeof config.sync === "object" && !Array.isArray(config.sync)
      ? (config.sync as Record<string, unknown>)
      : {}),
  };
  delete sync.allowedSymlinkRoots;
  const writes =
    config.writes && typeof config.writes === "object" && !Array.isArray(config.writes)
      ? (config.writes as Record<string, unknown>)
      : {};
  return {
    ...extra,
    root: withinStorage(root, config.root),
    sqlite: {
      ...config.sqlite,
      path: withinStorage(root, String(config.sqlite.path)),
      lockPath: join(root, ".cache", "objects-lock.sqlite"),
    },
    embeddings: config.embeddings,
    writes: { ...writes, checksumGuard: true },
    sync: {
      ...sync,
      confineSourceDirectories: true,
      watch: true,
      debounceMs: config.modeler.debounceMs,
      rescanIntervalMs: config.modeler.rescanIntervalMs,
    },
  };
}

/** Effective native configuration for a model that owns its own sources. */
export function isolatedFrameworkConfig(
  config: StorageConfig,
  root: string,
  trustRuntime: boolean,
): FrameworkConfig {
  const source = defineConfig(frameworkConfig(config, root) as FrameworkConfigInput, root);
  return trustRuntime
    ? source
    : { ...source, sync: { ...source.sync, allowedSymlinkRoots: [root] } };
}
