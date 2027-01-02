import type { FrameworkConfig } from "../../lib/types.ts";
import type { DoctorNativeObservation } from "./doctor-native.js";
import { type SourceFiles } from "./source-files.js";
type Diagnosed = DoctorNativeObservation["legacyNativeDependsOn"][number];
type Entry = {
    readonly storageId: string;
    readonly recordId: string;
    readonly path: string;
    readonly state: "applied" | "failed";
    readonly reason?: string;
};
export interface OwnerBoundDoctorConversionOutcome {
    readonly backupDirectory?: string;
    readonly backups: readonly {
        storageId: string;
        path: string;
        backupPath: string;
    }[];
    readonly results: readonly Entry[];
    readonly groups: readonly {
        storageId: string;
        backupDirectory?: string;
        results: readonly Entry[];
    }[];
    readonly error?: string;
}
/** Convert only the diagnosed batch. Diagram leases stay owned by the selected-model handoff. */
export declare function convertOwnerBoundDoctorDependencies({ storageId, model, config, diagnosed, withEffectLease, verifyAdmission, verifyReviewed, signal, }: {
    readonly storageId: string;
    readonly model: SourceFiles;
    readonly config: FrameworkConfig;
    readonly diagnosed: readonly Diagnosed[];
    readonly withEffectLease: <T>(work: () => Promise<T>) => Promise<T>;
    readonly verifyAdmission: () => Promise<void>;
    readonly verifyReviewed: () => Promise<void>;
    readonly signal?: AbortSignal;
}): Promise<OwnerBoundDoctorConversionOutcome>;
export {};
