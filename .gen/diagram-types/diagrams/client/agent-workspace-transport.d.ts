import type { AgentActivity, AgentProfileSummary } from "../agent/contracts.js";
export interface AgentBootstrap {
    enabled: boolean;
    token: string | null;
    workspaceId: string;
    profiles: AgentProfileSummary[];
    limits: AgentActivity["limits"];
    /** Session-token expiry (epoch ms) when the host reports token lifetimes. */
    tokenExpiresAt?: number | null;
    /** Session-token lifetime in milliseconds when the host reports it. */
    tokenLifetimeMs?: number;
    /** Masked voice-provider discovery when the host has voice configured. */
    voiceToText?: {
        available: boolean;
        timeoutMs?: number | null;
        actionsAvailable?: boolean;
        providers: {
            label: string;
            kind: "command" | "http" | "omni-http";
            available: boolean;
            keyConfigured?: boolean;
            capabilities?: string[];
            actions?: boolean;
        }[];
    };
}
export declare class AgentHttpError extends Error {
    readonly status: number;
    readonly code?: string | undefined;
    constructor(message: string, status: number, code?: string | undefined);
}
export declare function createAgentTransport(onSnapshot: (activity: AgentActivity) => void, onConnection: (connected: boolean) => void, onError: (error: unknown, retry: () => Promise<void>) => void, onSession: (sessionId: string, activity: AgentActivity) => void, promptBootstrapCode?: (feedback?: string) => Promise<string | undefined>): {
    request: <T>(path: string, body?: unknown, method?: string, timeoutMs?: number) => Promise<T>;
    transcribeAudio: (audio: Blob, options?: {
        language?: string;
        signal?: AbortSignal;
    }) => Promise<{
        text: string;
        provider: string;
        attemptedProviders: string[];
    }>;
    interpretCommand: (transcript: string) => Promise<{
        action: {
            name: string;
            args: Record<string, string>;
        } | null;
        provider: string;
        attemptedProviders: string[];
    }>;
    refresh: () => Promise<void>;
    refreshSession: () => Promise<void>;
    selectSession(id: string | undefined): void;
    start(): Promise<AgentBootstrap | undefined>;
    dispose(): void;
};
