import path from "node:path";
import { FrameworkError } from "../../../lib/errors.ts";
import type { VaultAdmissionOptions } from "../../../lib/vault/owner-admission.ts";

export const DEFAULT_MEMORY_FILES_ROOT = ".local/.memory";
export const DEFAULT_MEMORY_FILES_CACHE = ".local/.cache/memory-files.sqlite";
export const DEFAULT_MEMORY_FILES_CACHE_LOCK = ".local/.cache/memory-files-lock.sqlite";

/**
 * The twelve durable categories the memory skill documents, plus `queue`, an
 * unvalidated namespace for work-in-progress notes (surfaced for search, never
 * as guidance). Ordered as documented in the skill.
 */
export const MEMORY_FILE_CATEGORIES = [
  "lessons",
  "approaches",
  "rules",
  "architecture",
  "decisions",
  "interfaces",
  "domain",
  "environment",
  "operations",
  "testing",
  "security",
  "investigations",
  "queue",
] as const;

export type MemoryFileCategory = (typeof MEMORY_FILE_CATEGORIES)[number];

/** Statuses the slim helper authored. `draft` is non-guidance. */
export const MEMORY_FILE_STATUSES = ["draft", "active", "superseded", "obsolete"] as const;
export type MemoryFileStatus = (typeof MEMORY_FILE_STATUSES)[number];

export interface MemoryFilesConfig {
  readonly enabled: boolean;
  /** Internal: the trusted host selected this native vault, independently of file storage. */
  readonly vaultAdmission?: VaultAdmissionOptions;
  /** Logical project boundary; storage links may resolve within the project or home. */
  readonly projectRoot: string;
  /** Logical source path, kept project-relative even when its bytes live elsewhere. */
  readonly root: string;
  readonly cachePath: string;
  readonly cacheLockPath: string;
  readonly embeddings: boolean;
  /** Optional memory-store override for sync.maxEmbeddingDocumentsPerRefresh. */
  readonly maxEmbeddingDocumentsPerRefresh?: number;
  readonly maxFileBytes: number;
  readonly maxScanFiles: number;
  readonly maxScanDepth: number;
  readonly maxScanBytes: number;
  readonly maxQueryCharacters: number;
}

const integerLimit = (name: string, value: unknown, maximum: number): number => {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 1 || value > maximum)
    throw new FrameworkError(
      "CONFIG",
      `memoryFiles.${name} must be a safe integer from 1 to ${maximum}.`,
    );
  return value;
};

const byteLimit = (name: string, value: unknown, fallback: number, maximum: number): number =>
  value === undefined ? fallback : integerLimit(name, value, maximum);

const booleanValue = (name: string, value: unknown, fallback: boolean): boolean => {
  if (value === undefined) return fallback;
  if (typeof value !== "boolean")
    throw new FrameworkError("CONFIG", `memoryFiles.${name} must be a boolean.`);
  return value;
};

const confinedAbsolute = (
  name: string,
  value: unknown,
  fallback: string,
  projectRoot: string,
): string => {
  if (value === undefined) value = fallback;
  if (typeof value !== "string" || value.length === 0)
    throw new FrameworkError("CONFIG", `memoryFiles.${name} must be a non-empty string.`);
  if (value.includes("\0"))
    throw new FrameworkError("CONFIG", `memoryFiles.${name} must not contain a NUL byte.`);
  const resolved = path.resolve(projectRoot, value);
  const root = path.resolve(projectRoot);
  if (resolved !== root && !resolved.startsWith(root + path.sep))
    throw new FrameworkError(
      "CONFIG",
      `memoryFiles.${name} must stay inside the application project root (${root}).`,
    );
  return resolved;
};

export function parseMemoryFilesConfig(raw: unknown, projectRoot: string): MemoryFilesConfig {
  if (raw === undefined) {
    return {
      enabled: false,
      projectRoot: path.resolve(projectRoot),
      root: path.resolve(projectRoot, DEFAULT_MEMORY_FILES_ROOT),
      cachePath: path.resolve(projectRoot, DEFAULT_MEMORY_FILES_CACHE),
      cacheLockPath: path.resolve(projectRoot, DEFAULT_MEMORY_FILES_CACHE_LOCK),
      embeddings: true,
      maxFileBytes: 5_000_000,
      maxScanFiles: 10_000,
      maxScanDepth: 16,
      maxScanBytes: 32_000_000,
      maxQueryCharacters: 4000,
    };
  }
  if (typeof raw !== "object" || raw === null || Array.isArray(raw))
    throw new FrameworkError("CONFIG", "memoryFiles configuration must be an object.");
  const input = raw as Record<string, unknown>;
  for (const key of Object.keys(input))
    if (
      ![
        "enabled",
        "root",
        "cachePath",
        "cacheLockPath",
        "embeddings",
        "maxEmbeddingDocumentsPerRefresh",
        "maxFileBytes",
        "maxScanFiles",
        "maxScanDepth",
        "maxScanBytes",
        "maxQueryCharacters",
      ].includes(key)
    )
      throw new FrameworkError("CONFIG", `Unknown memoryFiles key: ${key}`);
  const enabled = booleanValue("enabled", input.enabled, true);
  const embeddingBudget = input.maxEmbeddingDocumentsPerRefresh;
  return {
    enabled,
    projectRoot: path.resolve(projectRoot),
    root: confinedAbsolute("root", input.root, DEFAULT_MEMORY_FILES_ROOT, projectRoot),
    cachePath: confinedAbsolute(
      "cachePath",
      input.cachePath,
      DEFAULT_MEMORY_FILES_CACHE,
      projectRoot,
    ),
    cacheLockPath: confinedAbsolute(
      "cacheLockPath",
      input.cacheLockPath,
      DEFAULT_MEMORY_FILES_CACHE_LOCK,
      projectRoot,
    ),
    embeddings: booleanValue("embeddings", input.embeddings, true),
    ...(embeddingBudget === undefined
      ? {}
      : {
          maxEmbeddingDocumentsPerRefresh: integerLimit(
            "maxEmbeddingDocumentsPerRefresh",
            embeddingBudget,
            Number.MAX_SAFE_INTEGER,
          ),
        }),
    maxFileBytes: byteLimit("maxFileBytes", input.maxFileBytes, 5_000_000, 64_000_000),
    maxScanFiles: byteLimit("maxScanFiles", input.maxScanFiles, 10_000, 1_000_000),
    maxScanDepth: byteLimit("maxScanDepth", input.maxScanDepth, 16, 64),
    maxScanBytes: byteLimit("maxScanBytes", input.maxScanBytes, 32_000_000, 512_000_000),
    maxQueryCharacters: byteLimit("maxQueryCharacters", input.maxQueryCharacters, 4000, 64_000),
  };
}

/** Reads the preserved passthrough key from a runtime facade object, tolerating narrow hosts. */
export function readMemoryFilesConfig(
  facadeConfig: unknown,
  projectRoot: string,
): MemoryFilesConfig {
  const raw =
    typeof facadeConfig === "object" && facadeConfig !== null
      ? (facadeConfig as Record<string, unknown>).memoryFiles
      : undefined;
  return parseMemoryFilesConfig(raw, projectRoot);
}
