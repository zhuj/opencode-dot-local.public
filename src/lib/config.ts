import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { Schema } from "effect";
import { LineCounter, parseDocument } from "yaml";
import { FrameworkError } from "./errors.ts";
import { DEFAULT_REPAIR_OPTIONS } from "./json-repair/types.ts";
import type { EmbeddingConfig, FrameworkConfig } from "./types.ts";

export const LOCAL_STATE_RELATIVE_DIRECTORY = ".local";
export const LOCAL_LOCK_RELATIVE_PATH = `${LOCAL_STATE_RELATIVE_DIRECTORY}/.object-mcp-lock.sqlite`;
export const LOCAL_CONFIG_RELATIVE_PATH = `${LOCAL_STATE_RELATIVE_DIRECTORY}/.config.yaml`;

const positive = Schema.Int.check(
  Schema.isBetween({ minimum: 1, maximum: Number.MAX_SAFE_INTEGER }),
);
const nonnegative = Schema.Int.check(
  Schema.isBetween({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER }),
);
const fraction = Schema.Finite.check(Schema.isBetween({ minimum: 0, maximum: 0.9 }));
const weight = Schema.Finite.check(Schema.isBetween({ minimum: 0, maximum: 100 }));
const text = Schema.NonEmptyString;

export const McpInputRepairConfigSchema = Schema.Struct({
  enabled: Schema.Boolean,
  syntax: Schema.Boolean,
  fuzzyKeys: Schema.Boolean,
  coerceTypes: Schema.Boolean,
  inferWrappers: Schema.Boolean,
  splitArrays: Schema.Boolean,
  maxKeyDistance: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 3 })),
  minConfidence: Schema.Finite.check(Schema.isBetween({ minimum: 0, maximum: 1 })),
  maxDepth: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 128 })),
  maxNodes: positive,
  maxInputBytes: positive,
  maxRepairs: positive,
});

const OnnxConfig = Schema.Struct({
  provider: Schema.Literal("onnx"),
  model: text,
  revision: text,
  dimensions: positive,
  dtype: Schema.Literals(["q8", "fp32", "fp16", "q4"]),
  // The execution provider selects the ONNX Runtime backend; the CPU backend is always available.
  device: Schema.Literals(["cpu", "cuda"]),
  cacheDir: text,
  localFilesOnly: Schema.Boolean,
  queryPrefix: Schema.String,
  documentPrefix: Schema.String,
  maxTokens: positive,
  batchSize: positive,
});
const OpenAIConfig = Schema.Struct({
  provider: Schema.Literal("openai"),
  model: text,
  dimensions: positive,
  baseUrl: text,
  // An empty name selects a keyless endpoint instead of an environment variable.
  apiKeyEnv: Schema.String,
  apiKey: Schema.optionalKey(Schema.String),
  batchSize: positive,
  timeoutMs: positive,
  retries: nonnegative,
  maxInputBytes: positive,
  queryPrefix: Schema.String,
  documentPrefix: Schema.String,
});
export const FrameworkConfigSchema = Schema.Struct({
  root: text,
  sqlite: Schema.Struct({
    path: text,
    driver: Schema.Literals(["better-sqlite3", "bun"]),
    busyTimeoutMs: nonnegative,
    extensionPath: Schema.optionalKey(text),
    customSQLite: Schema.optionalKey(text),
    lockPath: Schema.optionalKey(text),
  }),
  embeddings: Schema.Union([
    Schema.Struct({ provider: Schema.Literal("disabled") }),
    OnnxConfig,
    OpenAIConfig,
  ]),
  chunking: Schema.Struct({ size: positive, overlap: fraction }),
  sync: Schema.Struct({
    watch: Schema.Boolean,
    confinement: Schema.Literals(["auto", "descriptor", "portable"]),
    allowedSymlinkRoots: Schema.optionalKey(Schema.Array(text)),
    confineSourceDirectories: Schema.optionalKey(Schema.Boolean),
    debounceMs: nonnegative,
    rescanIntervalMs: nonnegative,
    maxFileBytes: positive,
    maxScanTotalCharacters: positive,
    concurrency: positive,
    maxEmbeddingDocumentsPerRefresh: Schema.optionalKey(positive),
    lockTimeoutMs: positive,
  }),
  search: Schema.Struct({
    defaultTopN: positive,
    maxTopN: positive,
    candidateMultiplier: positive,
    rrfK: positive,
    fulltextWeight: weight,
    semanticWeight: weight,
    maxMatchCharacters: positive,
  }),
  server: Schema.Struct({ name: text, version: text }),
  writes: Schema.Struct({ checksumGuard: Schema.Boolean }),
  journalRetention: Schema.Struct({
    enabled: Schema.Boolean,
    maxCount: positive,
    maxAgeDays: positive,
  }),
  mcp: Schema.Struct({ inputRepair: McpInputRepairConfigSchema }),
});

