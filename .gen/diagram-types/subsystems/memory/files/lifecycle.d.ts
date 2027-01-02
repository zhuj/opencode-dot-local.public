import { type StorageMutationGuard, writeStorageFileAtomic } from "../../file-storage.ts";
import type { MemoryFilesConfig } from "./config.ts";
import { type ScanIssue, scanMemorySource } from "./records.ts";
export declare const INDEX_RELATIVE_PATH = "index.md";
export declare const MEMORY_CATEGORIES: readonly ["lessons", "approaches", "rules", "architecture", "decisions", "interfaces", "domain", "environment", "operations", "testing", "security", "investigations"];
export interface MemoryLock {
    readonly path: string;
    readonly projectRoot: string;
    readonly token: string;
    readonly verify: StorageMutationGuard;
    /** Directory identity captured at acquire; gates removal when owner.json is missing (SUB-03). */
    readonly dev?: bigint;
    readonly ino?: bigint;
    readonly btime?: bigint;
}
export declare const timestampMinute: (now: Date) => string;
export declare const isMissing: (error: unknown) => boolean;
export declare function acquireMutationLock(root: string, signal?: AbortSignal, projectRoot?: string, selection?: MemoryFilesConfig["vaultAdmission"]): Promise<MemoryLock>;
export declare function releaseMutationLock(lock: MemoryLock, primaryError?: unknown, saved?: Readonly<Record<string, unknown>>): Promise<void>;
export declare const writeFileAtomic: typeof writeStorageFileAtomic;
export declare function readMemoryFile(root: string, relative: string, projectRoot?: string, maxFileBytes?: number): Promise<string>;
export declare const isKnownCategory: (value: string) => value is (typeof MEMORY_CATEGORIES)[number];
export declare function memoryStart(config: MemoryFilesConfig): Promise<{
    readonly created: boolean;
    readonly root: string;
    readonly indexCreated: boolean;
}>;
export interface MemoryCreateRequest {
    readonly path: string;
    readonly title: string;
    readonly summary: string;
    readonly category?: string;
    readonly status?: "draft" | "active" | "superseded" | "obsolete";
    readonly scope?: readonly string[];
    readonly tags?: readonly string[];
    readonly confidence?: "low" | "medium" | "high" | "verified";
    readonly reviewAfter?: string;
    readonly relations?: Readonly<Record<string, readonly string[]>>;
}
export declare function memoryCreate(config: MemoryFilesConfig, request: MemoryCreateRequest): Promise<{
    readonly id: string;
    readonly path: string;
    readonly routing: MemoryIndexRefreshReceipt;
}>;
export type MemoryStatus = "draft" | "active" | "superseded" | "obsolete";
export declare function memoryTransition(config: MemoryFilesConfig, request: {
    readonly id: string;
    readonly to: MemoryStatus;
    readonly expectedChecksum: string;
    readonly note?: string;
    readonly now?: Date;
}): Promise<{
    readonly state: "transitioned";
    readonly id: string;
    readonly updated: string;
    readonly routing: MemoryIndexRefreshReceipt;
}>;
export interface RefreshReport {
    readonly refreshed: readonly string[];
    readonly issues: readonly {
        readonly path: string;
        readonly message: string;
    }[];
}
export declare const renderRecentEntries: (documents: readonly {
    readonly relativePath: string;
    readonly title: string | null;
    readonly summary: string | null;
    readonly category: string | null;
    readonly status: string | null;
    readonly valid: boolean;
    readonly updated: string | null;
    readonly tags: readonly string[];
}[]) => string;
export declare const renderFolderEntries: (documents: readonly {
    readonly relativePath: string;
    readonly title: string | null;
    readonly summary: string | null;
    readonly category: string | null;
    readonly status: string | null;
    readonly scope: readonly string[];
    readonly tags: readonly string[];
    readonly updated: string | null;
    readonly valid: boolean;
}[], dirOfIndex: string) => string;
export declare const replaceMarkedBlock: (content: string, marker: string, replacement: string) => string;
export interface MemoryIndexRefreshReceipt {
    /** True only when acquisition was complete and every expected route was reconciled. */
    readonly complete: boolean;
    readonly scanComplete: boolean;
    /** Expected routes in the observed inventory; a lower bound on partial scans. */
    readonly expectedIndexes: number;
    /** Includes successfully verified routes already up to date. */
    readonly refreshedIndexes: number;
    readonly writtenIndexes: number;
    readonly issues: readonly ScanIssue[];
    /** Set when routing succeeded but releasing the mutation lock failed (SUB-04). */
    lockReleaseError?: string;
}
export declare function assertMemoryRoutingEffects(config: MemoryFilesConfig, observed?: Awaited<ReturnType<typeof scanMemorySource>>): Promise<void>;
export declare function refreshIndex(config: MemoryFilesConfig, _projectRoot: string, _directory: string, _now?: Date, guard?: StorageMutationGuard): Promise<MemoryIndexRefreshReceipt>;
export interface DoctorReport {
    readonly schema: "memory-files-doctor/v1";
    readonly policy: "strict" | "advisory";
    readonly complete: boolean;
    readonly scanComplete: boolean;
    readonly projects: number;
    readonly diagnostics: readonly {
        code: string;
        path: string;
        message: string;
        severity: "error" | "warning";
    }[];
    readonly records: number;
    readonly queue: number;
    /** Regular routing index files observed during acquisition, a lower bound on partial scans. */
    readonly indexes: number;
    /** Canonical routes expected from the observed directory inventory. */
    readonly expectedIndexes: number;
    /** Exact on a complete scan; null when the inventory cannot establish absence. */
    readonly missingIndexCount: number | null;
    /** Up to 50 canonical missing routes; empty when inventory is partial. */
    readonly missingIndexPaths: readonly string[];
}
export declare function memoryDoctor(config: MemoryFilesConfig, request?: {
    readonly policy?: "strict" | "advisory";
}): Promise<DoctorReport>;
