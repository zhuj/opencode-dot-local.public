import { type AgentContextReference } from "./agent-attachments-ui.js";
/** An explicit copy gesture leaves the canvas's existing move/resize gestures intact. */
export declare function createAgentSelectionDrag(options: {
    anchor: HTMLElement;
    enabled(): boolean;
    reference(): AgentContextReference | undefined;
    attach(reference: AgentContextReference): void | Promise<void>;
    reveal(): void;
}): {
    refresh: () => void;
    dispose(): void;
};
