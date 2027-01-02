import { type BigIntStats, constants } from "node:fs";
import { type FileHandle, open, readFile } from "node:fs/promises";
import { FrameworkError } from "../errors.ts";
import type { ConfinedDirectory } from "./confined-directory.ts";

export interface RepairRecoveryBase {
  readonly directory: ConfinedDirectory;
  readonly uid: bigint;
  readonly mount: string;
  readonly verify: () => Promise<void>;
  readonly assertLeafDisjoint: (entry: BigIntStats) => Promise<void>;
}

// Same Linux O_PATH support boundary as owner admission. A no-follow metadata
// descriptor cannot open a substituted device or keep a FIFO read waiting.
const O_PATH = 0o10000000;

export function recoveryScopeUnavailable(): FrameworkError {
  return new FrameworkError(
    "RECOVERY_SCOPE_UNAVAILABLE",
    "The configured recovery namespace cannot be verified for this vault owner.",
  );
}

export async function mountIdentity(handle: FileHandle): Promise<string> {
  try {
    if (process.platform !== "linux") throw recoveryScopeUnavailable();
    const info = await readFile(`/proc/self/fdinfo/${handle.fd}`, "utf8");
    const identity = /^mnt_id:[ \t]+([0-9]+)$/m.exec(info)?.[1];
    if (!identity) throw recoveryScopeUnavailable();
    return identity;
  } catch {
    throw recoveryScopeUnavailable();
  }
}

export function pinRecoveryName(filename: string): Promise<FileHandle> {
  return open(filename, O_PATH | constants.O_NOFOLLOW);
}

/** Device/inode alone also match the other end of a same-device bind mount. */
export async function verifyRecoveryName(
  handle: FileHandle,
  filename: string,
  mount: string,
): Promise<BigIntStats> {
  const named = await pinRecoveryName(filename);
  try {
    const pinned = await handle.stat({ bigint: true });
    const actual = await named.stat({ bigint: true });
    if (
      pinned.dev !== actual.dev ||
      pinned.ino !== actual.ino ||
      (await mountIdentity(handle)) !== mount ||
      (await mountIdentity(named)) !== mount
    )
      throw recoveryScopeUnavailable();
    return pinned;
  } finally {
    await named.close();
  }
}