function defaultModelCacheDirectory(): string {
  const xdgCacheHome = process.env.XDG_CACHE_HOME;
  return path.join(
    xdgCacheHome && path.isAbsolute(xdgCacheHome) ? xdgCacheHome : path.join(homedir(), ".cache"),
    "onnx",
    "models",
  );
}

const onnxDefaults: Extract<EmbeddingConfig, { provider: "onnx" }> = {
  provider: "onnx",
  model: "Xenova/multilingual-e5-small",
  revision: "761b726dd34fb83930e26aab4e9ac3899aa1fa78",
  dimensions: 384,
  dtype: "q8",
  device: "cpu",
  get cacheDir() {
    return defaultModelCacheDirectory();
  },
  localFilesOnly: false,
  queryPrefix: "query: ",
  documentPrefix: "passage: ",
  maxTokens: 512,
  batchSize: 8,
};
const openaiDefaults: Extract<EmbeddingConfig, { provider: "openai" }> = {
  provider: "openai",
  model: "text-embedding-3-small",
  dimensions: 1536,
  baseUrl: "https://api.openai.com/v1",
  apiKeyEnv: "OPENAI_API_KEY",
  batchSize: 32,
  timeoutMs: 30_000,
  retries: 3,
  maxInputBytes: 8000,
  queryPrefix: "",
  documentPrefix: "",
};

export const defaultConfig: FrameworkConfig = {
  root: `${LOCAL_STATE_RELATIVE_DIRECTORY}/objects`,
  sqlite: {
    path: `${LOCAL_STATE_RELATIVE_DIRECTORY}/.cache/index.sqlite`,
    driver: "better-sqlite3",
    busyTimeoutMs: 5000,
    lockPath: LOCAL_LOCK_RELATIVE_PATH,
  },
  embeddings: onnxDefaults,
  chunking: { size: 1200, overlap: 0.1 },
  sync: {
    watch: true,
    confinement: "auto",
    debounceMs: 150,
    rescanIntervalMs: 60_000,
    maxFileBytes: 5_000_000,
    /** Total decoded characters (UTF-16 code units) a single walk may collect. Bounds walk()'s in-memory array. */
    maxScanTotalCharacters: 268_435_456,
    concurrency: 2,
    lockTimeoutMs: 10_000,
  },
  search: {
    defaultTopN: 10,
    maxTopN: 100,
    candidateMultiplier: 5,
    rrfK: 60,
    fulltextWeight: 1,
    semanticWeight: 1,
    maxMatchCharacters: 1200,
  },
  server: { name: "object-mcp", version: "0.1.0" },
  writes: { checksumGuard: false },
  journalRetention: { enabled: true, maxCount: 1000, maxAgeDays: 30 },
  mcp: {
    inputRepair: { ...DEFAULT_REPAIR_OPTIONS },
  },
};

