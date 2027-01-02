import type { DoctorCheckOptions } from "./checks.ts";
import type { ProbeExecution } from "./types.ts";
export declare function runSourceCheck(options: DoctorCheckOptions, signal?: AbortSignal): Promise<ProbeExecution>;
