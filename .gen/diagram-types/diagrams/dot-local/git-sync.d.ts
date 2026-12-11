export interface GitSyncConfig {
    commit: {
        enabled: boolean;
        idleMs: number;
        maxIntervalMs: number;
    };
    push: {
        enabled: boolean;
        idleMs: number;
        maxIntervalMs: number;
        remote?: string;
    };
}
export declare const DEFAULT_GIT_SYNC_CONFIG: GitSyncConfig;
export interface GitSyncOperationStatus {
    state: "disabled" | "waiting" | "clean" | "succeeded" | "blocked" | "error";
    message?: string;
    dueAt?: number;
    lastSuccessAt?: number;
}
export interface GitSyncStatus {
    repoRoot?: string;
    branch?: string;
    commit: GitSyncOperationStatus;
    push: GitSyncOperationStatus;
}
export interface GitSyncOptions {
    isSourcePath?: (relativeToStorage: string) => boolean;
    now?: () => number;
    withSourceLock?: <T>(task: () => Promise<T>) => Promise<T>;
}
export type RefUpdateOutcome = "updated" | "not-updated" | "ambiguous";
/**
 * Reconciles an uncertain ref update (timeout/crash may have lost the
 * result after the ref moved): compare the live ref against the intended
 * commit and the pre-update value before touching the prepared index.
 */
export declare function reconcileRefUpdate(currentRef: string, intendedCommit: string, oldHead: string, expectedOld: string): RefUpdateOutcome;
export declare class BackgroundGitSync {
    private readonly config;
    private readonly storageRoot;
    private readonly now;
    private readonly isSourcePath;
    private readonly withSourceLock;
    private readonly owner;
    private timer?;
    private active?;
    private closed;
    private lease?;
    private schedule?;
    private savedSchedule?;
    private notifiedAt?;
    private commitRetryAt;
    private pushRetryAt;
    private current;
    constructor(storageRoot: string, config: GitSyncConfig, options?: GitSyncOptions);
    start(): void;
    noteChange(): void;
    status(): GitSyncStatus;
    tick(now?: number): Promise<GitSyncStatus>;
    close(): Promise<void>;
    private setStatus;
    private setBoth;
    private releaseLease;
    private acquireLease;
    private loadSchedule;
    private saveSchedule;
    private run;
    private advanceCommit;
    private advancePush;
}
