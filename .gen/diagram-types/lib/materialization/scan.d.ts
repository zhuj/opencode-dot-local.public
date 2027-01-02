import type { ObjectRegistry } from "../registry.ts";
import type { ReadDocument } from "../types.ts";
import type { Diagnostic } from "./types.ts";
export interface SourceScan {
    readonly documents: ReadDocument[];
    readonly diagnostics: Diagnostic[];
    scanned: number;
    readonly directories: string[];
    readonly physicalFiles: string[];
}
/** Reads every Markdown file, including malformed names and unregistered directories. */
export declare function scanSources(root: string, registry: ObjectRegistry, signal?: AbortSignal, allowedSymlinkRoots?: readonly string[]): Promise<SourceScan>;
