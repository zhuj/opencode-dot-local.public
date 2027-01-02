import { ConfinedFilesystem } from "../vault/confined-filesystem.ts";
import type { OwnerBoundVaultAdmission } from "../vault/owner-admission.ts";
import { type VaultMutationScope } from "../vault/owner-storage.ts";
import type { SourceRepairSettings } from "./plan.ts";
import type { RepairRootIdentity, RepairWriter } from "./writer.ts";
export declare function openOwnerRepairWriter(settings: SourceRepairSettings, canonicalRoot: string, rootIdentity: RepairRootIdentity, admission?: OwnerBoundVaultAdmission): Promise<RepairWriter>;
/** Prevent planning from returning authority bytes through either a name or a permitted link. */
export declare function verifyPlanningSource(files: ConfinedFilesystem, relative: string): Promise<void>;
/** Verify both identity and ownership for source preimages and historical backup reads. */
export declare function readHeldRepairBytes(files: ConfinedFilesystem, scope: VaultMutationScope, relative: string, signal?: AbortSignal): Promise<Uint8Array>;
