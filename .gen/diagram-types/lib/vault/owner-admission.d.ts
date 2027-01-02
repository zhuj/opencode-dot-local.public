import { ConfinedDirectory } from "./confined-directory.ts";
import { VaultOwnerBinding, type VaultOwnerBindingOptions } from "./owner-binding.ts";
/** Internal only. Neither symbol is selectable through public configuration. */
export declare const VAULT_ADMISSION: unique symbol;
export declare const LEGACY_VAULT_EFFECTS: unique symbol;
export interface VaultAdmissionOptions extends VaultOwnerBindingOptions {
    readonly confinement?: "auto" | "descriptor" | "portable";
    /** Trusted host evidence that absence of a binding is not a legacy route. */
    readonly bindingRequired?: true;
}
interface Admission {
    readonly logicalRoot: string;
    readonly physicalRoot: string;
    /** The caller retains the proof until its consumers have finished opening/using it. */
    close(): Promise<void>;
}
export type OwnerBoundVaultAdmission = Readonly<Admission & {
    kind: "owner-bound";
    coordinatorPath: string;
}>;
export type LegacyVaultAdmission = Readonly<Admission & {
    kind: "legacy-unmarked";
}>;
export type VaultAdmission = OwnerBoundVaultAdmission | LegacyVaultAdmission | MissingVaultAdmission;
export type MissingVaultAdmission = Readonly<Admission & {
    kind: "missing";
}>;
type LegacyRouteAdmission = LegacyVaultAdmission | MissingVaultAdmission;
/** Recheck a held legacy route (including positive absence), without creating anything. */
export declare function verifyLegacyVaultAdmission(admission: LegacyRouteAdmission): Promise<void>;
/** Read-only exclusion for a separately resolved, canonical legacy auxiliary route. */
export declare function assertLegacyStoragePath(admission: LegacyRouteAdmission, physicalPath: string): Promise<void>;
/** Existing unmarked writer only; prepare a separately checked canonical auxiliary directory. */
export declare function prepareLegacyDirectory(admission: LegacyVaultAdmission, physicalPath: string): Promise<void>;
/** Existing historical bootstrap authorization must be established by the caller, never by a missing probe alone. */
export declare function bootstrapLegacyVault(admission: MissingVaultAdmission): Promise<LegacyVaultAdmission>;
/** Read-only selection: only an exact, positively bound existing root can open its recorded writer later. */
export declare function probeVaultAdmission(options: VaultAdmissionOptions): Promise<VaultAdmission>;
/** The caller owns the returned binding. It is the exact binding the coordinator must consume. */
export declare function reopenAdmittedVaultBinding(admission: OwnerBoundVaultAdmission, options: VaultOwnerBindingOptions): Promise<VaultOwnerBinding>;
export interface LegacyVaultEffectTarget {
    readonly parent: ConfinedDirectory;
    readonly name: string;
    readonly logicalPath: string;
    /** At unlink/rename the actual name can be the approved link, not its destination. */
    readonly linkEntry?: true;
}
/** Negative, pre-syscall check for one pinned directory entry. Not authority for in-place inode writes. */
export declare function assertLegacyVaultEffect(admission: LegacyVaultAdmission, target: LegacyVaultEffectTarget): Promise<void>;
export {};
