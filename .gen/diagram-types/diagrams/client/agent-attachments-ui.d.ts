import type { AgentContext, AgentDiagramAttachment } from "../agent/contracts.js";
export declare const AGENT_SELECTION_MIME = "application/x-dot-local-selection+json";
export declare const AGENT_VIEW_MIME = "application/x-glsp-view-reference";
export type AgentContextReference = Pick<AgentContext, "modelId" | "viewId"> & Partial<Pick<AgentContext, "nodeIds" | "edgeIds" | "freshness" | "scope">>;
type Request = <T>(path: string, body?: unknown, method?: string) => Promise<T>;
export declare function agentSnapshotCaption(snapshot: Record<string, unknown>): string;
export declare function readAgentDiagramReference(raw: string): AgentContextReference;
/** Only host-created SVG previews are displayed, as inert images rather than DOM markup. */
export declare function createAgentAttachmentsUI(options: {
    request: Request;
    resolve(reference?: AgentContextReference): Promise<AgentContext | undefined>;
    currentContext(): AgentContext | undefined;
    draft(): {
        id: string;
        ids: string[];
        historical?: Record<string, string>;
        locked: boolean;
    } | undefined;
    ensureDraft(): Promise<void>;
    changed(draftId: string, ids: string[], historical?: Record<string, string>): boolean;
    abandoned?(ids: string[]): void;
    navigate(context: AgentContext): void | Promise<void>;
    report(error: unknown): void;
    announce(message: string): void;
    statusChanged(): void;
}): {
    element: HTMLElement;
    render: () => void;
    attach: (reference?: AgentContextReference, replacingId?: string) => Promise<void>;
    bindDropTarget: (target: HTMLElement) => void;
    inspect: (record: AgentDiagramAttachment) => void;
    readonly busy: boolean;
    markStale(): void;
    dispose(): void;
};
export {};
