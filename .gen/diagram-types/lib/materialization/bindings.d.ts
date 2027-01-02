import type { FileBinding } from "../model/index.ts";
export declare function fileBindings(header: unknown, projectRoot: string, signal?: AbortSignal, allowedSymlinkRoots?: readonly string[]): Promise<readonly FileBinding[]>;
