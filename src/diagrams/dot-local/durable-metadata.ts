import { type BigIntStats, constants } from "node:fs";
import { open, opendir, unlink } from "node:fs/promises";
import { FrameworkError } from "../../lib/errors.ts";
import { type ConfinedDirectory, errorCode } from "../../lib/vault/confined-directory.ts";
import { optionalStat, requireVaultCustody, sameEntry } from "../../lib/vault/owner-binding.ts";
import { mountIdentity, verifyRecoveryName } from "../../lib/vault/recovery-descriptors.ts";
import { DomainError } from "../contracts.js";
import { openModelDirectory } from "./mount-paths.js";

export const metadataRecordInvalid = () =>
  new DomainError(
    "SOURCE_RECOVERY_CORRUPT",
    "The diagram recovery journal is invalid or cannot be verified and was retained.",
    [],
    409,
  );

/** Losing sync confirmation must not look like a pre-publication failure. */
async function syncMetadata(work: () => Promise<void>): Promise<void> {
  try {
    await work();
  } catch (error) {
    throw new FrameworkError(
      "PUBLISH_UNCONFIRMED",
      "The diagram recovery metadata is visible but its durability could not be confirmed.",
      {},
      { cause: error },
    );
  }
}

type TemporaryName = string | RegExp;

export interface PinnedDiagramRecord {
  readonly contents: string;
  readonly identity: BigIntStats;
  verify(temporary?: TemporaryName): Promise<void>;
  confirm(temporary?: TemporaryName): Promise<void>;
  remove(temporary?: TemporaryName): Promise<void>;
}

export interface DiagramMetadataDirectory {
  readonly directory: ConfinedDirectory;
  verify(): Promise<void>;
  withRecord<T>(
    name: string,
    maxBytes: number,
    work: (record: PinnedDiagramRecord | undefined) => Promise<T>,
  ): Promise<T>;
  confirmAbsent(name: string): Promise<void>;
}

