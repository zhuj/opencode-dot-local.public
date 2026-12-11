import * as fs from "node:fs/promises";
import path from "node:path";
import { FrameworkError } from "./errors.ts";
import { AllowedPathPolicy } from "./vault/allowed-path.ts";
import { ConfinedDirectory } from "./vault/confined-directory.ts";
import { ConfinedFilesystem } from "./vault/confined-filesystem.ts";
import { resolveProspectiveAllowedPath } from "./vault/prospective-path.ts";

const collision = (): never => {
  throw new FrameworkError(
    "CONFIG",
    "A configured database or its SQLite sidecars overlap an authoritative Markdown source.",
  );
};
const missing = (error: unknown): boolean => (error as NodeJS.ErrnoException).code === "ENOENT";

/** Metadata-only admission before opening a database; never reads or creates a source file. */
export async function assertDatabaseSourcesDisjoint(
  sourceRoot: string,
  databasePaths: readonly string[],
  allowedRoots: readonly string[],
  sourceDirectories: readonly string[] = [""],
): Promise<void> {
  const candidates = new Set(
    databasePaths
      .filter((file) => file !== ":memory:")
      .flatMap((file) =>
        ["", "-wal", "-shm", "-journal"].map((suffix) => path.resolve(`${file}${suffix}`)),
      ),
  );
  if (candidates.size === 0) return;
  const identities = new Set<string>();
  for (const file of candidates) {
    try {
      const stat = await fs.lstat(file);
      if (stat.isFile()) identities.add(`${stat.dev}:${stat.ino}`);
    } catch (error) {
      if (!missing(error)) throw error;
    }
  }
  const policy = await AllowedPathPolicy.create(allowedRoots);
  const files = new ConfinedFilesystem(sourceRoot, {
    readOnly: true,
    allowedSymlinkRoots: allowedRoots,
  });
  const visited = new Set<string>();
  const inspectFile = async (
    directory: ConfinedDirectory,
    name: string,
    isLink: boolean,
  ): Promise<void> => {
    let target: string;
    try {
      target = await policy.resolve(directory.logicalChild(name), { allowMissing: true });
    } catch {
      if (!isLink) return;
      // Missing directory links can become live aliases when SQLite creates
      // its parent. Resolve only prospective metadata, without opening data.
      try {
        const link = await fs.readlink(directory.child(name));
        target = await resolveProspectiveAllowedPath(
          path.isAbsolute(link) ? link : `${directory.absolute}${path.sep}${link}`,
          allowedRoots,
        );
      } catch {
        return;
      }
    }
    if (candidates.has(target)) collision();
    if (identities.size) {
      try {
        const stat = await fs.lstat(target);
        if (stat.isFile() && identities.has(`${stat.dev}:${stat.ino}`)) collision();
      } catch (error) {
        if (!missing(error)) throw error;
      }
    }
    await directory.verify();
  };
  const walk = async (directory: ConfinedDirectory): Promise<void> => {
    const identity = await directory.handle.stat();
    const key = `${identity.dev}:${identity.ino}`;
    if (visited.has(key)) return;
    visited.add(key);
    await directory.verify();
    const entries = await fs.readdir(directory.anchor, { withFileTypes: true });
    await directory.verify();
    for (const entry of entries) {
      if (entry.name.startsWith(".")) continue;
      if (entry.name.toLowerCase().endsWith(".md") && (entry.isFile() || entry.isSymbolicLink()))
        await inspectFile(directory, entry.name, entry.isSymbolicLink());
      if (!entry.isDirectory() && !entry.isSymbolicLink()) continue;
      let child: ConfinedDirectory;
      try {
        child = await directory.open(entry.name);
      } catch (error) {
        // Invalid/unrelated links remain source-scan diagnostics; they do not
        // acquire source authority merely because startup inspects metadata.
        if (entry.isSymbolicLink() || missing(error)) continue;
        throw error;
      }
      try {
        await walk(child);
      } finally {
        await child.close();
      }
    }
    await directory.verify();
  };
  try {
    try {
      await files.initialize();
    } catch (error) {
      if (missing(error)) return;
      throw error;
    }
    for (const relative of sourceDirectories) {
      let directory: ConfinedDirectory;
      try {
        const absolute = await files.ensureDirectory(relative, false);
        directory = await ConfinedDirectory.openAbsolute(
          absolute,
          files.confinement === "descriptor",
          policy,
          path.join(sourceRoot, relative),
        );
      } catch (error) {
        if (missing(error)) continue;
        throw error;
      }
      try {
        await walk(directory);
      } finally {
        await directory.close();
      }
    }
  } finally {
    await files.close();
  }
}
