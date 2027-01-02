import type { AgentChildSessionInput } from "../agent/contracts.js";
export type ChildStartLock = <T>(key: string, run: () => T) => Promise<T>;
export type PendingChildStart = {
    kind: "pending";
    parentId: string;
    input: Omit<AgentChildSessionInput, "expectedModelSelection">;
};
export type AcceptedChildStart = {
    kind: "accepted";
    parentId: string;
    childId: string;
    runId: string;
};
export type RetiredChildStart = {
    kind: "retired";
    parentId: string;
    runId?: string;
    childId?: string;
};
export type ChildStart = PendingChildStart | AcceptedChildStart | RetiredChildStart;
export type FinishedChildStart = AcceptedChildStart | RetiredChildStart;
type StoreOptions = {
    key(): string;
    storage(): Pick<Storage, "getItem" | "setItem">;
    lock?: ChildStartLock;
    changed(): void;
};
export declare function createAgentChildStartStore(options: StoreOptions): {
    refresh: () => void;
    transact: <T>(key: string, update: (current: ChildStart[]) => {
        result: T;
        next?: ChildStart[];
    }) => Promise<T>;
    replace: (key: string, expected: ChildStart, next?: ChildStart, current?: () => boolean) => Promise<boolean>;
    readonly records: readonly ChildStart[];
    readonly problem: string | undefined;
};
export {};