/** The caller holds the protocol lease; this pins names from its admitted root to the record. */
export async function withDiagramMetadata<T>(
  root: string,
  parts: readonly string[],
  work: (metadata: DiagramMetadataDirectory) => Promise<T>,
  options: {
    readonly directory?: ConfinedDirectory;
    readonly verify?: () => Promise<void>;
    readonly verifyCleanup?: () => Promise<void>;
    readonly allowEffectiveGroupWrite?: boolean;
    /** The outer artifact parent is pinned for ancestry sync, not an authority directory. */
    readonly anchorOnlyParent?: boolean;
    readonly invalid?: () => Error;
    readonly tooLarge?: () => Error;
  } = {},
): Promise<T> {
  const uid = await requireVaultCustody();
  const invalid = options.invalid ?? metadataRecordInvalid;
  const gid = process.getegid?.();
  const custody = (entry: BigIntStats) => {
    // Legacy diagram workspaces may have been initialized under a collaborative umask.
    const mode =
      options.allowEffectiveGroupWrite && gid !== undefined && entry.gid === BigInt(gid)
        ? 0o002n
        : 0o022n;
    return entry.uid === uid && (entry.mode & mode) === 0n;
  };
  const chain: ConfinedDirectory[] = [];
  try {
    let directory = await openModelDirectory(root);
    chain.push(directory);
    const mount = await mountIdentity(directory.handle);
    for (const part of parts) {
      directory = await directory.open(part);
      chain.push(directory);
    }
    const verify = async (cleanup = false) => {
      await (cleanup ? (options.verifyCleanup ?? options.verify) : options.verify)?.();
      for (const parent of chain) {
        await parent.verify();
        const named = await verifyRecoveryName(parent.handle, parent.absolute, mount);
        const anchorOnly = options.anchorOnlyParent && parent === chain[0] && parent !== directory;
        if (!parent.descriptors || !named.isDirectory() || (!anchorOnly && !custody(named)))
          throw invalid();
      }
      if (options.directory) {
        await options.directory.verify();
        if (
          options.directory.absolute !== directory.absolute ||
          !sameEntry(
            await options.directory.handle.stat({ bigint: true }),
            await directory.handle.stat({ bigint: true }),
          ) ||
          (await mountIdentity(options.directory.handle)) !== mount
        )
          throw invalid();
      }
    };
    const syncChain = async (cleanup = false) => {
      for (const parent of [...chain].reverse()) {
        await verify(cleanup);
        await syncMetadata(() => parent.sync());
      }
    };
    const confirmAbsent = async (name: string, cleanup = false) => {
      const requireAbsent = async () => {
        await verify(cleanup);
        if (await optionalStat(directory.child(name))) throw invalid();
      };
      await requireAbsent();
      await syncChain(cleanup);
      await requireAbsent();
    };
    await verify();
    return await work({
      directory,
      verify,
      confirmAbsent,
      async withRecord(name, maxBytes, use) {
        await verify();
        const filename = directory.child(name);
        const admitted = await optionalStat(filename);
        if (!admitted) return use(undefined);
        const trusted = (stat: BigIntStats) =>
          stat.isFile() && custody(stat) && (stat.nlink === 1n || stat.nlink === 2n);
        if (!trusted(admitted)) throw invalid();
        if (admitted.size > BigInt(maxBytes)) throw (options.tooLarge ?? invalid)();
        const file = await open(
          filename,
          constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
        );
        try {
          let identity = await file.stat({ bigint: true });
          const sameRevision = (stat: BigIntStats) =>
            trusted(stat) &&
            sameEntry(identity, stat) &&
            identity.size === stat.size &&
            identity.mtimeNs === stat.mtimeNs &&
            identity.ctimeNs === stat.ctimeNs &&
            identity.nlink === stat.nlink;
          if (!sameRevision(admitted)) throw invalid();
          const size = Number(identity.size);
          const bytes = Buffer.alloc(size);
          for (let offset = 0; offset < size; ) {
            const { bytesRead } = await file.read(bytes, offset, size - offset, offset);
            if (bytesRead === 0) throw invalid();
            offset += bytesRead;
          }
          const contents = bytes.toString("utf8");
          if (!Buffer.from(contents).equals(bytes)) throw invalid();
          const verifyRecord = async () => {
            await verify();
            if (!sameRevision(await verifyRecoveryName(file, filename, mount))) throw invalid();
          };
          const alias = async (temporary?: TemporaryName): Promise<string | undefined> => {
            if (identity.nlink === 1n) return;
            if (!temporary) throw invalid();
            const matches = async (candidate: string) => {
              if (name === candidate) return false;
              const entry = await optionalStat(directory.child(candidate));
              if (!entry || !sameEntry(identity, entry)) return false;
              return sameRevision(
                await verifyRecoveryName(file, directory.child(candidate), mount),
              );
            };
            if (typeof temporary === "string") {
              if (await matches(temporary)) return temporary;
            } else {
              let visited = 0;
              const entries = await opendir(directory.anchor);
              for await (const entry of entries) {
                if (++visited > 4096) throw invalid();
                if (temporary.test(entry.name) && (await matches(entry.name))) return entry.name;
              }
            }
            throw invalid();
          };
          const verifyNames = async (temporary?: TemporaryName) => {
            await verifyRecord();
            // The verified one-link record has no sibling to resolve or recheck.
            if (identity.nlink === 1n) return;
            const sibling = await alias(temporary);
            await verifyRecord();
            return sibling;
          };
          await verifyRecord();
          return await use({
            contents,
            identity,
            async verify(temporary) {
              await verifyNames(temporary);
            },
            async confirm(temporary) {
              await verifyNames(temporary);
              await syncMetadata(() => file.sync());
              await verifyNames(temporary);
              await syncChain();
              await verifyNames(temporary);
            },
            async remove(temporary) {
              const sibling = await verifyNames(temporary);
              if (sibling) {
                if ((await alias(temporary)) !== sibling) throw invalid();
                await unlink(directory.child(sibling));
                const current = await verifyRecoveryName(file, filename, mount);
                if (
                  !trusted(current) ||
                  current.nlink !== 1n ||
                  current.size !== identity.size ||
                  current.mtimeNs !== identity.mtimeNs
                )
                  throw invalid();
                identity = current;
              }
              await verifyRecord();
              await unlink(filename);
              await confirmAbsent(name, true);
            },
          });
        } finally {
          await file.close();
        }
      },
    });
  } catch (error) {
    if (["ELOOP", "ENOTDIR"].includes(errorCode(error) ?? "")) throw invalid();
    throw error;
  } finally {
    for (const directory of chain.reverse()) await directory.close();
  }
}
