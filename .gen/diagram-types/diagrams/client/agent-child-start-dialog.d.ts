import type { AgentActivity, AgentContext, AgentSession } from "../agent/contracts.js";
import { type createAgentChildStarts } from "./agent-child-starts.js";
import type { AgentChildrenUIOptions } from "./agent-workspace-children-ui.js";
export declare function createAgentChildStartDialog(options: Pick<AgentChildrenUIOptions, "state" | "generation" | "getContext" | "readDetail" | "open" | "announce" | "runtimeLabel"> & {
    starts: ReturnType<typeof createAgentChildStarts>;
    start: HTMLButtonElement;
    block(session: AgentSession, detail?: AgentActivity, context?: AgentContext): string | undefined;
    showRecovery(): void;
}): {
    open: () => void;
    close: () => void | undefined;
    readonly busy: boolean;
    dispose(): void;
};
