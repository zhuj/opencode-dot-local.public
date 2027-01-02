import type { ObjectDefinition } from "../types.ts";
import type { DoctorProbe } from "./types.ts";
export interface DoctorCheckOptions {
    /** Trusted host-selected schemas; schema-dependent checks block when absent or empty. */
    readonly definitions?: readonly ObjectDefinition[];
    readonly sourceRoot: string;
    readonly allowedSymlinkRoots?: readonly string[];
    readonly projectRoot: string;
    readonly configFile?: string;
    readonly cacheFile?: string;
    readonly materializedDirectory?: string;
}
export declare function createDoctorProbes(options: DoctorCheckOptions): readonly DoctorProbe[];
