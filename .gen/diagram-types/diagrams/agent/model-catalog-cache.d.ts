import type { AgentModelOptions, AgentModelVariantOptions, AgentSession } from "./contracts.js";
type Profile = Pick<AgentSession, "profileId" | "profileFingerprint">;
type CatalogOptions = Omit<AgentModelOptions, "variant" | "currentModelId">;
type CatalogVariant = Omit<AgentModelVariantOptions, "currentVariantId">;
interface ProfileCatalog {
    profile: Profile;
    observation: number;
    observedAt: number;
    options: CatalogOptions | null;
    defaults?: {
        modelId: string;
        variantId?: string;
    };
    variants: Map<string, CatalogVariant | undefined>;
}
interface CatalogSnapshot {
    version: 1;
    profiles: Array<Omit<ProfileCatalog, "variants"> & {
        variants: [string, CatalogVariant | null][];
    }>;
}
/** ACP advertises variants for the active model only. Keep one model list per
 * integration and learn other models' variants on their first selection. */
export declare class ModelCatalogCache {
    private readonly profiles;
    private key;
    snapshot(): CatalogSnapshot;
    /**
     * Restore in LRU (snapshot) order. Entries are validated independently:
     * an invalid or duplicate entry is skipped and the valid entries are
     * salvaged; only a malformed top-level shape restores nothing. The
     * returned observation counter is the max over entries actually restored.
     */
    restore(snapshot: unknown): number;
    read(profile: Profile & Pick<AgentSession, "nativeSessionId" | "modelOptions" | "modelSelection">, modelId?: string): AgentModelOptions | null | undefined;
    modelKnownUnavailable(profile: Profile, modelId: string): boolean;
    record(profile: Profile, observation: number, observed: AgentModelOptions | null, freshSession?: boolean, refresh?: boolean, observedAt?: number): void;
}
export {};
