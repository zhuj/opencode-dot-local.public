import { doctorExitCode } from "./report.ts";
import { type DoctorOptions, type DoctorReport } from "./types.ts";
/** Read-only metadata diagnosis. The deadline admits cooperative work; it cannot interrupt an active OS call. */
export declare function runDoctorReport(options: DoctorOptions): Promise<DoctorReport>;
export { doctorExitCode };
