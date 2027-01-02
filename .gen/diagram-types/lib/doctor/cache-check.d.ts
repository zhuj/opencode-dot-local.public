import type { ProbeExecution } from "./types.ts";
export declare function runCacheCheck(options: {
    readonly projectRoot: string;
    readonly cacheFile?: string;
    readonly allowedSymlinkRoots?: readonly string[];
}, signal?: AbortSignal): Promise<ProbeExecution>;
