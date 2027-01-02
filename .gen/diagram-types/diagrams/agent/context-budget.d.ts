import type { AgentSnapshotBudget } from "./contracts.js";
export declare const AGENT_CAPTURE_LIMITS: {
    readonly nodes: 80;
    readonly edges: 120;
    readonly boundary: 40;
    readonly snapshotBytes: number;
    readonly previewBytes: number;
    readonly attachments: 8;
    readonly attachmentBytes: number;
};
export declare const agentJsonBytes: (value: unknown) => number;
/** Counts the actual saved payload, independently of UI labels and browser-supplied estimates. */
export declare function agentSnapshotBudget(snapshot: Record<string, unknown>): AgentSnapshotBudget;
