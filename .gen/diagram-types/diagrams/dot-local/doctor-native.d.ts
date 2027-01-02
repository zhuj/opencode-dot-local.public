import type { FrameworkConfig } from "../../lib/types.ts";
type NodeState = "present" | "hidden";
type EdgeState = NodeState | "missing";
export interface DoctorNativeIssue {
    readonly code: string;
    readonly path?: string;
}
export interface DoctorNativeObservation {
    readonly nodes: Map<string, NodeState>;
    readonly edges: Map<string, EdgeState>;
    readonly complete: boolean;
    readonly fingerprint: string;
    readonly issues: readonly DoctorNativeIssue[];
    /** Work-item records still carrying legacy string[] relations.dependsOn. */
    readonly legacyNativeDependsOn: readonly {
        readonly id: string;
        readonly path: string;
        readonly checksum: string;
    }[];
}
/** Fresh source-only evidence. No schema directories, indexes, locks or source roots are created. */
export declare function observeDoctorNative(config: FrameworkConfig | undefined, signal?: AbortSignal): Promise<DoctorNativeObservation>;
export {};
