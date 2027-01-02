import type { AgentContext } from "../agent/contracts.js";
/** Keep native copy-link/new-tab behavior while ordinary clicks preserve the live editor. */
export declare function agentSourceLink(text: string, context: AgentContext, navigate: (context: AgentContext) => void | Promise<void>, report: (error: unknown) => void): HTMLAnchorElement;
