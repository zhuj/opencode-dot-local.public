import { type AgentMessage, type AgentRun } from "../agent/contracts.js";
/** A display preference never changes the protocol history or the ordinary assistant response. */
export declare function agentConversationMessages(messages: AgentMessage[], sessionId: string | undefined, showThinking: boolean): AgentMessage[];
export declare function agentThinkingStatus(message: AgentMessage, run?: AgentRun): string;
export declare function agentRunWorking(state?: AgentRun["state"]): boolean;
export declare function agentToolProgress(message: AgentMessage, run?: AgentRun): {
    label: string;
    working: boolean;
};
/** Sender and message purpose remain readable independently of color or alignment. */
export declare function createAgentMessagePresentation(message: AgentMessage, run?: AgentRun, runtimeLabel?: string): {
    avatar: HTMLSpanElement;
    bubble: HTMLDivElement;
    label: string;
};
