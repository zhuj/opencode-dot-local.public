import { type SourceAccess } from "./source-access/index.ts";
import type { FrameworkConfig, ObjectDefinition, ObjectFacade } from "./types.ts";
import type { LegacyVaultAdmission, MissingVaultAdmission, OwnerBoundVaultAdmission } from "./vault/owner-admission.ts";
import type { VaultOwnerBindingOptions } from "./vault/owner-binding.ts";
export interface ResilientRuntimeOptions {
    readonly config: FrameworkConfig;
    readonly definitions: readonly ObjectDefinition[];
    /** Trusted host/test seam for an optional writer-capable facade. */
    readonly factory?: (signal: AbortSignal) => Promise<ObjectFacade>;
    /** Application-owned config keys carried through the strict schema verbatim. */
    readonly passthroughSections?: readonly string[];
}
/** Creates read-only source access before asynchronously starting its optional projection. */
export declare function createResilientRuntime(options: ResilientRuntimeOptions, legacyAdmission?: LegacyVaultAdmission | MissingVaultAdmission): Promise<SourceAccess>;
/** Only the fixed projection factory below can witness a resilient facade. */
export declare function createOwnerBoundResilientRuntime(options: Omit<ResilientRuntimeOptions, "factory">, admission?: OwnerBoundVaultAdmission): Promise<SourceAccess>;
/** No structural unwrapping: only an exact core or the known sealed access above. */
export declare function attestOwnerBoundFacade(facade: ObjectFacade, route: VaultOwnerBindingOptions): Promise<() => void>;
