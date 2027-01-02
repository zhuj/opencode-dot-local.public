import * as fs from "node:fs/promises";
import { AllowedPathPolicy } from "../vault/allowed-path.ts";
import { ConfinedDirectory } from "../vault/confined-directory.ts";
/** Descriptor mode anchors traversal to owned handles. Portable mode detects
 * identity changes but cannot eliminate hostile concurrent ancestor replacement. */
export declare class RecoveryDirectory {
    readonly absolute: string;
    readonly handle: fs.FileHandle;
    readonly confinement: "descriptor" | "portable-checked";
    private readonly confined?;
    private readonly ancestors;
    constructor(absolute: string, handle: fs.FileHandle, confinement: "descriptor" | "portable-checked", confined?: ConfinedDirectory | undefined, ancestors?: readonly string[]);
    get policy(): AllowedPathPolicy | undefined;
    get logicalPath(): string;
    get anchor(): string;
    verify(): Promise<void>;
    open(parts: readonly string[], signal?: AbortSignal): Promise<RecoveryDirectory>;
    private openAuthorized;
    resolveChild(name: string): Promise<string>;
    fileTarget(name: string): Promise<{
        readonly path: string;
        verify(): Promise<void>;
        close(): Promise<void>;
    }>;
}
export declare function openDirectory(root: string, mode: "auto" | "descriptor" | "portable", allowedSymlinkRoots?: readonly string[]): Promise<RecoveryDirectory>;
