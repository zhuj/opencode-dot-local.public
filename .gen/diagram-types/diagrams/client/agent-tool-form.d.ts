import type { AgentTool } from "../agent/contracts.js";
/** Ordinary schema properties receive controls; the exact JSON editor supports arbitrary MCP schemas. */
export declare function createAgentToolForm(tool: AgentTool): {
    element: HTMLDivElement;
    read(): Record<string, unknown>;
};
