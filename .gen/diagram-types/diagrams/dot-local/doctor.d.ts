import type { FrameworkConfig } from "../../lib/types.ts";
import { type DiagramDoctorFinding } from "./doctor-plan.js";
export type { DiagramDoctorFinding } from "./doctor-plan.js";
export interface DiagramDoctorRepair {
    storageId: string;
    path: string;
    backupPath: string;
    removedNodeIds: string[];
    removedEdgeIds: string[];
    removedHintIds: string[];
    removedMembershipIds: string[];
}
export interface DiagramDoctorReport {
    version: 1;
    status: "ok" | "repaired" | "findings" | "blocked" | "not-applicable";
    findings: DiagramDoctorFinding[];
    repairs: DiagramDoctorRepair[];
    storageCount: number;
    recoveredTransactions: number;
    /** Per-storage diagnosis roots (R3-E8): native source root + storage dir per storage id. */
    storages?: readonly {
        readonly id: string;
        readonly storagePath: string;
        readonly sourceRoot: string;
    }[];
}
export interface DiagramDoctorOptions {
    projectRoot: string;
    storagePaths?: readonly string[];
    config?: FrameworkConfig;
    repair: boolean;
    signal?: AbortSignal;
    /** Internal handoff of the verified source owner; configuration is not part of the report. */
    onNativeSourceOwner?: (owner: {
        readonly storageId: string;
        readonly storagePath: string;
        readonly config: FrameworkConfig;
    }) => void;
}
/** Source-only doctor: no model mounting, schema initialization, providers, SQLite, or watchers. */
export declare function runDiagramDoctor(options: DiagramDoctorOptions): Promise<DiagramDoctorReport>;
