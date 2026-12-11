import type { ObjectFacade } from "../../lib/types.ts";
import type { StorageMutationGuard } from "../file-storage.ts";
import { type ProgressDependencyConversionResult } from "./convert-native-core.ts";
export { createConversionCoordinationLock } from "./convert-native-lock.ts";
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
}
export declare function applyProgressDependencyConversions(facade: ObjectFacade, select: readonly string[], options?: ProgressDependencyConversionWriteOptions, signal?: AbortSignal): Promise<ProgressDependencyConversionResult>;
