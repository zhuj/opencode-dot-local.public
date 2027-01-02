import { type OwnerBoundVaultAdmission } from "../vault/owner-admission.ts";
import type { SourceRepairOptions, SourceRepairSession } from "./types.ts";
export declare function createSourceRepairSession(options: SourceRepairOptions): Promise<SourceRepairSession>;
/** Trusted host composition when the old proposal differs from the authored assertion. */
export declare function createRoutedSourceRepairSession(options: SourceRepairOptions, legacyLockPath?: string): Promise<SourceRepairSession>;
/** Exact owner-bound composition for an already admitted host. */
export declare function createOwnerBoundSourceRepairSession(options: SourceRepairOptions, admission?: OwnerBoundVaultAdmission, beforeWrite?: () => Promise<void>): Promise<SourceRepairSession>;
