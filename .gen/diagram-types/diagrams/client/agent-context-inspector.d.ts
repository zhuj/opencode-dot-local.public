import type { AgentContext, AgentContextPreview } from "../agent/contracts.js";
/** Preview is an observation, never a pending admission or replacement for Send's own capture. */
export declare function createAgentContextInspector(options: {
    preview(): Promise<AgentContextPreview>;
    navigate(context: AgentContext): void | Promise<void>;
    report(error: unknown): void;
}): {
    open: () => void;
    dispose(): void;
};
