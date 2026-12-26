import { type ModelDocument } from "../contracts.js";
import { type StorageConfig } from "./config.js";
import type { DoctorNativeObservation } from "./doctor-native.js";
import { type SourceEntry, type SourceFiles } from "./source-files.js";
import { type ParsedFile } from "./transaction-preparation.js";
export interface DiagramDoctorFinding {
    code: string;
    severity: "warning" | "error";
    message: string;
    path?: string;
    storageId?: string;
    viewId?: string;
    elementIds?: string[];
    /** Retired-pin findings: the unavailable system id. */
    systemId?: string;
    /** Retired-pin findings: whether doctor --repair may unpin it. */
    repairable?: boolean;
    /** Diagnosed source checksum for native-conversion findings (R4-E3). */
    checksum?: string;
}
export interface DoctorSnapshot {
    root: string;
    manifest: SourceEntry;
    config: StorageConfig;
    files: ParsedFile[];
    document: ModelDocument;
    fingerprint: string;
}
export interface ViewRepair {
    file: ParsedFile;
    contents: string;
    removedNodeIds: string[];
    removedEdgeIds: string[];
    removedHintIds: string[];
    removedMembershipIds: string[];
}
/** Read authoritative bytes only. Shape errors never turn into evidence of missing objects. */
export declare function readDoctorSnapshot(files: SourceFiles, trustRuntime: boolean, signal?: AbortSignal, objectFiles?: SourceFiles, admitManifest?: (contents: string) => StorageConfig): Promise<DoctorSnapshot>;
/** Preserve both lifecycle-hidden and unverified native identities. Only presentation is repairable. */
export declare function planViewRepairs(snapshot: DoctorSnapshot, native: DoctorNativeObservation): {
    repairs: ViewRepair[];
    findings: DiagramDoctorFinding[];
};
export declare function advanceDoctorManifest(snapshot: DoctorSnapshot, removeSystemIds?: readonly string[]): string;
