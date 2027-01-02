import { type BigIntStats, constants } from "node:fs";
import { type FileHandle, open } from "node:fs/promises";
import { FrameworkError } from "../errors.ts";
import { ConfinedDirectory, errorCode } from "./confined-directory.ts";
import { OwnedStage } from "./owned-stage.ts";
import { checkDirectory, optionalStat, sameEntry, VAULT_OWNER_FILENAME } from "./owner-binding.ts";
import {
  pinRecoveryName,
  type RepairRecoveryBase,
  recoveryScopeUnavailable,
  verifyRecoveryName,
} from "./recovery-descriptors.ts";
import { REPAIR_RECOVERY_DIRECTORY } from "./recovery-namespace.ts";

export type RepairBackupKind = "original" | "rollback";

export interface RepairBackups {
  read(kind: RepairBackupKind): Promise<Uint8Array | undefined>;
  ensure(kind: RepairBackupKind, bytes: Uint8Array): Promise<void>;
}

const directories = [REPAIR_RECOVERY_DIRECTORY, "backups"] as const;

type Identity = Pick<BigIntStats, "dev" | "ino">;

function matchingSnapshot(left: BigIntStats, right: BigIntStats): boolean {
  return (
    sameEntry(left, right) &&
    left.size === right.size &&
    left.ctimeNs === right.ctimeNs &&
    left.mtimeNs === right.mtimeNs
  );
}

function requireRegular(stat: BigIntStats, uid: bigint): void {
  if (
    !stat.isFile() ||
    stat.nlink !== 1n ||
    stat.uid !== uid ||
    (stat.mode & 0o022n) !== 0n ||
    stat.dev <= 0n ||
    stat.ino <= 0n
  )
    throw recoveryScopeUnavailable();
}

function unconfirmed(): FrameworkError {
  return new FrameworkError(
    "PUBLISH_UNCONFIRMED",
    "A repair backup may have been published; verify it before retrying.",
  );
}

function requireMatch(current: Uint8Array, expected: Buffer): void {
  if (!expected.equals(current))
    throw new FrameworkError("BACKUP_CONFLICT", "An existing repair backup has different content.");
}

