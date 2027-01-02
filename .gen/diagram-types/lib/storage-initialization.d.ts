import type { FrameworkConfig } from "./types.ts";
import { type LegacyVaultAdmission, type MissingVaultAdmission } from "./vault/owner-admission.ts";
import type { VaultCoordinatorOptions } from "./vault/owner-coordinator.ts";
/** Explicit external database paths remain usable, but never widen symbolic-link authority. */
export declare function resolveConfiguredDatabasePath(filename: string, allowedRoots?: readonly string[]): Promise<string>;
/** Retain a logical route and SQLite inode so two sessions cannot silently coordinate on different files. */
export declare class ConfiguredDatabaseBinding {
    private readonly logicalPath;
    private readonly physicalPath;
    private readonly roots;
    private readonly identity;
    private constructor();
    static capture(logicalPath: string, physicalPath: string, allowedRoots?: readonly string[]): ConfiguredDatabaseBinding;
    private assertIdentity;
    verifySync(): void;
    verify(): Promise<void>;
    private unavailable;
}
export interface StorageInitializationPaths {
    readonly sourceRoot: string;
    readonly cachePath: string;
    readonly coordinationPath: string;
}
export declare function assertStorageInitializationUnchanged(before: StorageInitializationPaths, after: StorageInitializationPaths): void;
/** Inspect every configured storage route before initialization creates any directory. */
export declare function validateStorageInitialization(config: FrameworkConfig): Promise<StorageInitializationPaths>;
export declare function ownerCoordinatorOptions(config: FrameworkConfig): VaultCoordinatorOptions;
/** A bound writer never resolves the legacy coordinator proposal. */
export declare function resolveOwnerBoundCache(config: FrameworkConfig, source: string): Promise<string>;
/** Recheck the configured family before a legacy engine can open or write it. */
export declare function assertLegacyDatabaseRoute(admission: LegacyVaultAdmission | MissingVaultAdmission, logical: string, physical: string, roots?: readonly string[]): Promise<void>;
export declare function validateLegacyStorageRoutes(config: FrameworkConfig, admission: LegacyVaultAdmission | MissingVaultAdmission): Promise<StorageInitializationPaths>;
export declare function prepareLegacyDatabasePath(admission: LegacyVaultAdmission, logical: string, physical: string, roots?: readonly string[]): Promise<string>;
/** The admitted native writer must not open a derived cache inside any owning vault. */
export declare function prepareAdmittedNativeCache(config: FrameworkConfig, physicalSource: string, admitWriter: () => Promise<string>): Promise<string>;
/** Open SQLite at its verified physical path so its sidecars share the target directory. */
export declare function prepareConfiguredDatabasePath(filename: string, allowedRoots?: readonly string[]): Promise<string>;
