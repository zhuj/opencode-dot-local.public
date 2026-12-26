import type { EmbeddedContent, EmbeddedContentContext } from "./contracts.js";
export declare function buildEmbeddedContent(context: EmbeddedContentContext): EmbeddedContent | undefined;
/** Bound one transport even when several individually valid narrative fields are very large. */
export declare function boundEmbeddedContent(content: EmbeddedContent): EmbeddedContent;
