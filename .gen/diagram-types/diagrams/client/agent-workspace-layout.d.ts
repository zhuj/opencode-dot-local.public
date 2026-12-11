export type AgentDockPlacement = "right" | "bottom";
export interface AgentDockState {
    placement: AgentDockPlacement;
    width: number;
    height: number;
    expanded: boolean;
    minimized: boolean;
    open: boolean;
}
export declare function readAgentDockState(raw: string | null): AgentDockState;
export declare function createAgentDock(options: {
    workspace: HTMLElement;
    pane: HTMLElement;
    storageKey: string;
    onChange(state: Readonly<AgentDockState>, compact: boolean): void;
}): {
    open(): void;
    close(): void;
    minimize(): void;
    restore(): void;
    expand(): void;
    restoreDock(): void;
    place(placement: AgentDockPlacement): void;
    readonly state: Readonly<AgentDockState>;
    dispose(): void;
};
