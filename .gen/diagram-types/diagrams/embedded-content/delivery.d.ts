import type { EmbeddedContent, EmbeddedContentContext } from "./contracts.js";
export declare const DELIVERY_EMBEDDED_KINDS: Readonly<Record<string, readonly string[]>>;
export declare function deliveryEmbeddedContent(context: EmbeddedContentContext): EmbeddedContent | undefined;
