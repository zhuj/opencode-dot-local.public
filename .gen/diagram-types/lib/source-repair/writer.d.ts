import { ConfinedFilesystem } from "../vault/confined-filesystem.ts";
import { type LegacyVaultAdmission } from "../vault/owner-admission.ts";
import { type VaultMutationScope } from "../vault/owner-storage.ts";
import type { RepairBackups } from "../vault/repair-backups.ts";
import type { SourceRepairSettings } from "./plan.ts";
export interface HeldRepairAction {
    readonly scope: VaultMutationScope;
    withBackups<A>(actionId: string, work: (backups: RepairBackups) => Promise<A>): Promise<A>;
}
export interface RepairWriter {
    readonly files: ConfinedFilesystem;
    run<A>(work: (held?: HeldRepairAction) => Promise<A>, signal: AbortSignal): Promise<A>;
    close(): Promise<void>;
}
export interface RepairRootIdentity {
    readonly dev: bigint;
    readonly ino: bigint;
}
export declare function openRepairWriter(settings: SourceRepairSettings, canonicalRoot: string, rootIdentity: RepairRootIdentity, admission?: LegacyVaultAdmission): Promise<RepairWriter>;
