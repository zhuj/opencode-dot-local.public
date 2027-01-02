import { type SqliteProcessLockOptions } from "../sqlite/process-lock.ts";
import type { ConfinedDirectory } from "./confined-directory.ts";
import { type OwnerBoundVaultAdmission } from "./owner-admission.ts";
import { type VaultOwnerBindingOptions, type VaultPublicationTarget } from "./owner-binding.ts";
import { type RepairBackups } from "./repair-backups.ts";
export interface VaultCoordinatorOptions extends VaultOwnerBindingOptions, Omit<SqliteProcessLockOptions, "path" | "mode"> {
}
interface OwnerStorageAdmission {
    readonly cachePath: string;
    readonly withSourceRoot: (verify: (root: ConfinedDirectory) => Promise<void>) => Promise<void>;
}
/** Internal store accessor, not an authority marker. */
export declare const ATTEST_VAULT_WRITER: unique symbol;
declare const leaseBrand: unique symbol;
export type VaultPublicationLease = {
    readonly [leaseBrand]: true;
};
/** Verify the descriptor and leaf that the caller will actually use at the publication syscall. */
export declare function verifyVaultPublication(lease: VaultPublicationLease, target: VaultPublicationTarget): Promise<void>;
/** Held auxiliary recovery only; the ordinary publication verifier does not accept these targets. */
export declare function withVaultRepairBackups<A>(lease: VaultPublicationLease, recoveryRoot: string, actionId: string, maxBytes: number, notePublication: () => void, work: (backups: RepairBackups) => Promise<A>): Promise<A>;
/** The only writer-facing entry point: admission and native lock share one lifetime. */
export declare class VaultCoordinator {
    #private;
    private constructor();
    static open(options: VaultCoordinatorOptions, storage?: OwnerStorageAdmission, admission?: OwnerBoundVaultAdmission): Promise<VaultCoordinator>;
    attestWriter(request: VaultOwnerBindingOptions): Promise<() => void>;
    verifyStorage(): Promise<void>;
    /** Work must await every publication it issues; the lease cannot escape the callback. */
    run<A>(work: (lease: VaultPublicationLease) => A | Promise<A>, signal?: AbortSignal): Promise<A>;
    close(): Promise<void>;
}
export {};
