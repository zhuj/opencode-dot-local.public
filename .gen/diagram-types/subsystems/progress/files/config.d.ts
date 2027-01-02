import type { VaultAdmissionOptions } from "../../../lib/vault/owner-admission.ts";
export declare const DEFAULT_PROGRESS_FILES_ROOT = ".local/.progress";
export declare const DEFAULT_PROGRESS_FILES_CACHE = ".local/.cache/progress-files.sqlite";
export declare const DEFAULT_PROGRESS_FILES_CACHE_LOCK = ".local/.cache/progress-files-lock.sqlite";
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
/**
 * Parses and resolves the application-owned `progressFiles` section. The
 * section is preserved verbatim by the library via DefineConfigOptions
 * passthrough; the library never interprets these fields.
 */
export declare function parseProgressFilesConfig(raw: unknown, projectRoot: string): ProgressFilesConfig;
/** Reads the preserved passthrough key from a runtime facade object, tolerating narrow hosts. */
export declare function readProgressFilesConfig(facadeConfig: unknown, projectRoot: string): ProgressFilesConfig;
