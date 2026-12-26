import { constants } from "node:fs";
import * as fs from "node:fs/promises";
import path from "node:path";
import { AllowedPathPolicy } from "../vault/allowed-path.ts";
import { ConfinedDirectory } from "../vault/confined-directory.ts";
import { checkSignal, reject, sameIdentity, utf8Path } from "./safety.ts";

/** Descriptor mode anchors traversal to owned handles. Portable mode detects
 * identity changes but cannot eliminate hostile concurrent ancestor replacement. */
export class RecoveryDirectory {
  constructor(
    readonly absolute: string,
    readonly handle: fs.FileHandle,
    readonly confinement: "descriptor" | "portable-checked",
    private readonly confined?: ConfinedDirectory,
    private readonly ancestors: readonly string[] = [],
  ) {}
  get policy(): AllowedPathPolicy | undefined {
    return this.confined?.policy;
  }
  get logicalPath(): string {
    return this.confined?.logicalPath ?? this.absolute;
  }
  get anchor(): string {
    return this.confinement === "descriptor" ? `/proc/self/fd/${this.handle.fd}` : this.absolute;
  }
  async verify(): Promise<void> {
    if (this.confined) return this.confined.verify();
    if (this.confinement === "descriptor") return;
    const actual = await fs.lstat(this.absolute, { bigint: true });
    if (!actual.isDirectory() || !sameIdentity(actual, await this.handle.stat({ bigint: true })))
      reject("PATH_CHANGED", "Directory identity changed during recovery.");
  }
  async open(parts: readonly string[], signal?: AbortSignal): Promise<RecoveryDirectory> {
    if (this.confined) return this.openAuthorized(parts, signal);
    checkSignal(signal);
    await this.verify();
    const handle = await fs.open(this.anchor, constants.O_RDONLY | constants.O_DIRECTORY);
    let current = new RecoveryDirectory(this.absolute, handle, this.confinement);
    try {
      if (
        !sameIdentity(await handle.stat({ bigint: true }), await this.handle.stat({ bigint: true }))
      )
        reject("PATH_CHANGED", "Directory identity changed during recovery.");
      for (const part of parts) {
        checkSignal(signal);
        await current.verify();
        const candidate = path.join(current.anchor, part);
        const before = await fs.lstat(candidate, { bigint: true });
        if (!before.isDirectory() || before.isSymbolicLink())
          reject("UNSAFE_PATH", "Descendant directories must not be symlinks or special files.");
        const child = await fs.open(
          candidate,
          constants.O_RDONLY | (constants.O_DIRECTORY ?? 0) | (constants.O_NOFOLLOW ?? 0),
        );
        try {
          const after = await child.stat({ bigint: true });
          if (!after.isDirectory() || !sameIdentity(before, after))
            reject("PATH_CHANGED", "Directory identity changed while opening it.");
        } catch (error) {
          await child.close();
          throw error;
        }
        const previous = current;
        current = new RecoveryDirectory(path.join(current.absolute, part), child, this.confinement);
        await previous.handle.close();
      }
      await current.verify();
      checkSignal(signal);
      return current;
    } catch (error) {
      await current.handle.close();
      throw error;
    }
  }

  private async openAuthorized(
    parts: readonly string[],
    signal?: AbortSignal,
  ): Promise<RecoveryDirectory> {
    checkSignal(signal);
    await this.verify();
    let current = await ConfinedDirectory.openAbsolute(
      this.absolute,
      this.confinement === "descriptor",
      this.policy,
      this.logicalPath,
      () => this.verify(),
    );
    const ancestors = [...this.ancestors];
    try {
      for (const part of parts) {
        checkSignal(signal);
        const child = await current.open(part);
        if (child.absolute === current.absolute || ancestors.includes(child.absolute)) {
          await child.close();
          reject("SYMLINK_CYCLE", "A storage link forms a directory cycle.");
        }
        ancestors.push(current.absolute);
        await current.close();
        current = child;
      }
      checkSignal(signal);
      return new RecoveryDirectory(
        current.absolute,
        current.handle,
        this.confinement,
        current,
        ancestors,
      );
    } catch (error) {
      await current.close();
      throw error;
    }
  }

  async resolveChild(name: string): Promise<string> {
    if (!this.policy) return path.join(this.anchor, name);
    await this.verify();
    const logical = path.join(this.logicalPath, name);
    const target = await this.policy.resolve(logical);
    if ((await this.policy.resolve(path.join(this.anchor, name))) !== target)
      reject("PATH_CHANGED", "Storage link routing changed during inspection.");
    if (target === this.absolute || this.ancestors.includes(target))
      reject("SYMLINK_CYCLE", "A storage link forms a directory cycle.");
    return target;
  }

  async fileTarget(
    name: string,
  ): Promise<{ readonly path: string; verify(): Promise<void>; close(): Promise<void> }> {
    const candidate = path.join(this.anchor, name);
    if (!this.policy || !(await fs.lstat(candidate)).isSymbolicLink())
      return { path: candidate, verify: () => this.verify(), close: async () => {} };
    const target = await this.resolveChild(name);
    const parent = await ConfinedDirectory.openAbsolute(
      path.dirname(target),
      this.confinement === "descriptor",
      this.policy,
      path.dirname(target),
      async () => {
        if ((await this.resolveChild(name)) !== target)
          reject("PATH_CHANGED", "Storage link routing changed during recovery.");
      },
    );
    return {
      path: parent.child(path.basename(target)),
      verify: () => parent.verify(),
      close: () => parent.close(),
    };
  }
}

export async function openDirectory(
  root: string,
  mode: "auto" | "descriptor" | "portable",
  allowedSymlinkRoots?: readonly string[],
): Promise<RecoveryDirectory> {
  utf8Path(root);
  const policy =
    allowedSymlinkRoots === undefined
      ? undefined
      : await AllowedPathPolicy.create(allowedSymlinkRoots);
  const absolute = policy ? await policy.resolve(root) : await fs.realpath(root);
  let descriptor = false;
  if (mode !== "portable" && process.platform === "linux" && constants.O_NOFOLLOW) {
    try {
      descriptor = (await fs.statfs("/proc/self/fd")).type === 0x9fa0;
    } catch {
      descriptor = false;
    }
  }
  if (mode === "descriptor" && !descriptor)
    reject("UNSUPPORTED", "Descriptor confinement requires Linux procfs.");
  if (policy) {
    const confined = await ConfinedDirectory.openAbsolute(
      absolute,
      descriptor,
      policy,
      path.resolve(root),
    );
    return new RecoveryDirectory(
      absolute,
      confined.handle,
      descriptor ? "descriptor" : "portable-checked",
      confined,
    );
  }
  const before = await fs.lstat(absolute, { bigint: true });
  if (!before.isDirectory() || before.isSymbolicLink())
    reject("ROOT_TYPE", "The existing selected root must be a directory.");
  const handle = await fs.open(
    absolute,
    constants.O_RDONLY | (constants.O_DIRECTORY ?? 0) | (constants.O_NOFOLLOW ?? 0),
  );
  try {
    const after = await handle.stat({ bigint: true });
    if (!after.isDirectory() || !sameIdentity(before, after))
      reject("PATH_CHANGED", "Root identity changed while opening it.");
    return new RecoveryDirectory(absolute, handle, descriptor ? "descriptor" : "portable-checked");
  } catch (error) {
    await handle.close();
    throw error;
  }
}
