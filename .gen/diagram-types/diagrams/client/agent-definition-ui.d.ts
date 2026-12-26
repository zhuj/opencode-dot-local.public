import type { AgentProfileSummary } from "../agent/contracts.js";
interface DefinitionReport {
    schema?: {
        valid?: boolean;
        commit?: string;
        errors?: unknown[];
    };
    definition?: {
        id?: string;
        name?: string;
        version?: string;
    };
    runtimes?: Array<{
        id: string;
        backend?: string;
    }>;
    compatibility?: Array<{
        field: string;
        treatment: string;
        explanation: string;
    }>;
    launcherOnly?: boolean;
    ready?: boolean;
    binding?: {
        profileId?: string;
        runtimeId?: string;
        commandMatches?: boolean;
        argumentsMatch?: boolean;
    };
    diagnostics?: unknown[];
}
/** ADP inspection never runs commands or edits a trusted runtime profile. */
export declare function createAgentDefinitionUI(options: {
    profiles(): AgentProfileSummary[];
    validate(input: {
        source: string;
        profileId?: string;
        runtimeId?: string;
        launcherOnly?: boolean;
    }): Promise<DefinitionReport>;
}): {
    element: HTMLDetailsElement;
};
export {};
