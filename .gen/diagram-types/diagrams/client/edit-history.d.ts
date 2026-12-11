import type { ModelSnapshot, Operation, Profile } from "../contracts.js";
import type { IdleWorkScope } from "./idle-work.js";
/** Browser-session history of acknowledged local writes, never inferred broadcasts. */
export declare class EditHistory {
    private changed;
    private notify;
    private work;
    private entries;
    private cursor;
    private boundary?;
    private observed?;
    private pending;
    private acknowledged;
    private replayToken?;
    private measurements;
    private optimistic;
    private activeReplay?;
    private localReplays;
    constructor(changed: () => void, notify: (message: string) => void, work: IdleWorkScope);
    get canUndo(): boolean;
    get canRedo(): boolean;
    get undoLabel(): string;
    get redoLabel(): string;
    observe(snapshot: ModelSnapshot): void;
    /** Record local acceptance immediately, without waiting for source/index acknowledgement. */
    local(id: string, before: ModelSnapshot, after: ModelSnapshot, operations: readonly Operation[], label?: string): void;
    /** Record an exact server command receipt, never a later unassociated read. */
    committed(before: ModelSnapshot, after: ModelSnapshot, label?: string): void;
    /** Called by local submit admission when an Undo/Redo is queued without adding history. */
    replayAccepted(id: string): void;
    begin(id: string, before: ModelSnapshot, label?: string): void;
    accept(id: string, beforeChecksum: string, after: ModelSnapshot, authoritativeBefore?: ModelSnapshot): void;
    reject(id: string): void;
    replay(direction: "undo" | "redo", current: ModelSnapshot, profile: Profile, submit: (operations: Operation[], base: ModelSnapshot) => Promise<ModelSnapshot | undefined>, cancel?: (id: string) => ModelSnapshot | undefined): Promise<void>;
    reset(snapshot?: ModelSnapshot): void;
    private rebaseFollowing;
    private rebaseFrom;
    private replayLocal;
    private takePending;
    private rememberAcknowledgement;
    private settle;
    private append;
    private scheduleBudget;
}
