import type { FrameworkConfig, ObjectFacade, ReadObject } from "../../lib/types.ts";
import type { VaultPublicationTarget } from "../../lib/vault/owner-binding.ts";
import type { VaultPublicationLease } from "../../lib/vault/owner-coordinator.ts";
import type { StorageMutationGuard } from "../file-storage.ts";
import { type ProgressDependencyConversionResult } from "./convert-native-core.ts";
export { createConversionCoordinationLock } from "./convert-native-lock.ts";
export interface HeldDoctorWorkItem {
    readonly target: VaultPublicationTarget;
    readonly original: string;
    readonly verifyTarget: (target: VaultPublicationTarget) => Promise<void>;
    readonly readCurrent: () => Promise<string>;
}
export interface PreparedHeldDependencyConversion {
    readonly path: string;
    readonly recordId: string;
    readonly checksum: string;
    readonly original: string;
    readonly claimed: boolean;
    readonly verifyOriginal: () => Promise<void>;
    readonly publish: (verifyAdmission: () => Promise<void>, notePublication: () => void) => Promise<void>;
}
/** Prepare one freshly observed record without acquiring a lock or accepting a new writer. */
export declare function prepareHeldDependencyConversion(config: FrameworkConfig, lease: VaultPublicationLease, source: ReadObject, pinned: HeldDoctorWorkItem, signal?: AbortSignal): Promise<PreparedHeldDependencyConversion>;
export interface ProgressDependencyConversionWriteOptions {
    /**
     * Vault root for the direct checksum-guarded file write. Facade mutation
     * paths refuse partial sources ("Repair the partial source before
     * mutation"), so a pre-flip record can only be rewritten through the
     * same confined atomic write the progress-files repair uses. Without a
     * root, apply falls back to facade.update.
     */
    readonly root?: string;
    readonly projectRoot?: string;
    readonly maxFileBytes?: number;
    readonly guard?: StorageMutationGuard;
    /**
     * R3-C4: cross-process writer lock (the same coordination ordinary
     * facade mutations hold). When supplied with a root-direct write, each
     * candidate's fresh-read -> claim-check -> publication runs inside it.
     */
    readonly lock?: <A>(work: () => Promise<A>, signal?: AbortSignal) => Promise<A>;
    /** Staged internal owner admission replaces both the raw root and the legacy mutex. */
    readonly ownerVault?: FrameworkConfig;
}
/**
 * Applies in selection order, not as an atomic batch. If staged owner conversion is interrupted,
 * previously settled results are retained and subsequent selections are NOT_ATTEMPTED.
 * On interruption, remaining is the original plan minus confirmed results, not a retry plan:
 * re-preview the current bytes, especially after PUBLISH_UNCONFIRMED, before selecting again.
 */
export declare function applyProgressDependencyConversions(facade: ObjectFacade, select: readonly string[], options?: ProgressDependencyConversionWriteOptions, signal?: AbortSignal): Promise<ProgressDependencyConversionResult>;
