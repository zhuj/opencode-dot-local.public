import { type AgentActivity, type AgentContext, type AgentRunState, type AgentSession } from "../agent/contracts.js";
import type { ChildStartLock } from "./agent-child-start-store.js";
import { type AgentChildRequest, type AgentOpenLink } from "./agent-workspace-children.js";
export type AgentChildrenUIOptions = {
    request: AgentChildRequest;
    readDetail(id: string): Promise<AgentActivity>;
    getContext(flush: boolean): Promise<AgentContext | undefined>;
    state(): {
        session?: AgentSession;
        detail?: AgentActivity;
        context?: AgentContext;
        activitySequence: number;
        modelLocked: boolean;
        visible: boolean;
    };
    runtimeLabel(id: string): string;
    storageKey(): string;
    lock?: ChildStartLock;
    generation(): number;
    open(id: string, link: AgentOpenLink): Promise<void>;
    sessions(): void;
    focusRecoveryFallback?(): void;
    announce(message: string): void;
    labels: Record<AgentRunState, string>;
};
export declare function createAgentChildrenUI(options: AgentChildrenUIOptions): {
    line: HTMLDivElement;
    related: HTMLDetailsElement;
    recovery: HTMLDetailsElement;
    render: () => void;
    restore: () => void;
    readonly backgroundBlocked: boolean;
    focusReturn(): void;
    closeDialog: () => void | undefined;
    dispose(): void;
};
