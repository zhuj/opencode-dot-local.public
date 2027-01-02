import { type VNode } from "snabbdom";
import type { Bounds } from "../contracts.js";
import type { EmbeddedContent } from "../embedded-content/contracts.js";
export type MemoryMarkdownReader = (objectId: string, checksum: string, signal: AbortSignal) => Promise<string | undefined>;
export type EmbeddedContentReader = (objectId: string, version: string, signal: AbortSignal) => Promise<EmbeddedContent | string | undefined>;
/** Canvas-local source reads. Occurrences share a request, never persisted body text. */
export declare class EmbeddedMemoryPreviews {
    private readonly read;
    private readonly renderMarkdown;
    private readonly previews;
    private readonly surfaces;
    private readonly waiting;
    private readonly settledWaiters;
    private active;
    private disposed;
    constructor(read: EmbeddedContentReader | undefined, renderMarkdown: (body: string, label: string) => HTMLElement);
    render(objectId: string, checksum: string, label: string, bounds: Bounds, ink: string, kind?: string): VNode;
    private mount;
    private unmount;
    private paint;
    private drain;
    private hasPendingReads;
    /** Export waits for rendered content, including reads queued behind the concurrency limit. */
    whenSettled(timeoutMs?: number): Promise<void>;
    private load;
    dispose(): void;
}
/** Values are text nodes; only explicitly registered narrative sections use sanitized Markdown. */
export declare function embeddedContentElement(content: EmbeddedContent, renderMarkdown: (body: string, label: string) => HTMLElement): HTMLElement;
