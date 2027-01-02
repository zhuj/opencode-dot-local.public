import type { RecoveryRoot } from "../recovery/index.ts";
import type { DoctorFinding, DoctorProbeId, DoctorReport, ProbeExecution, ProbeSummary } from "./types.ts";
export declare function inventoryProbe(root: RecoveryRoot, options: {
    readonly signal: AbortSignal;
    readonly deadline: number;
    readonly maxEntries: number;
    readonly maxDirectories: number;
}): Promise<ProbeExecution>;
export declare function reportFrom(requestedProbes: readonly DoctorProbeId[], probes: readonly ProbeSummary[], findings: readonly DoctorFinding[]): DoctorReport;
export declare function doctorExitCode(report: DoctorReport): 0 | 1 | 2 | 3;
