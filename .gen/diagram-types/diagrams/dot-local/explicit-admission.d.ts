import { DomainError } from "../contracts.js";
export interface ExplicitAdmission {
    readonly path: string;
    readonly manifestChecksum: string;
    readonly verify: () => Promise<void>;
}
export declare function missingStorageManifest(): DomainError;
export declare function storageAdmissionChanged(): DomainError;
/** Check all operator selections without creating a vault, cache, or source lease. */
export declare function preflightExplicitStorages(paths: readonly string[]): Promise<readonly ExplicitAdmission[]>;
