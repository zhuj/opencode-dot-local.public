import { type BigIntStats } from "node:fs";
import { type FileHandle } from "node:fs/promises";
import { FrameworkError } from "../errors.ts";
import type { ConfinedDirectory } from "./confined-directory.ts";
export interface RepairRecoveryBase {
    readonly directory: ConfinedDirectory;
    readonly uid: bigint;
    readonly mount: string;
    readonly verify: () => Promise<void>;
    readonly assertLeafDisjoint: (entry: BigIntStats) => Promise<void>;
}
export declare function recoveryScopeUnavailable(): FrameworkError;
export declare function mountIdentity(handle: FileHandle): Promise<string>;
export declare function pinRecoveryName(filename: string): Promise<FileHandle>;
/** Device/inode alone also match the other end of a same-device bind mount. */
export declare function verifyRecoveryName(handle: FileHandle, filename: string, mount: string): Promise<BigIntStats>;
