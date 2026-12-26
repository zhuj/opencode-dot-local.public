import type { AgentContext, AgentProposal } from "../agent/contracts.js";
import type { AgentProposalOverlay } from "../agent/proposal-overlay-contracts.js";
type Request = <T>(path: string, body?: unknown, method?: string) => Promise<T>;
export declare const AGENT_PROPOSAL_ATTENTION: Set<"applied" | "applying" | "expired" | "outcome_unknown" | "outdated" | "pending" | "rejected" | "unavailable">;
/** The card applies a trusted prepared batch. It does not control the runtime's other write capabilities. */
export declare function createAgentProposalsUI(options: {
    request: Request;
    records(): AgentProposal[];
    namespace(): string;
    refresh(): Promise<void>;
    navigate(context: AgentContext): void | Promise<void>;
    report(error: unknown): void;
    announce(message: string): void;
    showProposalOverlay?(value: AgentProposalOverlay): void | Promise<void>;
    overlayGeneration?(): number;
}): {
    element: HTMLDetailsElement;
    render: () => void;
    inspect: (proposalId: string) => Promise<void>;
    dispose(): void;
};
export {};
