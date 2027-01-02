import { createHash, randomUUID } from "node:crypto";
import { constants } from "node:fs";
import * as fs from "node:fs/promises";
import { FrameworkError } from "../errors.ts";
import { checksum } from "./checksums.ts";
import { type ConfinedDirectory, errorCode, sameIdentity } from "./confined-directory.ts";

export interface OwnedStagePublishOutcome {
  /** The destination was published and stage cleanup + parent sync confirmed. */
  durable: boolean;
  /** Post-publication failure (cleanup/sync) when durable is false. */
  error?: unknown;
}

export class OwnedStage {
  readonly checksum: string;
  private published = false;
  private attempted = false;
  private publicationResult: Promise<OwnedStagePublishOutcome> | undefined;
  private cleanupResult: Promise<void> | undefined;

  private constructor(
    readonly path: string,
    private readonly name: string,
    private readonly handle: fs.FileHandle,
    private readonly parent: ConfinedDirectory,
    private readonly release: () => void,
    payload: string | Uint8Array,
    private readonly destinationName?: string,
    private readonly verifyDestination?: () => Promise<void>,
    private readonly verifyMutation?: () => Promise<void>,
    private readonly notePublication?: () => void,
    private readonly runPublication?: (
      work: () => Promise<OwnedStagePublishOutcome>,
    ) => Promise<OwnedStagePublishOutcome>,
    private readonly verifyStageEntry?: (name: string) => Promise<void>,
  ) {
    this.checksum = checksum(payload);
    this.byteLength =
      typeof payload === "string" ? Buffer.byteLength(payload, "utf8") : payload.byteLength;
  }

  private readonly byteLength: number;

  static async create(
    destination: string,
    payload: string | Uint8Array,
    parent: ConfinedDirectory,
    release: () => void,
    target?: {
      readonly name: string;
      readonly verify: () => Promise<void>;
      readonly verifyMutation?: () => Promise<void>;
      readonly verifyStageEntry?: (name: string) => Promise<void>;
      readonly notePublication?: () => void;
      readonly runPublication?: (
        work: () => Promise<OwnedStagePublishOutcome>,
      ) => Promise<OwnedStagePublishOutcome>;
    },
  ): Promise<OwnedStage> {
    const ownedPayload = typeof payload === "string" ? payload : Buffer.from(payload);
    const name = `.vault-stage-${randomUUID()}.tmp`;
    let handle: fs.FileHandle | undefined;
    try {
      await parent.verify();
      await target?.verify();
      await target?.verifyStageEntry?.(name);
      handle = await fs.open(
        parent.child(name),
        constants.O_RDWR | constants.O_CREAT | constants.O_EXCL | (constants.O_NOFOLLOW ?? 0),
        0o600,
      );
      const stage = new OwnedStage(
        destination,
        name,
        handle,
        parent,
        release,
        ownedPayload,
        target?.name,
        target?.verify,
        target?.verifyMutation,
        target?.notePublication,
        target?.runPublication,
        target?.verifyStageEntry,
      );
      try {
        await target?.verifyStageEntry?.(name);
        if (typeof ownedPayload === "string") await handle.writeFile(ownedPayload, "utf8");
        else await handle.writeFile(ownedPayload);
        await handle.sync();
        return stage;
      } catch (error) {
        await stage.cleanup();
        throw error;
      }
    } catch (error) {
      if (!handle) {
        try {
          await parent.close();
        } finally {
          release();
        }
      }
      throw error;
    }
  }

  private assertOpen(): void {
    if (this.cleanupResult || this.published || this.attempted)
      throw new FrameworkError("STAGE", "Vault stage has already been consumed or closed.");
  }

  private async verifyPayload(): Promise<void> {
    if ((await this.handle.stat()).size !== this.byteLength)
      throw new FrameworkError("STAGE", "Vault stage payload changed.");
    const hash = createHash("sha256");
    const buffer = Buffer.alloc(64 * 1024);
    let offset = 0;
    while (offset < this.byteLength) {
      const { bytesRead } = await this.handle.read(
        buffer,
        0,
        Math.min(buffer.length, this.byteLength - offset),
        offset,
      );
      if (!bytesRead) throw new FrameworkError("STAGE", "Vault stage payload changed.");
      hash.update(buffer.subarray(0, bytesRead));
      offset += bytesRead;
    }
    if (hash.digest("hex") !== this.checksum)
      throw new FrameworkError("STAGE", "Vault stage payload changed.");
  }

