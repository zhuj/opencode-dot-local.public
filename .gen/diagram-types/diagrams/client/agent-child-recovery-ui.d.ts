import type { createAgentChildStarts } from "./agent-child-starts.js";
import type { AgentChildrenUIOptions } from "./agent-workspace-children-ui.js";
export declare function createAgentChildRecoveryUI(options: Pick<AgentChildrenUIOptions, "open" | "announce" | "focusRecoveryFallback"> & {
    starts: ReturnType<typeof createAgentChildStarts>;
}): {
    element: HTMLDetailsElement;
    dispose(): void;
    render(): void;
};
