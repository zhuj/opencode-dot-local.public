import type { FrameworkConfig } from "../../lib/types.ts";
import { type LegacyVaultAdmission } from "../../lib/vault/owner-admission.ts";
import { type VaultPublicationTarget } from "../../lib/vault/owner-binding.ts";
import { type VaultPublicationLease } from "../../lib/vault/owner-coordinator.ts";
/**
 * R3-C4: build the SAME cross-process coordination lock ordinary facade
 * mutations hold (FileStore's SqliteProcessLock over the configured
 * coordination database), so root-direct conversion writes fence
 * against editor/doctor writers. Returns undefined when no usable
 * coordination path can be derived from the config.
 */
export declare function createConversionCoordinationLock(config: {
    readonly root: string;
    readonly sqlite?: {
        readonly lockPath?: string;
        readonly driver?: "better-sqlite3" | "bun";
        readonly customSQLite?: string;
    };
    readonly sync?: {
        readonly lockTimeoutMs?: number;
        readonly allowedSymlinkRoots?: readonly string[];
        readonly confinement?: FrameworkConfig["sync"]["confinement"];
    };
}, projectRoot: string): Promise<{
    readonly legacyAdmission: LegacyVaultAdmission;
    readonly lock: <A>(work: () => Promise<A>, signal?: AbortSignal) => Promise<A>;
    readonly verify: () => Promise<void>;
    readonly close: () => Promise<void>;
} | undefined>;
/** Internal raw writer route; an existing owner is mandatory and no legacy lock is proposed. */
export declare function withOwnerBoundConversionLease<T>(config: FrameworkConfig, work: (lease: VaultPublicationLease) => Promise<T>, signal?: AbortSignal): Promise<T>;
/** Read-only proof, for batches that must authenticate their exact sources before backups. */
export declare function verifyHeldConversionTarget(config: FrameworkConfig, lease: VaultPublicationLease, target: VaultPublicationTarget): Promise<void>;
/** Only awaited write() is exposed, so no stage can leave the callback that owns the lease. */
export declare function writeOwnerBoundConversion(config: FrameworkConfig, lease: VaultPublicationLease, write: {
    readonly path: string;
    readonly contents: string;
    readonly expectedChecksum: string | null;
    readonly maxFileBytes?: number;
    readonly verifyAdmission?: () => Promise<void>;
    readonly verifyTarget?: (target: VaultPublicationTarget) => Promise<void>;
    readonly notePublication?: () => void;
}, signal?: AbortSignal): Promise<void>;