  publish(createOnly: boolean, mode?: number): Promise<OwnedStagePublishOutcome> {
    try {
      this.assertOpen();
    } catch (error) {
      return Promise.reject(error);
    }
    this.attempted = true;
    const work = () => this.publishOnce(createOnly, mode);
    this.publicationResult = this.runPublication ? this.runPublication(work) : work();
    return this.publicationResult;
  }

  /** Identity of the installed inode, while the original stage descriptor is still held. */
  async publishedIdentity(): Promise<{ readonly dev: bigint; readonly ino: bigint }> {
    if (!this.published || this.cleanupResult)
      throw new FrameworkError("STAGE", "No retained publication identity is available.");
    const { dev, ino } = await this.handle.stat({ bigint: true });
    return { dev, ino };
  }

  /** Reject a changed logical destination before reading its checksum or publishing. */
  async verifyTarget(): Promise<void> {
    await this.verifyMutation?.();
    await this.parent.verify();
    await this.verifyDestination?.();
  }

  private async publishOnce(createOnly: boolean, mode?: number): Promise<OwnedStagePublishOutcome> {
    await this.verifyTarget();
    const name = this.destinationName ?? this.path.split("/").at(-1);
    if (!name) throw new FrameworkError("PATH", "Missing vault destination name.");
    const temporary = this.parent.child(this.name);
    const target = this.parent.child(name);
    const owned = await this.handle.stat();
    const named = await fs.lstat(temporary);
    if (!owned.isFile() || !named.isFile() || !sameIdentity(owned, named))
      throw new FrameworkError("STAGE", "Vault stage identity changed before publication.");
    await this.verifyPayload();
    await this.verifyTarget();
    if (mode !== undefined) await this.handle.chmod(mode & 0o777);
    await this.handle.sync();
    await this.verifyTarget();
    if (createOnly) {
      // A hard link reserves a new destination without overwriting a concurrent creator.
      await fs.link(temporary, target);
    } else {
      await fs.rename(temporary, target);
    }
    this.notePublication?.();
    const published = await fs.lstat(target);
    if (!published.isFile() || !sameIdentity(owned, published))
      throw new FrameworkError("STAGE", "Vault publication identity changed.");
    this.published = true;
    // Destination bytes are live from here on. Cleanup/sync failures are
    // reported as an unconfirmed-durability outcome instead of rejecting
    // the whole publish, so callers can distinguish "never saved" from
    // "saved, but durability unconfirmed — reconcile before retrying".
    let durable = true;
    let failure: unknown;
    if (createOnly) {
      try {
        await this.removeOwnedName();
      } catch (error) {
        durable = false;
        failure ??= error;
      }
    }
    try {
      await this.parent.sync();
    } catch (error) {
      durable = false;
      failure ??= error;
    }
    return failure === undefined ? { durable } : { durable, error: failure };
  }

  private async removeOwnedName(): Promise<void> {
    if (!this.parent.descriptors) {
      try {
        await this.parent.verify();
      } catch (error) {
        if (error instanceof FrameworkError || errorCode(error) === "ENOENT") return;
        throw error;
      }
    }
    try {
      const named = await fs.lstat(this.parent.child(this.name));
      if (!sameIdentity(named, await this.handle.stat())) return;
      if (this.verifyStageEntry) {
        await this.verifyStageEntry(this.name);
        if (!sameIdentity(await fs.lstat(this.parent.child(this.name)), await this.handle.stat()))
          return;
      }
      await fs.unlink(this.parent.child(this.name));
    } catch (error) {
      if (errorCode(error) !== "ENOENT") throw error;
    }
  }

  cleanup(): Promise<void> {
    this.cleanupResult ??= this.dispose();
    return this.cleanupResult;
  }

  private async dispose(): Promise<void> {
    await this.publicationResult?.catch(() => undefined);
    try {
      // A replaced temporary name belongs to its new owner and must survive our cleanup.
      await this.removeOwnedName();
    } finally {
      try {
        await this.handle.close();
      } finally {
        try {
          await this.parent.close();
        } finally {
          this.release();
        }
      }
    }
  }
}
