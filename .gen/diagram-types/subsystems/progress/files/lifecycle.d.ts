import { type StorageMutationGuard, writeStorageFileAtomic } from "../../file-storage.ts";
import type { ProgressFilesConfig } from "./config.ts";
export declare const INDEX_RELATIVE_PATH = "index.md";
export declare const INDEX_TEMPLATE = "# Progress Index\n\n> **Purpose:** Entry point for every work session. Read this first, then open\n> the relevant progress files for detail. Keep this file current \u2014 it is the\n> source of truth for what's in flight.\n\n_Last updated: {YYYY-MM-DD-HHmm}_\n\n---\n\n## \uD83D\uDFE2 Active\n\n| File                                | Title | Created  | Priority | Phase   | Status Note                 |\n|-------------------------------------|-------|----------|----------|---------|-----------------------------|\n\n---\n\n## \uD83D\uDFE1 Blocked\n\n| File                                | Title | Blocked Since | Blocker Summary |\n|-------------------------------------|-------|---------------|-----------------|\n\n---\n\n## \u2705 Recently Completed\n\n<!--\nKeep last 10. Older entries can be dropped from the index\n(the progress files themselves remain on disk).\n-->\n\n| File                                | Title | Completed | One-line Summary  |\n|-------------------------------------|-------|-----------|-------------------|\n\n---\n\n## \uD83D\uDDC3 Archive\n\n<!--\nStubs of older completed or abandoned work.\nProgress files are on disk; this section is optional shorthand.\n-->\n\n| File                                | Title | Closed   | Disposition           |\n|-------------------------------------|-------|----------|-----------------------|\n\n---\n\n## \uD83D\uDCCB Index Maintenance Rules\n\n1. **On session start** \u2014 read this file, then open Active progress files\n2. **On file creation** \u2014 add a row to Active immediately\n3. **On status change** \u2014 move the row (Active \u2192 Blocked \u2192 Completed)\n4. **On completion** \u2014 update Completed summary; prune to 10 rows max\n5. **Status Note column** \u2014 update whenever something meaningful happens\n6. **Never delete** progress `.md` files; only remove index rows when archiving\n\n---\n\n## \uD83D\uDD16 Context Hint for Agent\n\nWhen resuming work:\n\n1. Identify all Active rows\n2. Read each linked progress file\n3. Find the last Progress Log entry in each file\n4. Check the \"Next:\" field \u2014 that is where to resume\n5. Write a new Progress Log entry: `### {timestamp} \u2014 Session resumed`\n";
export declare const MUTATION_LOCK_DIRECTORY = ".locks";
export declare const MUTATION_LOCK_NAME = "mutation.lock";
export declare const timestampMinute: (now: Date) => string;
export declare const timestampIsoMinute: (now: Date) => string;
export declare const normalizeTimestampMinute: (value: string) => string;
export interface ProgressLock {
    readonly path: string;
    readonly projectRoot: string;
    readonly token: string;
    readonly verify: StorageMutationGuard;
    /** Directory identity captured at acquire; gates removal when owner.json is missing (SUB-03). */
    readonly dev?: bigint;
    readonly ino?: bigint;
    readonly btime?: bigint;
}
/** Owner-checked exclusive directory lock; compatible with the progress-tracking helper protocol. */
export declare function acquireMutationLock(root: string, signal?: AbortSignal, projectRoot?: string, selection?: ProgressFilesConfig["vaultAdmission"]): Promise<ProgressLock>;
export declare function releaseMutationLock(lock: ProgressLock, primaryError?: unknown, saved?: Readonly<Record<string, unknown>>): Promise<void>;
/** Atomic same-directory write with fsync before rename. */
export declare const writeFileAtomic: typeof writeStorageFileAtomic;
export declare function readProgressFile(root: string, relative: string, projectRoot?: string, maxFileBytes?: number): Promise<string>;
export interface IndexSections {
    readonly activeHeading: number;
    readonly blockedHeading: number;
    readonly completedHeading: number;
    readonly archiveHeading: number | undefined;
}
export declare function requireIndexShape(content: string): void;
/** Splits content into lines preserving newline style per line is unnecessary: indexes are LF-normalized. */
export declare const linesOf: (content: string) => string[];
export interface ProgressFrontmatter {
    readonly boundary: string;
    readonly body: string;
    readonly status: string;
    readonly updated: string;
}
export declare function readFrontmatterBoundary(content: string): ProgressFrontmatter;
export declare function transitionRecordContent(content: string, change: {
    readonly to: string;
    readonly note: string;
    readonly timestamp: string;
}): string;
export interface OwningRow {
    readonly link: string;
    readonly lineIndex: number;
    readonly cells: readonly string[];
    readonly phase: string | undefined;
    readonly section: string;
}
export declare function findOwningRow(content: string, basename: string): OwningRow;
export declare function transitionIndexContent(content: string, change: {
    readonly basename: string;
    readonly title: string;
    readonly to: string;
    readonly created: string | null;
    readonly priority: string | null;
    readonly note: string;
    readonly timestamp: string;
}): string;
export declare function progressStart(config: ProgressFilesConfig): Promise<{
    readonly created: boolean;
    readonly root: string;
    readonly indexCreated: boolean;
}>;
export interface ProgressCreateRequest {
    /** Optional topic-relative path, e.g. `backend/gateway/checkout` or `backend/gateway/checkout.md`. */
    readonly path?: string;
    /** Stub slug; used when `path` is absent. */
    readonly stub?: string;
    readonly title: string;
    readonly priority?: "high" | "medium" | "low";
    readonly phase?: string;
    readonly statusNote?: string;
    readonly routing?: "index" | "source";
    readonly tags?: readonly string[];
}
export declare function progressCreate(config: ProgressFilesConfig, request: ProgressCreateRequest): Promise<{
    readonly id: string;
    readonly path: string;
    readonly created: boolean;
}>;
export type TransitionTo = "active" | "blocked" | "completed" | "abandoned";
export type TransitionFrom = "active" | "blocked" | "completed" | "abandoned" | "finished" | "discarded";
export declare function progressTransition(config: ProgressFilesConfig, request: {
    readonly id: string;
    readonly from: TransitionFrom;
    readonly to: TransitionTo;
    readonly note: string;
    readonly expectedChecksum?: string;
    readonly routing?: "index" | "source";
    readonly now?: Date;
}): Promise<{
    readonly state: "transitioned" | "partial";
    readonly id: string;
    readonly path?: string;
    readonly from: string;
    readonly to: string;
    readonly updated: string;
    readonly remainingSteps?: readonly string[];
    readonly recoveryActions?: readonly string[];
}>;
export declare function progressInterview(config: ProgressFilesConfig, request: {
    readonly id: string;
    readonly text?: string;
    readonly decision?: boolean;
    readonly interviewer?: string;
    readonly fields?: readonly {
        readonly name: string;
        readonly value: string;
    }[];
    readonly note?: string;
}): Promise<{
    readonly id: string;
    readonly path: string;
    readonly mode: "interview" | "decision";
    readonly recorded: boolean;
}>;
export interface DoctorDiagnostic {
    readonly code: string;
    readonly path: string;
    readonly message: string;
    readonly severity: "error" | "warning";
}
export interface DoctorReport {
    readonly schema: "progress-files-doctor/v1";
    readonly policy: "strict" | "advisory";
    readonly scanComplete: boolean;
    readonly complete: boolean;
    readonly diagnostics: readonly DoctorDiagnostic[];
    readonly records: number;
    readonly indexes: number;
    readonly candidates: readonly DoctorRepairCandidate[];
    readonly fix?: RepairApplyResult;
}
export interface DoctorRepairCandidate {
    readonly id: string;
    readonly kind: "TEMPLATE_EXAMPLE_ROW" | "GENERATED_INDEX_ROW";
    readonly path: string;
    readonly reason: string;
    readonly preimage: string;
    readonly postimage: string;
    readonly edits: readonly {
        readonly start: number;
        readonly end: number;
        readonly text: string;
    }[];
}
export declare function candidateId(kind: string, pathRelative: string, preimage: string, edits: readonly {
    start: number;
    end: number;
    text: string;
}[]): string;
export declare function progressDoctor(config: ProgressFilesConfig, request?: {
    readonly policy?: "strict" | "advisory";
    readonly fix?: boolean;
}): Promise<DoctorReport>;
export declare function progressRepairPreview(config: ProgressFilesConfig): Promise<{
    readonly schema: "progress-files-repair-plan/v1";
    readonly candidates: readonly DoctorRepairCandidate[];
    readonly preimage: string;
}>;
export interface RepairApplyResult {
    readonly schema: "progress-files-repair-result/v1";
    readonly results: readonly {
        readonly id: string;
        readonly path: string;
        readonly state: "applied" | "already-applied" | "failed";
        readonly reason?: string;
        readonly guidance?: string;
    }[];
    readonly remaining?: readonly DoctorRepairCandidate[];
    /** True when a stale preimage failed: ids embed the old preimage, so a fresh preview is required (SUB-09). */
    readonly rePreviewRequired?: boolean;
}
export declare function progressRepairApply(config: ProgressFilesConfig, request: {
    readonly select: readonly string[];
}): Promise<RepairApplyResult>;
