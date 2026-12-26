import { type AgentProfile } from "./contracts.ts";
export declare const ADP_SCHEMA_COMMIT = "ccb8e5d034e985cbdbc750ce7b8d804cab238a8a";
export interface AdpCompatibilityItem {
    field: string;
    treatment: "metadata" | "bound" | "preserved" | "unsupported";
    explanation: string;
}
export interface AdpImportReport {
    sourceDigest: string;
    source: string;
    schema: {
        valid: boolean;
        commit: string;
        errors: Array<{
            path: string;
            keyword: string;
            message: string;
        }>;
    };
    definition?: {
        id: string;
        name?: string;
        version: string;
    };
    runtimes: Array<{
        id: string;
        backend: string;
    }>;
    compatibility: AdpCompatibilityItem[];
    launcherOnly: boolean;
    ready: boolean;
    binding?: {
        profileId: string;
        runtimeId: string;
        commandMatches: boolean;
        argumentsMatch: boolean;
    };
    diagnostics: string[];
}
/** Offline schema validation and explicit binding; importing never launches or writes configuration. */
export declare function importAdpDefinition(input: unknown, profiles: readonly AgentProfile[]): AdpImportReport;
/** A trusted host configuration binding governs launch; the browser inspector cannot create it. */
export declare function loadProfileDefinition(profile: AgentProfile, projectRoot: string): Promise<AdpImportReport | undefined>;
