import { ConfinedFilesystem, type ConfinedFilesystemOptions } from "./lib/vault/confined-filesystem.ts";
/** Storage links may relocate project data into the current user's home. */
export declare function storageSymlinkRoots(projectRoot: string): readonly string[];
/** The application owns this policy; generic vault callers retain strict defaults. */
export declare function storageFilesystemOptions(projectRoot: string): Pick<ConfinedFilesystemOptions, "allowedSymlinkRoots">;
/** Admit the project state root, but do not follow links to children of that root. */
export declare function projectStateFilesystem(projectRoot: string): ConfinedFilesystem;
export declare function isProjectPath(projectRoot: string, filename: string): boolean;