/** Narrow syscall boundary for an action’s existing, create-only auxiliary backups. */
export async function withRepairBackupAction<A>(
  base: RepairRecoveryBase,
  actionId: string,
  maxBytes: number,
  assertHeld: () => void,
  notePublication: () => void,
  work: (backups: RepairBackups) => Promise<A>,
): Promise<A> {
  if (
    actionId.length !== 64 ||
    !/^[a-f0-9]{64}$/.test(actionId) ||
    !Number.isSafeInteger(maxBytes) ||
    maxBytes < 1
  )
    throw new FrameworkError("INVALID_PLAN", "Repair backup action is invalid.");
  const opened: ConfinedDirectory[] = [];
  const verifiedLeaves = new Map<string, { parent: ConfinedDirectory; stat: BigIntStats }>();
  let active = true;
  let pending: Promise<unknown> | undefined;
  const checkLive = () => {
    assertHeld();
    if (!active) throw recoveryScopeUnavailable();
  };
  const leaf = (kind: RepairBackupKind) => {
    if (kind === "original") return `${actionId}.bak`;
    if (kind === "rollback") return `${actionId}.rollback.bak`;
    throw new FrameworkError("INVALID_PLAN", "Repair backup kind is invalid.");
  };
  const verifyChain = async () => {
    checkLive();
    await base.verify();
    let parent = base.directory;
    try {
      for (const [index, child] of opened.entries()) {
        const name = directories[index];
        if (name === undefined || child.absolute !== parent.logicalChild(name))
          throw recoveryScopeUnavailable();
        await checkDirectory(child, base.uid);
        await verifyRecoveryName(child.handle, parent.child(name), base.mount);
        if (await optionalStat(child.child(VAULT_OWNER_FILENAME))) throw recoveryScopeUnavailable();
        parent = child;
      }
    } catch {
      throw recoveryScopeUnavailable();
    }
    checkLive();
    return parent;
  };
  const parentFor = async (create: boolean) => {
    let parent = await verifyChain();
    for (const name of directories.slice(opened.length)) {
      const directory = parent;
      let next: ConfinedDirectory;
      try {
        next = await directory.open(name);
      } catch (error) {
        if (errorCode(error) !== "ENOENT") throw error;
        if (!create) return undefined;
        next = await directory.open(name, true, async () => {
          if ((await verifyChain()) !== directory) throw recoveryScopeUnavailable();
        });
      }
      opened.push(next);
      parent = await verifyChain();
    }
    return parent;
  };
  const openLeaf = async (parent: ConfinedDirectory, name: string) => {
    if ((await verifyChain()) !== parent) throw recoveryScopeUnavailable();
    const filename = parent.child(name);
    const named = await optionalStat(filename);
    const earlier = verifiedLeaves.get(name);
    if (!named) {
      if (earlier) throw recoveryScopeUnavailable();
      return undefined;
    }
    requireRegular(named, base.uid);
    const pinned = await pinRecoveryName(filename);
    try {
      const stat = await verifyRecoveryName(pinned, filename, base.mount);
      requireRegular(stat, base.uid);
      if (!matchingSnapshot(named, stat)) throw recoveryScopeUnavailable();
      if (earlier && (earlier.parent !== parent || !matchingSnapshot(earlier.stat, stat)))
        throw recoveryScopeUnavailable();
      await base.assertLeafDisjoint(stat);
      return { pinned, stat, filename };
    } catch (error) {
      await pinned.close().catch(() => undefined);
      throw error;
    }
  };
  const syncChain = async () => {
    await verifyChain();
    for (const directory of [...opened].reverse()) await directory.sync();
    await base.directory.sync();
  };
  const readLeaf = async (
    parent: ConfinedDirectory,
    name: string,
    sync: boolean,
    installed?: Identity,
  ) => {
    const entry = await openLeaf(parent, name);
    if (!entry) return undefined;
    const { pinned, stat, filename } = entry;
    let reader: FileHandle | undefined;
    try {
      if ((installed && !sameEntry(stat, installed)) || stat.size > BigInt(maxBytes))
        throw recoveryScopeUnavailable();
      // The checked O_PATH descriptor, not a fresh lookup of the backup name,
      // selects the data inode. Recheck its still-published name on completion.
      reader = await open(`/proc/self/fd/${pinned.fd}`, constants.O_RDONLY | constants.O_NONBLOCK);
      const before = await verifyRecoveryName(reader, filename, base.mount);
      requireRegular(before, base.uid);
      if (!matchingSnapshot(stat, before)) throw recoveryScopeUnavailable();
      const buffer = Buffer.alloc(Number(before.size) + 1);
      let length = 0;
      while (length < buffer.length) {
        checkLive();
        const { bytesRead } = await reader.read(buffer, length, buffer.length - length, length);
        if (bytesRead === 0) break;
        length += bytesRead;
      }
      if (BigInt(length) !== before.size) throw recoveryScopeUnavailable();
      if (sync) {
        await reader.sync();
        await syncChain();
      }
      if ((await verifyChain()) !== parent) throw recoveryScopeUnavailable();
      const after = await verifyRecoveryName(reader, filename, base.mount);
      requireRegular(after, base.uid);
      if (!matchingSnapshot(before, after)) throw recoveryScopeUnavailable();
      verifiedLeaves.set(name, { parent, stat: after });
      checkLive();
      return buffer.subarray(0, length);
    } finally {
      try {
        await reader?.close();
      } finally {
        await pinned.close();
      }
    }
  };
  const ensure = async (name: string, bytes: Buffer) => {
    const parent = await parentFor(true);
    if (!parent) throw recoveryScopeUnavailable();
    const existing = await readLeaf(parent, name, true);
    if (existing) return requireMatch(existing, bytes);
    const stageParent = await ConfinedDirectory.openAbsolute(parent.absolute, true);
    let linked = false;
    const stage = await OwnedStage.create(name, bytes, stageParent, () => {}, {
      name,
      verify: async () => {
        if ((await verifyChain()) !== parent) throw recoveryScopeUnavailable();
        const stageStat = await verifyRecoveryName(stageParent.handle, parent.absolute, base.mount);
        if (!sameEntry(stageStat, await parent.handle.stat({ bigint: true })))
          throw recoveryScopeUnavailable();
        const contender = await openLeaf(parent, name);
        await contender?.pinned.close();
        checkLive();
      },
      notePublication() {
        linked = true;
        notePublication();
      },
    });
    try {
      const outcome = await stage.publish(true, 0o600);
      if (!outcome.durable) throw unconfirmed();
      const installed = await stage.publishedIdentity();
      const current = await readLeaf(parent, name, true, installed);
      if (!current || !bytes.equals(current)) throw unconfirmed();
    } catch (error) {
      await stage.cleanup().catch(() => undefined);
      if (linked) throw unconfirmed();
      if (errorCode(error) !== "EEXIST") throw error;
      const winner = await readLeaf(parent, name, true);
      if (!winner) throw recoveryScopeUnavailable();
      return requireMatch(winner, bytes);
    }
    await stage.cleanup();
  };
  const run = async <T>(operation: () => Promise<T>): Promise<T> => {
    checkLive();
    if (pending) throw recoveryScopeUnavailable();
    const task = Promise.resolve().then(operation);
    pending = task;
    try {
      return await task;
    } catch (error) {
      if (error instanceof FrameworkError && error.code !== "PATH" && error.code !== "STAGE")
        throw error;
      checkLive();
      throw recoveryScopeUnavailable();
    } finally {
      pending = undefined;
    }
  };
  const backups: RepairBackups = Object.freeze({
    read(kind: RepairBackupKind) {
      const name = leaf(kind);
      return run(async () => {
        const parent = await parentFor(false);
        return parent ? readLeaf(parent, name, false) : undefined;
      });
    },
    ensure(kind: RepairBackupKind, bytes: Uint8Array) {
      const name = leaf(kind);
      if (bytes.byteLength > maxBytes) throw recoveryScopeUnavailable();
      const snapshot = Buffer.from(bytes);
      return run(() => ensure(name, snapshot));
    },
  });
  const dispose = async () => {
    active = false;
    const running = pending;
    await running?.catch(() => undefined);
    const closed = await Promise.allSettled(opened.map((directory) => directory.close()));
    if (running || closed.some((result) => result.status === "rejected"))
      throw recoveryScopeUnavailable();
  };
  try {
    const result = await work(backups);
    for (const [name, entry] of verifiedLeaves) {
      const current = await openLeaf(entry.parent, name);
      await current?.pinned.close();
    }
    await dispose();
    return result;
  } catch (error) {
    await dispose().catch(() => undefined);
    throw error;
  }
}
