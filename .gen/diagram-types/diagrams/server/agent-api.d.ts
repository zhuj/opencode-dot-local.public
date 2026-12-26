import type { IncomingMessage, ServerResponse } from "node:http";
import { type AgentProposalController } from "../agent/contracts.js";
import { type AgentService } from "../agent/service.js";
import type { VoiceTranscriber } from "../agent/voice-to-text.js";
/** The enclosing editor server still validates Host, origin and loopback binding. */
export declare function createAgentApi({ service, token, bootstrapCode, bootstrapExpiresAt, bootstrapLifetimeMs, onBootstrapCode, voice, proposals, securityRestrictionsDisabled, }: {
    service: AgentService;
    token: string;
    bootstrapCode?: string;
    bootstrapExpiresAt?: number;
    /** Session-token and bootstrap-code lifetime; the code regenerates at half this interval. */
    bootstrapLifetimeMs?: number;
    /** Announced with each regenerated bootstrap code (the host prints it to the console). */
    onBootstrapCode?: (code: string, expiresAt: number) => void;
    /** Optional voice-dictation transcriber (host-built provider chain). */
    voice?: VoiceTranscriber;
    proposals?: AgentProposalController;
    /** Keyless/trusted-network mode: no token auth, expiry, rotation, or bootstrap codes. Origin, body-bound, and schema checks still apply. */
    securityRestrictionsDisabled?: boolean;
}): {
    handle(request: IncomingMessage, response: ServerResponse, url: URL): Promise<boolean>;
    readonly bootstrapCode: string;
    close(): Promise<void>;
};
