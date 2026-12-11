import type { FrameworkConfig } from "../../lib/types.ts";
import { ConfinedDirectory } from "../../lib/vault/confined-directory.ts";
import { DomainError } from "../contracts.js";
export declare function openModelDirectory(absolute: string): Promise<ConfinedDirectory>;
export declare function invalidStoragePath(): DomainError;
export declare function withModelChild<T>(parent: ConfinedDirectory, options: {
    readonly id: string;
    readonly create?: boolean;
}, work: (directory: ConfinedDirectory) => Promise<T>): Promise<T>;
/** Resolve aliases before creating Studio, including aliases to native coordination files. */
export declare function assertSeparateStudioCache(studioPath: string, storage: string, source: FrameworkConfig): Promise<void>;
