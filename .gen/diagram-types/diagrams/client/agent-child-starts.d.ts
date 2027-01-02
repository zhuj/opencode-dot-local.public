import type { AgentActivity, AgentChildSessionInput } from "../agent/contracts.js";
import { type AcceptedChildStart, type ChildStartLock, type FinishedChildStart, type RetiredChildStart } from "./agent-child-start-store.js";
import { type AgentChildRequest } from "./agent-workspace-children.js";
export declare class ChildStartUnconfirmed extends Error {
    constructor(cause: unknown);
}
export declare function createAgentChildStarts(options: {
    request: AgentChildRequest;
    readDetail(id: string): Promise<AgentActivity>;
    key(): string;
    storage(): Pick<Storage, "getItem" | "setItem">;
    lock?: ChildStartLock;
    changed(): void;
}): {
    restore: () => void;
    readonly records: readonly import("./agent-child-start-store.js").ChildStart[];
    readonly problem: string | undefined;
    busy: (parentId: string) => boolean;
    dismiss(expected: FinishedChildStart): Promise<boolean>;
    retire(expected: AcceptedChildStart, current?: () => boolean): Promise<boolean>;
    start(parentId: string, prepare: () => AgentChildSessionInput): Promise<AcceptedChildStart | RetiredChildStart | undefined>;
    check(parentId: string): Promise<FinishedChildStart | undefined>;
};
