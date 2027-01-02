import type { AgentOverlayScene, AgentProposalOverlay } from "../agent/proposal-overlay-contracts.js";
import type { Bounds } from "../contracts.js";
export declare function proposalOverlaySourceStatus(value: AgentProposalOverlay): string;
/** Include both positions so a removed or moved occurrence cannot be clipped away. */
export declare function proposalOverlayBounds(scene: AgentOverlayScene): Bounds;
/** A frozen read-only layer above the canvas. It never changes selection, source, or navigation. */
export declare function createAgentProposalOverlay(options: {
    host: HTMLElement;
    report(error: unknown): void;
}): {
    show: (value: AgentProposalOverlay) => void;
    clear: () => void;
    dispose: () => void;
    readonly generation: number;
};
