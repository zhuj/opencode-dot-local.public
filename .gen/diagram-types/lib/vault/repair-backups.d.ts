import { type RepairRecoveryBase } from "./recovery-descriptors.ts";
export type RepairBackupKind = "original" | "rollback";
export interface RepairBackups {
    read(kind: RepairBackupKind): Promise<Uint8Array | undefined>;
    ensure(kind: RepairBackupKind, bytes: Uint8Array): Promise<void>;
}
/** Narrow syscall boundary for an action’s existing, create-only auxiliary backups. */
export declare function withRepairBackupAction<A>(base: RepairRecoveryBase, actionId: string, maxBytes: number, assertHeld: () => void, notePublication: () => void, work: (backups: RepairBackups) => Promise<A>): Promise<A>;
