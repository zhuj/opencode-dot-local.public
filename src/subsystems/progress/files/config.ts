import path from "node:path";
import { FrameworkError } from "../../../lib/errors.ts";
import type { VaultAdmissionOptions } from "../../../lib/vault/owner-admission.ts";

export const DEFAULT_PROGRESS_FILES_ROOT = ".local/.progress";
export const DEFAULT_PROGRESS_FILES_CACHE = ".local/.cache/progress-files.sqlite";
export const DEFAULT_PROGRESS_FILES_CACHE_LOCK = ".local/.cache/progress-files-lock.sqlite";

export interface ProgressFilesConfig {
  /** False when the section is absent; present with explicit `enabled: false` also disables. */
  readonly enabled: boolean;
  /** Internal: the trusted host selected this native vault, independently of file storage. */
  readonly vaultAdmission?: VaultAdmissionOptions;
  /** Absolute logical project root; allowed storage links may resolve within the project or home. */
  readonly projectRoot: string;
  /** Absolute logical source path inside the project, including supported storage links. */
  readonly root: string;
  /** Absolute derived cache database path, outside the source tree. */
  readonly cachePath: string;
  /** Absolute SQLite lock path for cache writers. */
  readonly cacheLockPath: string;
  /** When true, semantic indexing uses the globally configured embeddings provider. */
  readonly embeddings: boolean;
  readonly maxFileBytes: number;
  readonly maxScanFiles: number;
  readonly maxScanDepth: number;
  readonly maxScanBytes: number;
  readonly maxQueryCharacters: number;
}

const byteLimit = (name: string, value: unknown, fallback: number, maximum: number): number => {
  if (value === undefined) return fallback;
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 1 || value > maximum)
    throw new FrameworkError(
      "CONFIG",
      `progressFiles.${name} must be a safe integer from 1 to ${maximum}.`,
    );
  return value;
};

const booleanValue = (name: string, value: unknown, fallback: boolean): boolean => {
  if (value === undefined) return fallback;
  if (typeof value !== "boolean")
    throw new FrameworkError("CONFIG", `progressFiles.${name} must be a boolean.`);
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
    throw new FrameworkError("CONFIG", `progressFiles.${name} must be a non-empty string.`);
  if (value.includes("\0"))
    throw new FrameworkError("CONFIG", `progressFiles.${name} must not contain a NUL byte.`);
  const resolved = path.resolve(projectRoot, value);
  const root = path.resolve(projectRoot);
  if (resolved !== root && !resolved.startsWith(root + path.sep)) {
    throw new FrameworkError(
      "CONFIG",
      `progressFiles.${name} must stay inside the application project root (${root}).`,
    );
  }
  return resolved;
};

/**
 * Parses and resolves the application-owned `progressFiles` section. The
 * section is preserved verbatim by the library via DefineConfigOptions
 * passthrough; the library never interprets these fields.
 */
export function parseProgressFilesConfig(raw: unknown, projectRoot: string): ProgressFilesConfig {
  if (raw === undefined) {
    return {
      enabled: false,
      projectRoot: path.resolve(projectRoot),
      root: path.resolve(projectRoot, DEFAULT_PROGRESS_FILES_ROOT),
      cachePath: path.resolve(projectRoot, DEFAULT_PROGRESS_FILES_CACHE),
      cacheLockPath: path.resolve(projectRoot, DEFAULT_PROGRESS_FILES_CACHE_LOCK),
      embeddings: true,
      maxFileBytes: 5_000_000,
      maxScanFiles: 10_000,
      maxScanDepth: 16,
      maxScanBytes: 32_000_000,
      maxQueryCharacters: 4000,
    };
  }
  if (typeof raw !== "object" || raw === null || Array.isArray(raw))
    throw new FrameworkError("CONFIG", "progressFiles configuration must be an object.");
  const input = raw as Record<string, unknown>;
  for (const key of Object.keys(input))
    if (
      ![
        "enabled",
        "root",
        "cachePath",
        "cacheLockPath",
        "embeddings",
        "maxFileBytes",
        "maxScanFiles",
        "maxScanDepth",
        "maxScanBytes",
        "maxQueryCharacters",
      ].includes(key)
    )
      throw new FrameworkError("CONFIG", `Unknown progressFiles key: ${key}`);
  const enabled = booleanValue("enabled", input.enabled, true);
  return {
    enabled,
    projectRoot: path.resolve(projectRoot),
    root: confinedAbsolute("root", input.root, DEFAULT_PROGRESS_FILES_ROOT, projectRoot),
    cachePath: confinedAbsolute(
      "cachePath",
      input.cachePath,
      DEFAULT_PROGRESS_FILES_CACHE,
      projectRoot,
    ),
    cacheLockPath: confinedAbsolute(
      "cacheLockPath",
      input.cacheLockPath,
      DEFAULT_PROGRESS_FILES_CACHE_LOCK,
      projectRoot,
    ),
    embeddings: booleanValue("embeddings", input.embeddings, true),
    maxFileBytes: byteLimit("maxFileBytes", input.maxFileBytes, 5_000_000, 64_000_000),
    maxScanFiles: byteLimit("maxScanFiles", input.maxScanFiles, 10_000, 1_000_000),
    maxScanDepth: byteLimit("maxScanDepth", input.maxScanDepth, 16, 64),
    maxScanBytes: byteLimit("maxScanBytes", input.maxScanBytes, 32_000_000, 512_000_000),
    maxQueryCharacters: byteLimit("maxQueryCharacters", input.maxQueryCharacters, 4000, 64_000),
  };
}

/** Reads the preserved passthrough key from a runtime facade object, tolerating narrow hosts. */
export function readProgressFilesConfig(
  facadeConfig: unknown,
  projectRoot: string,
): ProgressFilesConfig {
  const raw =
    typeof facadeConfig === "object" && facadeConfig !== null
      ? (facadeConfig as Record<string, unknown>).progressFiles
      : undefined;
  return parseProgressFilesConfig(raw, projectRoot);
}
