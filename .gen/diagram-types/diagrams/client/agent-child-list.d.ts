import type { AgentChildSessionEntry } from "../agent/contracts.js";
import { type AgentChildRequest } from "./agent-workspace-children.js";
export declare const childDisplayLimit = 200;
export declare function createAgentChildList(request: AgentChildRequest, changed: () => void): {
    readonly rows: readonly AgentChildSessionEntry[];
    readonly sequence: number;
    readonly cursor: string | undefined;
    readonly busy: boolean;
    readonly failed: boolean;
    pause(): void;
    select(id?: string): void;
    load(append?: boolean, currentSequence?: () => number): Promise<void>;
};
