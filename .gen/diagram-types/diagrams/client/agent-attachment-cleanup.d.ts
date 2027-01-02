import type { AgentDiagramAttachment } from "../agent/contracts.js";
type Request = <T>(path: string, body?: unknown, method?: string) => Promise<T>;
type StorageAccess = Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">;
export declare const AGENT_ATTACHMENT_CLEANUP_LIMIT = 128;
export interface AgentAttachmentCleanupCandidate {
    id: string;
    /** A discarded draft ID is retained before its host lookup has completed. */
    digest?: string;
    requestId: string;
    createdAt: number;
    attempted: boolean;
}
export interface AgentAttachmentCleanupOptions {
    request: Request;
    /** The existing workspace draft key. Cleanup metadata uses a separate suffix. */
    storageKey(): string;
    referencedIds(): ReadonlySet<string>;
    report(error: unknown): void;
    announce(message: string): void;
    storage?: StorageAccess;
    /** Browser integration adds coordinated per-tab reservations before cleanup is enabled. */
    reservedIds?(): ReadonlySet<string>;
    changed?(): void;
}
export interface AgentAttachmentCleanupResult {
    removed: number;
    alreadyRemoved: number;
    inUse: number;
    protected: number;
    failed: number;
    retained: number;
}
/**
 * Separate keys prevent one tab's draft save from overwriting another tab's
 * protection. There is no expiry: a crashed tab can conservatively retain
 * references until that tab identity is restored and safely reclaimed.
 */
export declare class AgentAttachmentReferenceReservations {
    private readonly options;
    private claimed;
    constructor(options: {
        storage: StorageAccess;
        storageKey: string;
        tabId: string;
        ownerId: string;
        referencedIds(): ReadonlySet<string>;
        reclaim?: boolean;
    });
    private prefix;
    private key;
    private read;
    private records;
    sync(): void;
    protectedIds(): ReadonlySet<string>;
    release(): void;
}
/** Conservatively protect persisted drafts, including pending requests and older drafts. */
export declare function readProtectedAgentAttachmentIds(raw: string | null): ReadonlySet<string>;
/** No timer, constructor, reload, or remember operation dispatches a deletion. */
export declare class AgentAttachmentCleanupQueue {
    private readonly options;
    private active;
    private disposed;
    constructor(options: AgentAttachmentCleanupOptions);
    get busy(): boolean;
    private storage;
    private read;
    private save;
    private protectedIds;
    entries(): AgentAttachmentCleanupCandidate[];
    inspect(): {
        count: number;
        available: number;
        protected: number;
        error?: string;
    };
    private rememberReference;
    remember(record: Pick<AgentDiagramAttachment, "id" | "digest">): boolean;
    private resolveReference;
    /** Persist discarded IDs before the first await; a failed host lookup can be retried explicitly after reload. */
    rememberIds(ids: readonly string[]): Promise<void>;
    private forget;
    cleanup(): Promise<AgentAttachmentCleanupResult>;
    dispose(): void;
}
export declare function createAgentAttachmentCleanup(options: AgentAttachmentCleanupOptions): {
    element: HTMLElement;
    render: () => void;
    remember(record: Pick<AgentDiagramAttachment, "id" | "digest">): boolean;
    rememberIds(ids: readonly string[]): Promise<void>;
    dispose(): void;
};
export {};
