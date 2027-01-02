import { type BigIntStats } from "node:fs";
import * as fs from "node:fs/promises";
import { FrameworkError } from "../errors.ts";
import { ConfinedDirectory } from "./confined-directory.ts";
import { type RepairRecoveryBase } from "./recovery-descriptors.ts";
export declare const VAULT_OWNER_FILENAME = ".object-mcp-vault-owner.json";
export declare const SIDECAR_SUFFIXES: readonly ["-journal", "-wal", "-shm"];
type FileIdentity = Pick<BigIntStats, "dev" | "ino">;
type OwnerBindingErrorCode = "VAULT_OWNER_UNVERIFIABLE" | "VAULT_COORDINATOR_CONFLICT";
export declare class VaultOwnerBindingError extends FrameworkError {
    readonly code: OwnerBindingErrorCode;
    constructor(code: OwnerBindingErrorCode);
}
export declare function checkedRoute(filename: string): string;
export declare function assertPhysicalCoordinatorPath(filename: string): void;
export declare function sameEntry(left: FileIdentity, right: FileIdentity): boolean;
export declare function encodeVaultOwner(vault: FileIdentity, coordinatorPath: string, coordinator: FileIdentity): Buffer;
export declare function requireVaultCustody(): Promise<bigint>;
export declare function checkDirectory(directory: ConfinedDirectory, uid: bigint): Promise<BigIntStats>;
export declare function optionalStat(filename: string): Promise<BigIntStats | undefined>;
export declare function pinCoordinator(directory: ConfinedDirectory, name: string): Promise<fs.FileHandle>;
export declare function verifyCoordinatorFile(directory: ConfinedDirectory, name: string, handle: fs.FileHandle, uid: bigint): Promise<BigIntStats>;
export interface VaultOwnerBindingOptions {
    readonly vaultPath: string;
    readonly allowedSymlinkRoots?: readonly string[];
    /** Supply a host-configured lock override only, not the generated default path. */
    readonly assertedCoordinatorPath?: string;
}
export interface VaultPublicationTarget {
    readonly parent: ConfinedDirectory;
    readonly name: string;
    /** The absolute route the writer used to resolve the actual target. */
    readonly logicalPath: string;
    /** Rename/unlink may act on an authorized logical link, not its destination. */
    readonly linkEntry?: true;
}
/** A read-only admission for an existing vault. Close it after the coordinator has drained. */
export declare class VaultOwnerBinding {
    readonly coordinatorPath: string;
    private readonly uid;
    private readonly vault;
    private readonly owner;
    private readonly coordinatorParent;
    private readonly coordinator;
    private readonly record;
    private readonly original;
    private readonly assertedPath;
    private pending;
    private closing;
    private invalid;
    private constructor();
    static admit(options: VaultOwnerBindingOptions): Promise<VaultOwnerBinding>;
    verify(): Promise<void>;
    private verifyBinding;
    verifySourceRoot(root: ConfinedDirectory): Promise<void>;
    /** Reopen the exact witnessed owner; the returned binding has its own descriptor lifetime. */
    reopenSameOwner(request: VaultOwnerBindingOptions): Promise<VaultOwnerBinding>;
    private assertSameBinding;
    /** Compare a second, read-only admission to the owner still pinned by this writer. */
    attestSameOwner(request: VaultOwnerBindingOptions): Promise<() => void>;
    /** The repository constructor needs a synchronous, read-only pre-effect check. */
    private verifyAttestedOwner;
    /** Repair-only base proof; no creation or publication authority is granted here. */
    withRepairRecoveryBase<A>(configured: string, use: (base: RepairRecoveryBase) => Promise<A>): Promise<A>;
    verifyCacheDisjoint(cache: string): Promise<void>;
    verifyPublicationTarget(target: VaultPublicationTarget): Promise<void>;
    private verifySourceEntry;
    close(): Promise<void>;
}
export {};
