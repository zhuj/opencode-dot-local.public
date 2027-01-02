import { type Stats } from "node:fs";
import * as fs from "node:fs/promises";
import type { AllowedPathPolicy } from "./allowed-path.ts";
export declare const errorCode: (error: unknown) => string | undefined;
export declare function pathComponents(relative: string, allowRoot?: boolean): string[];
export declare function sameIdentity(left: Stats, right: Stats): boolean;
export declare class ConfinedDirectory {
    readonly absolute: string;
    readonly handle: fs.FileHandle;
    readonly descriptors: boolean;
    readonly policy?: AllowedPathPolicy | undefined;
    readonly logicalPath: string;
    private readonly verifyBinding?;
    readonly followSymlinks: boolean;
    constructor(absolute: string, handle: fs.FileHandle, descriptors: boolean, policy?: AllowedPathPolicy | undefined, logicalPath?: string, verifyBinding?: (() => Promise<void>) | undefined, followSymlinks?: boolean);
    static openAbsolute(absolute: string, descriptors: boolean, policy?: AllowedPathPolicy, logicalPath?: string, verifyBinding?: () => Promise<void>, followSymlinks?: boolean): Promise<ConfinedDirectory>;
    get anchor(): string;
    child(name: string): string;
    logicalChild(name: string): string;
    verify(): Promise<void>;
    open(name: string, create?: boolean, beforeCreate?: () => Promise<void>): Promise<ConfinedDirectory>;
    sync(): Promise<void>;
    close(): Promise<void>;
}
