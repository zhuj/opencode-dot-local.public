import type { FrameworkConfig } from "../../lib/types.ts";
import { type OwnerBoundVaultAdmission } from "../../lib/vault/owner-admission.ts";
import { type StorageConfig } from "./config.js";
import { type OwnerBoundDoctorConversionOutcome } from "./doctor-native-conversion.js";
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
    projectModel?: DoctorProjectModelSelection;
    config?: FrameworkConfig;
    repair: boolean;
    /** Automatic maintenance leaves interrupted journals for explicitly requested recovery. */
    recoverInterrupted?: boolean;
    signal?: AbortSignal;
    /** Internal staged primary-model effect route; diagnosis does not use it. */
    ownerBoundPresentation?: true;
    ownerAdmission?: OwnerBoundVaultAdmission;
    /** Internal staged result handoff, used only after the explicit primary is admitted. */
    onOwnerBoundNativeConversion?: (outcome: OwnerBoundDoctorConversionOutcome) => void;
    /** Internal handoff of the verified source owner; configuration is not part of the report. */
    onNativeSourceOwner?: (owner: DoctorNativeSourceOwner) => void;
}
export interface DoctorNativeSourceOwner {
    readonly storageId: string;
    readonly storagePath: string;
    readonly config: FrameworkConfig;
    readonly withEffectLease: <T>(work: (verify: () => Promise<void>) => Promise<T>) => Promise<T>;
}
interface Target {
    path: string;
    primary: boolean;
    trustRuntime: boolean;
    allowedRoots?: readonly string[];
    childId?: string;
    primaryId?: string;
    objectRoot?: string;
    verifyParent?: () => Promise<void>;
    verifyAdmission?: () => Promise<void>;
    expectedAdmission?: StorageConfig;
}
interface ProjectModelTarget extends Target {
    readonly verifyParent: () => Promise<void>;
    readonly verifyAdmission: () => Promise<void>;
}
/** An in-process selection receipt. No directory handles survive selection. */
export interface DoctorProjectModelSelection {
    readonly projectRoot: string;
    readonly storagePath: string;
    readonly withAdmission: <T>(work: (target: ProjectModelTarget) => Promise<T>) => Promise<T>;
}
/** A repair may advance the revision, but cannot change the admitted graph route. */
export declare function assertDoctorModelAdmission(admitted: StorageConfig, current: StorageConfig): void;
/** Normalize only a direct model under an authorized project state route, without writes. */
export declare function selectDoctorProjectModel(owner: string | (() => Promise<string>), requested: string): Promise<DoctorProjectModelSelection | undefined>;
/** Source-only doctor: no model mounting, schema initialization, providers, indexes, or watchers. */
export declare function runDiagramDoctor(options: DiagramDoctorOptions): Promise<DiagramDoctorReport>;
