import type { ProbeExecution } from "./types.ts";
export declare function runConfigCheck(options: {
    readonly projectRoot: string;
    readonly configFile?: string;
    readonly allowedSymlinkRoots?: readonly string[];
}, signal?: AbortSignal): Promise<ProbeExecution>;
