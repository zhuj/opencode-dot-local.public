import { type ConfinedDirectory } from "../../lib/vault/confined-directory.ts";
import { type Diagnostic, DomainError } from "../contracts.js";
import { type StorageConfig } from "./config.js";
export declare const modelQuota = 128;
export declare const modelQuotaMessage = "The model parent has reached its 128-mount limit. Open additional existing storages explicitly with --storage.";
interface ModelCandidate {
    readonly id: string;
    readonly path: string;
    readonly state: "existing" | "reserved";
}
interface ModelInventory {
    readonly candidates: readonly ModelCandidate[];
    readonly issues: readonly Diagnostic[];
}
interface ModelParentScope {
    readonly primaryId?: string;
    readonly explicitPaths: ReadonlySet<string>;
}
export declare function assertChildSourceScope(config: StorageConfig, primaryId: string | undefined): void;
export declare function discoveryIssue(error: unknown, id: string): Diagnostic;
export declare function modelRecoveryRequired(): DomainError;
export declare function prepareProjectModel(statePath: string): Promise<{
    storagePaths: string[];
    storageParent: string;
    objectRoot: string;
}>;
/** A project has exactly one unbound model; its ID survives a move or checkout. */
export declare function projectPrimaryId(parent: ConfinedDirectory): Promise<string | undefined>;
/** Read-only inventory. A prepared first manifest reserves its path without exposing partial bytes. */
export declare function inventoryModelParent(parent: ConfinedDirectory, options: ModelParentScope): Promise<ModelInventory>;
/** Count durable models and reservations before creating the requested child path. */
export declare function admitNewModel<T>(parent: ConfinedDirectory, options: ModelParentScope & {
    readonly id: string;
}, commit: (directory: ConfinedDirectory) => Promise<T>): Promise<T>;
export {};
