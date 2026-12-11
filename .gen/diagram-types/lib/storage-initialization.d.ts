import type { FrameworkConfig } from "./types.ts";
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
/** Open SQLite at its verified physical path so its sidecars share the target directory. */
export declare function prepareConfiguredDatabasePath(filename: string, allowedRoots?: readonly string[]): Promise<string>;
