import type { VaultAdmissionOptions } from "../../../lib/vault/owner-admission.ts";
export declare const DEFAULT_MEMORY_FILES_ROOT = ".local/.memory";
export declare const DEFAULT_MEMORY_FILES_CACHE = ".local/.cache/memory-files.sqlite";
export declare const DEFAULT_MEMORY_FILES_CACHE_LOCK = ".local/.cache/memory-files-lock.sqlite";
/**
 * The twelve durable categories the memory skill documents, plus `queue`, an
 * unvalidated namespace for work-in-progress notes (surfaced for search, never
 * as guidance). Ordered as documented in the skill.
 */
export declare const MEMORY_FILE_CATEGORIES: readonly ["lessons", "approaches", "rules", "architecture", "decisions", "interfaces", "domain", "environment", "operations", "testing", "security", "investigations", "queue"];
export type MemoryFileCategory = (typeof MEMORY_FILE_CATEGORIES)[number];
/** Statuses the slim helper authored. `draft` is non-guidance. */
export declare const MEMORY_FILE_STATUSES: readonly ["draft", "active", "superseded", "obsolete"];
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
export declare function parseMemoryFilesConfig(raw: unknown, projectRoot: string): MemoryFilesConfig;
/** Reads the preserved passthrough key from a runtime facade object, tolerating narrow hosts. */
export declare function readMemoryFilesConfig(facadeConfig: unknown, projectRoot: string): MemoryFilesConfig;
