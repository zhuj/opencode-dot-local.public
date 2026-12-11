import { homedir } from "node:os";
import path from "node:path";
import type { ConfinedFilesystemOptions } from "./lib/vault/confined-filesystem.ts";

/** Storage links may relocate project data into the current user's home. */
export function storageSymlinkRoots(projectRoot: string): readonly string[] {
  return [...new Set([path.resolve(projectRoot), path.resolve(homedir())])];
}

/** The application owns this policy; generic vault callers retain strict defaults. */
export function storageFilesystemOptions(
  projectRoot: string,
): Pick<ConfinedFilesystemOptions, "allowedSymlinkRoots"> {
  return { allowedSymlinkRoots: storageSymlinkRoots(projectRoot) };
}

export function isProjectPath(projectRoot: string, filename: string): boolean {
  const relative = path.relative(path.resolve(projectRoot), path.resolve(projectRoot, filename));
  return (
    relative === "" ||
    (relative !== ".." && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative))
  );
}
