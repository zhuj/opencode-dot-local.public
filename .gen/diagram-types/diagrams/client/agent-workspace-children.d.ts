import type { AgentActivity, AgentContext, AgentSession } from "../agent/contracts.js";
export type AgentChildRequest = <T>(path: string, body?: unknown, method?: string) => Promise<T>;
export declare const childSessionPath: (id: string) => string;
export declare const validChildId: (value: unknown) => value is string;
export declare function readAgentLinkedDetail(request: AgentChildRequest, workspaceId: string, id: string): Promise<AgentActivity>;
export declare function agentParentUnavailable(error: unknown): boolean;
export declare function childStartBlock(session: AgentSession, eligible: boolean | undefined, context?: AgentContext, modelLocked?: boolean): "Check model setup before starting a subagent." | "Open the parent’s saved model and view to start a subagent." | "Restore this session to start a subagent." | "Subagent support is not confirmed for this session." | "Subagents are not available for this runtime or model setup." | "Subagents can’t start another subagent." | undefined;
export declare function sameChildScope(a?: AgentContext, b?: AgentContext): boolean;
export declare function sameChildRuntime(a: AgentSession, b: AgentSession): boolean;
export declare function saveAgentPromptSelection(prompt: Pick<HTMLTextAreaElement, "value" | "selectionStart" | "selectionEnd" | "selectionDirection" | "setSelectionRange">): () => void;
export declare function createAgentLinkedNavigation(read: (id: string) => Promise<AgentActivity>): {
    readonly generation: number;
    readonly pending: boolean;
    invalidate(): void;
    open(id: string, options: {
        current(): boolean;
        accept(detail: AgentActivity): void;
        reject(error: unknown, current: () => boolean): void | Promise<void>;
    }): Promise<void>;
};
export type AgentOpenLink = {
    parentId?: string;
    back?: boolean;
    trigger: HTMLElement;
    unavailable?(): void;
    retired?(current: () => boolean): Promise<boolean>;
    confirmed?(session: AgentSession): void;
};
export declare function agentLinkedOpenFailure(error: unknown, link: Pick<AgentOpenLink, "retired" | "unavailable">): "parent-unavailable" | "retired" | "retry";
