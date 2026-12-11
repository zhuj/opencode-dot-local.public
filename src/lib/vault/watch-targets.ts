import * as fs from "node:fs/promises";
import path from "node:path";
import { FrameworkError } from "../errors.ts";
import { AllowedPathPolicy } from "./allowed-path.ts";
import { ConfinedFilesystem } from "./confined-filesystem.ts";

export interface AuthorizedWatchTarget {
  readonly physical: string;
  readonly logical: string;
  readonly directory: boolean;
}

/** Watch canonical targets explicitly; the native watcher never follows arbitrary links. */
export async function authorizedWatchTargets(
  root: string,
  allowedRoots: readonly string[],
  ignored: (relative: string) => boolean,
  onIssue: (error: unknown) => void,
): Promise<AuthorizedWatchTarget[]> {
  const policy = await AllowedPathPolicy.create(allowedRoots);
  const physicalRoot = await policy.resolve(root);
  const files = new ConfinedFilesystem(root, { readOnly: true, allowedSymlinkRoots: allowedRoots });
  const targets: AuthorizedWatchTarget[] = [
    { physical: physicalRoot, logical: "", directory: true },
  ];
  const visit = async (logical: string, ancestors: ReadonlySet<string>): Promise<void> => {
    const physical = await policy.resolve(path.join(root, logical));
    const identity = await fs.stat(physical);
    const identityKey = `${identity.dev}:${identity.ino}`;
    if (ancestors.has(identityKey)) {
      onIssue(new FrameworkError("PATH", "A storage symlink forms a directory cycle."));
      return;
    }
    const nextAncestors = new Set([...ancestors, identityKey]);
    const entries = await files.readDirectory(logical);
    if ((await policy.resolve(path.join(root, logical))) !== physical)
      throw new FrameworkError("PATH", "The watched storage directory changed during discovery.");
    for (const entry of entries) {
      const relative = logical ? `${logical}/${entry.name}` : entry.name;
      if (ignored(relative)) continue;
      try {
        if (entry.isSymbolicLink()) {
          const target = await policy.resolve(path.join(root, relative));
          const info = await fs.lstat(target);
          if (info.isDirectory() && nextAncestors.has(`${info.dev}:${info.ino}`)) {
            onIssue(new FrameworkError("PATH", "A storage symlink forms a directory cycle."));
            continue;
          }
          if (info.isDirectory() || info.isFile()) {
            targets.push({ physical: target, logical: relative, directory: info.isDirectory() });
            if (info.isDirectory()) await visit(relative, nextAncestors);
          }
        } else if (entry.isDirectory()) await visit(relative, nextAncestors);
      } catch (error) {
        onIssue(error);
      }
    }
  };
  try {
    await files.initialize();
    await visit("", new Set());
    return targets;
  } finally {
    await files.close();
  }
}
