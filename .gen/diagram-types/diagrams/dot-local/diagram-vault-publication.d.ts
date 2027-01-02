import type { FrameworkConfig } from "../../lib/types.ts";
import { type ConfinedDirectory } from "../../lib/vault/confined-directory.ts";
import { type OwnerBoundVaultAdmission } from "../../lib/vault/owner-admission.ts";
import { type VaultPublicationLease } from "../../lib/vault/owner-coordinator.ts";
import type { VaultMutationScope } from "../../lib/vault/owner-storage.ts";
import type { HeldDoctorWorkItem } from "../../subsystems/progress/convert-native-apply.ts";
export declare function managedState(root: string): string | undefined;
export declare const isDoctorBackupDirectory: (route: string) => boolean;
/** SourceFiles uses this only after acquiring its model/journal lease. */
export declare class DiagramVaultPublication {
    private readonly config;
    private readonly admission?;
    private readonly publication;
    constructor(config: FrameworkConfig, admission?: OwnerBoundVaultAdmission | undefined);
    private usingBoundary;
    private checkParent;
    private target;
    /** Diagram metadata is not vault source: never create its lock or cache in any vault. */
    assertArtifactsOutside(root: string, directory: string, opened?: ConfinedDirectory): Promise<void>;
    /** A file adapter must not own this vault through either of its physical boundaries. */
    assertDisjointRoute(physical: string): Promise<void>;
    private inspect;
    private hold;
    withNativeLease<T>(work: () => Promise<T>, signal?: AbortSignal): Promise<T>;
    private checkLeafMount;
    private requireNativeLease;
    /** Bounded no-follow inventory across the actual read trees, including empty directories. */
    doctorEvidence(root: string, signal?: AbortSignal): Promise<string>;
    /** A native batch can back up only sources pinned by this exact held collection. */
    withDoctorWorkItems<T>(root: string, journal: ConfinedDirectory, collection: string, work: (effect: DoctorWorkItemEffects) => Promise<T>, signal?: AbortSignal): Promise<T>;
    /** Admit only the fresh Doctor backup generation and the two exact journal entries. */
    withDoctorEffects<T>(root: string, backupDirectory: string, backupPaths: readonly string[], journal: ConfinedDirectory, temporary: string, work: DoctorBackupWork<T>): Promise<T>;
    private withScopedDoctorEffects;
    /** Classify the complete admitted journal set, and recheck it under the one native lease. */
    private classifyBatch;
    checkTargets(root: string, paths: readonly string[], state?: string | undefined): Promise<void>;
    withTargets<T>(root: string, paths: readonly string[], work: (scope: VaultMutationScope) => Promise<T>, state?: string | undefined): Promise<T>;
}
type DoctorBackupWork<T> = (scope: VaultMutationScope, verifyJournal: (name: string) => Promise<void>, backupIdentity: (name: string) => Promise<string>, createBackupDirectories: (signal?: AbortSignal) => Promise<void>) => Promise<T>;
export interface DoctorWorkItemEffects {
    readonly lease: VaultPublicationLease;
    readonly pin: (relative: string) => Promise<HeldDoctorWorkItem>;
    readonly withBackups: <T>(directory: string, effect: DoctorBackupWork<T>) => Promise<T>;
}
export {};
