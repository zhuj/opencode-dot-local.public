import type { MaterializationManifest } from "./types.ts";
export declare const outputName: (value: string) => boolean;
/** The previous manifest is untrusted; no path from it reaches the filesystem unchecked. */
export declare function parseManifest(raw: string): MaterializationManifest;