const coordinatorProvenance = Symbol("sqlite.lockPath provenance");

interface CoordinatorProvenance {
  readonly evaluated: string | undefined;
  readonly authored: string | undefined;
}

type SqliteInput = Partial<FrameworkConfig["sqlite"]> & {
  readonly [coordinatorProvenance]?: CoordinatorProvenance;
};

function authoredLock(sqlite: SqliteInput | undefined): string | undefined {
  if (!sqlite || sqlite === defaultConfig.sqlite) return undefined;
  const carried = sqlite[coordinatorProvenance];
  if (carried && carried.evaluated === sqlite.lockPath) return carried.authored;
  return Object.hasOwn(sqlite, "lockPath") ? sqlite.lockPath : undefined;
}

/** The explicit writer assertion, never the legacy derived proposal. */
export function authoredCoordinatorPath(config: FrameworkConfig): string | undefined {
  return authoredLock(config.sqlite);
}

export type FrameworkConfigInput = {
  readonly root?: string;
  readonly sqlite?: Partial<FrameworkConfig["sqlite"]>;
  readonly embeddings?:
    | { readonly provider: "disabled" }
    | ({ readonly provider: "onnx" } & Partial<Extract<EmbeddingConfig, { provider: "onnx" }>>)
    | ({ readonly provider: "openai" } & Partial<Extract<EmbeddingConfig, { provider: "openai" }>>);
  readonly chunking?: Partial<FrameworkConfig["chunking"]>;
  readonly sync?: Partial<FrameworkConfig["sync"]>;
  readonly search?: Partial<FrameworkConfig["search"]>;
  readonly server?: Partial<FrameworkConfig["server"]>;
  readonly writes?: Partial<FrameworkConfig["writes"]>;
  readonly journalRetention?: Partial<NonNullable<FrameworkConfig["journalRetention"]>>;
  readonly mcp?: { readonly inputRepair?: Partial<FrameworkConfig["mcp"]["inputRepair"]> };
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export interface DefineConfigOptions {
  /**
   * Application-owned keys to carry through the strict application-agnostic
   * schema verbatim. The library performs no validation on these sections;
   * callers that pass them are responsible for interpreting the value.
   */
  readonly passthroughSections?: readonly string[];
}

export function defineConfig(
  input: FrameworkConfigInput = {},
  baseDirectory = process.cwd(),
  options?: DefineConfigOptions,
): FrameworkConfig {
  if (!isRecord(input)) throw new FrameworkError("CONFIG", "Configuration must be an object.");
  const raw = input as Record<string, unknown>;
  const passthrough = new Set(options?.passthroughSections ?? []);
  const knownKeys = new Set(Object.keys(defaultConfig));
  for (const key of Object.keys(raw))
    if (!knownKeys.has(key) && !passthrough.has(key))
      throw new FrameworkError("CONFIG", `Unknown configuration key: ${key}`);
  for (const key of [
    "sqlite",
    "embeddings",
    "chunking",
    "sync",
    "search",
    "server",
    "writes",
    "journalRetention",
    "mcp",
  ]) {
    if (Object.hasOwn(raw, key) && !isRecord(raw[key]))
      throw new FrameworkError("CONFIG", `${key} configuration must be an object.`);
  }
  if (input.mcp && Object.hasOwn(input.mcp, "inputRepair") && !isRecord(input.mcp.inputRepair)) {
    throw new FrameworkError("CONFIG", "mcp.inputRepair configuration must be an object.");
  }
  if (
    input.writes &&
    Object.hasOwn(input.writes, "checksumGuard") &&
    typeof input.writes.checksumGuard !== "boolean"
  ) {
    throw new FrameworkError("CONFIG", "writes.checksumGuard configuration must be a boolean.");
  }
  const embeddingInput = input.embeddings;
  const providerDefaults =
    embeddingInput?.provider === "openai"
      ? openaiDefaults
      : embeddingInput?.provider === "disabled"
        ? { provider: "disabled" as const }
        : onnxDefaults;
  const merged = {
    ...defaultConfig,
    ...input,
    sqlite: { ...defaultConfig.sqlite, ...input.sqlite },
    embeddings: { ...providerDefaults, ...embeddingInput },
    chunking: { ...defaultConfig.chunking, ...input.chunking },
    sync: { ...defaultConfig.sync, ...input.sync },
    search: { ...defaultConfig.search, ...input.search },
    server: { ...defaultConfig.server, ...input.server },
    writes: { ...defaultConfig.writes, ...input.writes },
    journalRetention: { ...defaultConfig.journalRetention, ...input.journalRetention },
    mcp: {
      ...defaultConfig.mcp,
      ...input.mcp,
      inputRepair: { ...defaultConfig.mcp.inputRepair, ...input.mcp?.inputRepair },
    },
  };
  // The flat default lock only survives when the vault layout itself is not
  // overridden; a custom root or cache keeps the historical in-vault fallback.
  // A lock path equal to the shipped default counts as not overridden.
  const inputLockPath = input.sqlite?.lockPath;
  const explicitLock = authoredLock(input.sqlite);
  // Compare resolved values, not mere presence: loadDefaultConfig passes the
  // full defaults through this function, and default-equal layouts must keep
  // the same flat lock as defineConfig({}) or two hosts for one vault would
  // coordinate through different lock files.
  const sameLayoutPath = (candidate: string, expected: string) =>
    path.resolve(baseDirectory, candidate) === path.resolve(baseDirectory, expected);
  const customLayout =
    (input.root !== undefined && !sameLayoutPath(input.root, defaultConfig.root)) ||
    (input.sqlite?.path !== undefined &&
      !sameLayoutPath(input.sqlite.path, defaultConfig.sqlite.path));
  if (customLayout && (inputLockPath === undefined || inputLockPath === LOCAL_LOCK_RELATIVE_PATH)) {
    const mergedSqlite = merged.sqlite as Record<string, unknown>;
    delete mergedSqlite.lockPath;
  }
  Reflect.deleteProperty(merged.sqlite, coordinatorProvenance);
  // Passthrough sections are application-owned: strip them before the
  // strict library decode (and reattach `preserved` below) so allowing a
  // custom section never relaxes validation of library-owned fields such
  // as writes.checksumGuard.
  const decodeInput: Record<string, unknown> = { ...merged };
  for (const key of passthrough) delete decodeInput[key];
  let config: FrameworkConfig;
  try {
    config = Schema.decodeUnknownSync(FrameworkConfigSchema, {
      onExcessProperty: "error",
    })(decodeInput);
  } catch (error) {
    throw new FrameworkError(
      "CONFIG",
      `Invalid configuration: ${String(error)}`,
      {},
      { cause: error },
    );
  }
  if (config.search.defaultTopN > config.search.maxTopN)
    throw new FrameworkError("CONFIG", "search.defaultTopN must not exceed search.maxTopN.");
  if (config.search.fulltextWeight + config.search.semanticWeight === 0)
    throw new FrameworkError("CONFIG", "At least one search weight must be positive.");
  if (config.chunking.size * (1 - config.chunking.overlap) < 1)
    throw new FrameworkError(
      "CONFIG",
      "Chunk overlap must leave at least one new codepoint per chunk.",
    );
  const resolvedRoot = path.resolve(baseDirectory, config.root);
  const resolvedDb =
    config.sqlite.path === ":memory:"
      ? ":memory:"
      : path.resolve(baseDirectory, config.sqlite.path);
  const isInside = (parent: string, child: string) =>
    child === parent || child.startsWith(parent + path.sep);
  for (const definition of [resolvedDb]) {
    if (isInside(resolvedRoot, definition))
      throw new FrameworkError(
        "CONFIG",
        "The SQLite cache must be outside the authoritative object directory.",
      );
  }
  let embeddings = config.embeddings;
  if (embeddings.provider === "onnx") {
    embeddings = {
      ...embeddings,
      cacheDir: path.resolve(baseDirectory, embeddings.cacheDir),
      model:
        embeddings.model.startsWith(".") || path.isAbsolute(embeddings.model)
          ? path.resolve(baseDirectory, embeddings.model)
          : embeddings.model,
    };
    if (isInside(resolvedRoot, embeddings.cacheDir))
      throw new FrameworkError("CONFIG", "The model cache must be outside the object directory.");
  }
  if (embeddings.provider === "openai") {
    const url = new URL(embeddings.baseUrl);
    if (
      !["http:", "https:"].includes(url.protocol) ||
      url.username ||
      url.password ||
      url.search ||
      url.hash
    ) {
      throw new FrameworkError(
        "CONFIG",
        "Embedding baseUrl must be an HTTP(S) URL without credentials, query, or fragment.",
      );
    }
  }
  const preserved: Record<string, unknown> = {};
  for (const key of passthrough) if (Object.hasOwn(raw, key)) preserved[key] = raw[key];
  const evaluated = {
    ...config,
    ...preserved,
    root: resolvedRoot,
    sync: {
      ...config.sync,
      ...(config.sync.allowedSymlinkRoots === undefined
        ? {}
        : {
            allowedSymlinkRoots: config.sync.allowedSymlinkRoots.map((root) =>
              path.resolve(baseDirectory, root),
            ),
          }),
    },
    sqlite: {
      ...config.sqlite,
      path: resolvedDb,
      ...(config.sqlite.extensionPath
        ? { extensionPath: path.resolve(baseDirectory, config.sqlite.extensionPath) }
        : {}),
      ...(config.sqlite.customSQLite
        ? { customSQLite: path.resolve(baseDirectory, config.sqlite.customSQLite) }
        : {}),
      ...(config.sqlite.lockPath
        ? { lockPath: path.resolve(baseDirectory, config.sqlite.lockPath) }
        : {}),
    },
    embeddings,
  };
  Object.defineProperty(evaluated.sqlite, coordinatorProvenance, {
    enumerable: true,
    value: Object.freeze({
      evaluated: evaluated.sqlite.lockPath,
      authored: explicitLock === undefined ? undefined : path.resolve(baseDirectory, explicitLock),
    } satisfies CoordinatorProvenance),
  });
  return evaluated;
}

export interface LoadConfigOptions {
  readonly projectRoot?: string;
  readonly localConfigFile?: string | null;
  /** Application-owned keys of the same kind as DefineConfigOptions; carried through verbatim. */
  readonly passthroughSections?: readonly string[];
}

const MERGEABLE_SECTIONS = [
  "sqlite",
  "chunking",
  "sync",
  "search",
  "server",
  "writes",
  "journalRetention",
] as const;

function providerDefaultsFor(provider: unknown): Record<string, unknown> {
  if (provider === "openai") return { ...openaiDefaults };
  if (provider === "disabled") return { provider: "disabled" };
  return { ...onnxDefaults };
}

function resolveLayerPaths(layer: Record<string, unknown>, base: string): Record<string, unknown> {
  const resolved: Record<string, unknown> = { ...layer };
  if (typeof resolved.root === "string") resolved.root = path.resolve(base, resolved.root);
  const sqlite = resolved.sqlite;
  if (isRecord(sqlite)) {
    const next: Record<string, unknown> = { ...sqlite };
    if (typeof next.path === "string" && next.path !== ":memory:")
      next.path = path.resolve(base, next.path);
    if (typeof next.extensionPath === "string")
      next.extensionPath = path.resolve(base, next.extensionPath);
    if (typeof next.customSQLite === "string")
      next.customSQLite = path.resolve(base, next.customSQLite);
    resolved.sqlite = next;
  }
  const embeddings = resolved.embeddings;
  if (isRecord(embeddings)) {
    const next: Record<string, unknown> = { ...embeddings };
    if (typeof next.cacheDir === "string") next.cacheDir = path.resolve(base, next.cacheDir);
    if (
      typeof next.model === "string" &&
      (next.model.startsWith(".") || path.isAbsolute(next.model))
    )
      next.model = path.resolve(base, next.model);
    resolved.embeddings = next;
  }
  return resolved;
}

function mergeSection(jsonValue: unknown, yamlValue: unknown): unknown {
  if (yamlValue === undefined) return jsonValue;
  if (!isRecord(yamlValue)) return yamlValue;
  if (jsonValue === undefined) return yamlValue;
  if (!isRecord(jsonValue)) return jsonValue;
  return { ...jsonValue, ...yamlValue };
}

function mergeMcpSection(jsonValue: unknown, yamlValue: unknown): unknown {
  const section = mergeSection(jsonValue, yamlValue);
  if (!isRecord(section)) return section;
  const jsonRepair = isRecord(jsonValue) ? jsonValue.inputRepair : undefined;
  const yamlRepair = isRecord(yamlValue) ? yamlValue.inputRepair : undefined;
  const repair = mergeSection(jsonRepair, yamlRepair);
  if (repair === undefined) {
    const rest = { ...section };
    delete rest.inputRepair;
    return rest;
  }
  return { ...section, inputRepair: repair };
}

function mergeEmbeddings(
  jsonLayer: Record<string, unknown>,
  yamlLayer: Record<string, unknown>,
): unknown {
  const jsonEmbeddings = jsonLayer.embeddings;
  const yamlEmbeddings = yamlLayer.embeddings;
  if (yamlEmbeddings !== undefined && !isRecord(yamlEmbeddings)) return yamlEmbeddings;
  if (jsonEmbeddings !== undefined && !isRecord(jsonEmbeddings)) return jsonEmbeddings;
  const jsonProvider = isRecord(jsonEmbeddings) ? jsonEmbeddings.provider : undefined;
  const yamlProvider = isRecord(yamlEmbeddings) ? yamlEmbeddings.provider : undefined;
  let merged: Record<string, unknown>;
  if (yamlProvider !== undefined) {
    merged = { ...providerDefaultsFor(yamlProvider), ...yamlEmbeddings };
  } else if (jsonProvider !== undefined) {
    merged = { ...providerDefaultsFor(jsonProvider), ...jsonEmbeddings, ...yamlEmbeddings };
  } else {
    merged = { ...onnxDefaults, ...jsonEmbeddings, ...yamlEmbeddings };
  }
  // A disabled provider owns no provider specific fields, so the other layer cannot leak them in.
  if (merged.provider === "disabled") return { provider: "disabled" };
  return merged;
}

function mergeLayers(
  jsonLayer: Record<string, unknown>,
  yamlLayer: Record<string, unknown>,
): Record<string, unknown> {
  const merged: Record<string, unknown> = { ...jsonLayer };
  for (const [key, value] of Object.entries(yamlLayer)) {
    if (key === "mcp") {
      merged.mcp = mergeMcpSection(jsonLayer.mcp, value);
      continue;
    }
    if ((MERGEABLE_SECTIONS as readonly string[]).includes(key)) {
      merged[key] = mergeSection(jsonLayer[key], value);
      continue;
    }
    merged[key] = value;
  }
  merged.embeddings = mergeEmbeddings(jsonLayer, yamlLayer);
  return merged;
}

function isMissingFileError(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const code = (error as { code?: unknown }).code;
  return code === "ENOENT" || code === "ENOTDIR";
}

async function readLocalLayer(
  file: string,
  base: string,
): Promise<Record<string, unknown> | undefined> {
  const absolute = path.resolve(file);
  let content: string;
  try {
    content = await readFile(absolute, "utf8");
  } catch (error) {
    if (isMissingFileError(error)) return undefined;
    throw new FrameworkError(
      "CONFIG",
      `Cannot read YAML configuration ${absolute}: ${String(error)}`,
      {},
      { cause: error },
    );
  }
  let parsed: unknown;
  {
    // Controlled diagnostics only (LIB-06): parser messages can quote the
    // offending source line, which may contain a literal API key, so the
    // error reaching stderr/logs carries code + line/column and never
    // source text or the original parser error as cause.
    const lineCounter = new LineCounter();
    const document = parseDocument(content, {
      prettyErrors: false,
      logLevel: "silent",
      lineCounter,
    });
    const firstError = document.errors[0];
    if (firstError) {
      const { line, col } = lineCounter.linePos(Math.max(0, firstError.pos[0]));
      const reason = `YAML ${firstError.code} at line ${line}, column ${col}.`;
      throw new FrameworkError(
        "CONFIG",
        `Cannot load YAML configuration ${absolute}: ${reason}`,
        { line, column: col },
        { cause: new Error(reason) },
      );
    }
    parsed = document.toJS() as unknown;
  }
  if (parsed === null || parsed === undefined) return {};
  if (!isRecord(parsed)) throw new FrameworkError("CONFIG", "Configuration must be an object.");
  return resolveLayerPaths(parsed, base);
}

function resolveLocalConfigFile(
  projectRoot: string,
  options?: LoadConfigOptions,
): string | undefined {
  if (options?.localConfigFile === null) return undefined;
  return options?.localConfigFile ?? path.resolve(projectRoot, LOCAL_CONFIG_RELATIVE_PATH);
}

export async function loadConfig(
  filename: string,
  options?: LoadConfigOptions,
): Promise<FrameworkConfig> {
  const projectRoot = options?.projectRoot ?? process.cwd();
  const absolute = path.resolve(filename);
  let input: unknown;
  try {
    input = JSON.parse(await readFile(absolute, "utf8"));
  } catch (error) {
    throw new FrameworkError(
      "CONFIG",
      `Cannot load JSON configuration ${absolute}: ${String(error)}`,
      {},
      { cause: error },
    );
  }
  if (input === null || input === undefined || !isRecord(input))
    throw new FrameworkError("CONFIG", "Configuration must be an object.");
  const jsonLayer = resolveLayerPaths(input, path.dirname(absolute));
  const localConfigFile = resolveLocalConfigFile(projectRoot, options);
  const yamlLayer =
    localConfigFile === undefined ? undefined : await readLocalLayer(localConfigFile, projectRoot);
  const merged = yamlLayer === undefined ? jsonLayer : mergeLayers(jsonLayer, yamlLayer);
  return defineConfig(merged as FrameworkConfigInput, projectRoot, {
    ...(options?.passthroughSections ? { passthroughSections: options.passthroughSections } : {}),
  });
}

/**
 * Loads the built-in defaults with the optional local override layer applied.
 * The CLI uses it when no `--config` file is given, so a project needs no
 * configuration file to run the server.
 */
export async function loadDefaultConfig(options?: LoadConfigOptions): Promise<FrameworkConfig> {
  const projectRoot = options?.projectRoot ?? process.cwd();
  const localConfigFile = resolveLocalConfigFile(projectRoot, options);
  const yamlLayer =
    localConfigFile === undefined ? undefined : await readLocalLayer(localConfigFile, projectRoot);
  const { sqlite: _defaults, ...base } = defaultConfig;
  const baseLayer: Record<string, unknown> = { ...base, embeddings: { ...onnxDefaults } };
  const merged = yamlLayer === undefined ? baseLayer : mergeLayers(baseLayer, yamlLayer);
  return defineConfig(merged as FrameworkConfigInput, projectRoot, {
    ...(options?.passthroughSections ? { passthroughSections: options.passthroughSections } : {}),
  });
}
