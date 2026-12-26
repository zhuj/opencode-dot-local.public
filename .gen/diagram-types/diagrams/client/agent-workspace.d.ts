import { type AgentContext, type AgentRun } from "../agent/contracts.js";
import type { AgentProposalOverlay } from "../agent/proposal-overlay-contracts.js";
import { type AgentContextReference } from "./agent-attachments-ui.js";
import type { EditorAction } from "./editor-actions.js";
import type { ViewTreeMenuOpener } from "./view-tree-context-menu.js";
export { AGENT_SELECTION_MIME, AGENT_VIEW_MIME, type AgentContextReference, } from "./agent-attachments-ui.js";
import "./agent-workspace.css";
type Page = "conversation" | "sessions" | "skills" | "tools" | "settings";
/**
 * Select the latest non-queued run for one session, independent of snapshot order.
 * A run cancelled before dispatch never executed: the service stamps
 * `cancelled_before_dispatch` and only writes `dispatchIntentAt` in the dispatch
 * commit (`startedAt` merely marks pump pickup), so such a cancellation must not
 * displace the previous executed run. A cancellation after dispatch carries
 * `dispatchIntentAt` and still counts as the latest execution.
 */
export declare function latestExecutedRun(runs: readonly AgentRun[]): AgentRun | undefined;
export interface AgentWorkspaceOptions {
    openContextMenu: ViewTreeMenuOpener;
    getContext(flush?: boolean, target?: AgentContextReference, scope?: "view" | "viewport"): Promise<AgentContext | undefined>;
    canCaptureViewport?(): boolean;
    navigateOrigin(context: AgentContext): void | Promise<void>;
    showProposalOverlay?(overlay: AgentProposalOverlay): void | Promise<void>;
    proposalOverlayGeneration?(): number;
    revealInspector?(): void;
    onError?(message: string): void;
    /** Executes a validated voice-command intent in the editor shell. */
    onVoiceAction?(action: {
        name: string;
        args: Record<string, string>;
    }): Promise<boolean>;
}
/** Browser shell only. Runtime ownership and admission survive view navigation on the editor host. */
export declare function createAgentWorkspace(options: AgentWorkspaceOptions): {
    ready: Promise<void>;
    open: (next?: Page) => void;
    newSession: () => Promise<void>;
    attachSelection: (reference?: AgentContextReference) => Promise<void>;
    contextChanged: () => Promise<void>;
    actions(): EditorAction[];
    dispose(): void;
};
