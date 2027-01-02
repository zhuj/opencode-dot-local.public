import { constants, type Stats } from "node:fs";
import * as fs from "node:fs/promises";
import path from "node:path";
import { FrameworkError } from "../errors.ts";
import type { AllowedPathPolicy } from "./allowed-path.ts";
import { assertUtf8Text } from "./utf8.ts";

export const errorCode = (error: unknown): string | undefined =>
  (error as NodeJS.ErrnoException | undefined)?.code;

export function pathComponents(relative: string, allowRoot = false): string[] {
  assertUtf8Text(relative);
  if (relative === "" && allowRoot) return [];
  const parts = relative.split("/");
  if (
    !relative ||
    path.isAbsolute(relative) ||
    /^[a-z]:/i.test(relative) ||
    parts.some((part) => !part || part === "." || part === ".." || /[\\\0]/.test(part))
  )
    throw new FrameworkError("PATH", "Vault paths must be nonempty, confined relative paths.");
  return parts;
}

export function sameIdentity(left: Stats, right: Stats): boolean {
  return left.dev === right.dev && left.ino === right.ino;
}

export class ConfinedDirectory {
  constructor(
    readonly absolute: string,
    readonly handle: fs.FileHandle,
    readonly descriptors: boolean,
    readonly policy?: AllowedPathPolicy,
    readonly logicalPath: string = absolute,
    private readonly verifyBinding?: () => Promise<void>,
    readonly followSymlinks = policy !== undefined,
  ) {}

  static async openAbsolute(
    absolute: string,
    descriptors: boolean,
    policy?: AllowedPathPolicy,
    logicalPath = absolute,
    verifyBinding?: () => Promise<void>,
    followSymlinks = policy !== undefined,
  ): Promise<ConfinedDirectory> {
    const before = await fs.lstat(absolute);
    if (!before.isDirectory() || before.isSymbolicLink())
      throw new FrameworkError("PATH", "Vault path must resolve to a directory.");
    const handle = await fs.open(
      absolute,
      constants.O_RDONLY | (constants.O_DIRECTORY ?? 0) | (constants.O_NOFOLLOW ?? 0),
    );
    const directory = new ConfinedDirectory(
      absolute,
      handle,
      descriptors,
      policy,
      logicalPath,
      verifyBinding,
      followSymlinks,
    );
    try {
      if (!sameIdentity(before, await handle.stat()))
        throw new FrameworkError("PATH", "Vault directory changed while it was opened.");
      await directory.verify();
      return directory;
    } catch (error) {
      await handle.close();
      throw error;
    }
  }

  get anchor(): string {
    return this.descriptors ? `/proc/self/fd/${this.handle.fd}` : this.absolute;
  }

  child(name: string): string {
    if (pathComponents(name).length !== 1)
      throw new FrameworkError("PATH", "Expected one vault path component.");
    return path.join(this.anchor, name);
  }

  logicalChild(name: string): string {
    if (pathComponents(name).length !== 1)
      throw new FrameworkError("PATH", "Expected one vault path component.");
    return path.join(this.logicalPath, name);
  }

  async verify(): Promise<void> {
    const actual = await fs.lstat(this.absolute);
    if (!actual.isDirectory() || !sameIdentity(actual, await this.handle.stat()))
      throw new FrameworkError("PATH", "Vault directory identity changed.");
    if (this.policy && (await this.policy.resolve(this.logicalPath)) !== this.absolute)
      throw new FrameworkError("PATH", "Vault directory symlink target changed.");
    await this.verifyBinding?.();
  }

  async open(
    name: string,
    create = false,
    beforeCreate?: () => Promise<void>,
  ): Promise<ConfinedDirectory> {
    await this.verify();
    const candidate = this.child(name);
    if (create) {
      if (beforeCreate) await beforeCreate();
      try {
        await fs.mkdir(candidate, beforeCreate ? { mode: 0o700 } : undefined);
        await this.sync();
      } catch (error) {
        if (errorCode(error) !== "EEXIST") throw error;
      }
    }
    let before = await fs.lstat(candidate);
    let absolute = path.join(this.absolute, name);
    let openedPath = candidate;
    const logical = this.logicalChild(name);
    if (before.isSymbolicLink()) {
      if (!this.policy || !this.followSymlinks)
        throw new FrameworkError("PATH", "Vault directories must be real directories.");
      absolute = await this.policy.resolve(logical);
      if ((await this.policy.resolve(candidate)) !== absolute)
        throw new FrameworkError("PATH", "Vault directory symlink changed while resolving.");
      before = await fs.lstat(absolute);
      openedPath = absolute;
    }
    if (!before.isDirectory())
      throw new FrameworkError("PATH", "Vault directories must be real directories.");
    const handle = await fs.open(
      openedPath,
      constants.O_RDONLY | (constants.O_DIRECTORY ?? 0) | (constants.O_NOFOLLOW ?? 0),
    );
    try {
      const opened = await handle.stat();
      if (!opened.isDirectory() || !sameIdentity(before, opened))
        throw new FrameworkError("PATH", "Vault directory changed while it was opened.");
      const child = new ConfinedDirectory(
        absolute,
        handle,
        this.descriptors,
        this.policy,
        logical,
        this.verifyBinding,
        this.followSymlinks,
      );
      await this.verify();
      await child.verify();
      return child;
    } catch (error) {
      await handle.close();
      throw error;
    }
  }

  async sync(): Promise<void> {
    try {
      await this.handle.sync();
    } catch (error) {
      // Some portable filesystems cannot fsync directories; Linux descriptor confinement requires it.
      if (
        this.descriptors ||
        !["EINVAL", "ENOTSUP", "EISDIR", "EBADF", "EPERM"].includes(errorCode(error) ?? "")
      )
        throw error;
    }
  }

  close(): Promise<void> {
    return this.handle.close();
  }
}
