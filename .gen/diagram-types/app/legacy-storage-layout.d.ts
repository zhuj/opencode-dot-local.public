import { ConfinedFilesystem } from "../lib/vault/confined-filesystem.ts";
/** Inspect retired routes; only the documented memory adapter may be relocated. */
export declare function detectV2Sources(files: ConfinedFilesystem): Promise<boolean>;
export declare function hasV2Sources(projectRoot: string): Promise<boolean>;
