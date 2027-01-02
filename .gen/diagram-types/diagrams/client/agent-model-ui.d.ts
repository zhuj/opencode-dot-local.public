import { type AgentRun, type AgentSession } from "../agent/contracts.js";
import { type AgentDraft } from "./agent-workspace-state.js";
type Request = <T>(path: string, body?: unknown, method?: string) => Promise<T>;
/** Choices come from the connected agent. A model change never sends a prompt. */
export declare function createAgentModelControls(options: {
    request: Request;
    session(): AgentSession | undefined;
    draft(): AgentDraft | undefined;
    runs(): AgentRun[];
    disabled?(): boolean;
    backgroundDisabled?(): boolean;
    submitting?(): boolean;
    ensureSession(draft: AgentDraft): Promise<AgentSession>;
    accept(session: AgentSession): void;
    persist(): boolean;
    changed(): void;
    refresh(): Promise<void>;
    report(error: unknown): void;
    announce(message: string): void;
}): {
    element: HTMLDivElement;
    render: () => void;
    readonly busy: boolean;
    readonly locked: boolean;
    dispose(): void;
};
export {};
