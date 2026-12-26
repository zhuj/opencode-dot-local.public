/** Browser-safe, read-only geometry from an exact native prepared batch. */
import type { Bounds, Point, PreparedChangeReceipt, PreparedChangeResult } from "../contracts.js";
import type { AgentProposal } from "./contracts.js";
export interface AgentOverlayNode extends Bounds {
    id: string;
    sourceId: string;
    label: string;
}
export interface AgentOverlayEdge {
    id: string;
    sourceId: string;
    label: string;
    points: Point[];
}
export type AgentOverlayChange = {
    action: "added" | "changed" | "removed";
    fields: string[];
} & ({
    kind: "node";
    id: string;
    before?: AgentOverlayNode;
    after?: AgentOverlayNode;
} | {
    kind: "edge";
    id: string;
    before?: AgentOverlayEdge;
    after?: AgentOverlayEdge;
});
export interface AgentOverlayScene {
    nodes: AgentOverlayNode[];
    edges: AgentOverlayEdge[];
    changes: AgentOverlayChange[];
    omittedNodes: number;
    omittedEdges: number;
    omittedChanges: number;
}
export interface AgentProposalOverlayView {
    id: string;
    name: string;
    action: "added" | "changed" | "removed";
    changedNodes: number;
    changedEdges: number;
    hiddenChanges: number;
    settingsChanged: boolean;
    scene?: AgentOverlayScene;
}
export interface AgentProposalOverlayCapture {
    version: 1;
    status: "ready" | "unavailable";
    capturedAt: string;
    baseRevision: number;
    baseChecksum: string;
    proposedRevision: number;
    proposedChecksum: string;
    operationsDigest: string;
    views: AgentProposalOverlayView[];
    totalAffectedViews: number;
    omittedViews: number;
    notices: string[];
    error?: {
        code: string;
        message: string;
    };
}
export interface AgentProposalOverlay {
    proposalId: string;
    modelId: string;
    changeSetId: string;
    state: AgentProposal["state"];
    reviewDigest: string;
    capture: AgentProposalOverlayCapture;
    /** A separate observation; it never replaces the retained before/after geometry. */
    currentSource?: {
        revision: number;
        checksum: string;
        observedAt: string;
    };
    receipt?: PreparedChangeReceipt;
    projection?: PreparedChangeResult["projection"];
}
