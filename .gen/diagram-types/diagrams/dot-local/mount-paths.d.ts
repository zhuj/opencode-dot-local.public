import type { FrameworkConfig } from "../../lib/types.ts";
import { ConfinedDirectory } from "../../lib/vault/confined-directory.ts";
import { DomainError } from "../contracts.js";
export declare function probeDiagramVault(config: FrameworkConfig, bindingRequired?: true): Promise<import("../../lib/vault/owner-admission.ts").VaultAdmission>;
/** A legacy-only entry may not use a marked root, even with explicit trust flags. */
export declare function assertUnmarkedDiagramRoute(vaultPath: string, allowedSymlinkRoots?: readonly string[]): Promise<void>;
export declare function prepareLegacyDiagramDirectory(vaultPath: string): Promise<void>;
export declare function prepareLegacyStudioCache(storage: string, logical: string): Promise<string>;
export declare function openModelDirectory(absolute: string): Promise<ConfinedDirectory>;
export declare function invalidStoragePath(): DomainError;
export declare function withModelChild<T>(parent: ConfinedDirectory, options: {
    readonly id: string;
    readonly create?: boolean;
}, work: (directory: ConfinedDirectory) => Promise<T>): Promise<T>;
/** Resolve aliases before creating Studio, including aliases to native coordination files. */
export declare function assertSeparateStudioCache(studioPath: string, storage: string, source: FrameworkConfig, ownerBound?: boolean): Promise<void>;
