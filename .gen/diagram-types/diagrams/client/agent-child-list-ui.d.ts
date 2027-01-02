import type { AgentChildrenUIOptions } from "./agent-workspace-children-ui.js";
export declare function createAgentChildListUI(options: Pick<AgentChildrenUIOptions, "request" | "state" | "open" | "labels">): {
    element: HTMLDetailsElement;
    jump: HTMLButtonElement;
    render(): void;
    dispose(): void;
};
