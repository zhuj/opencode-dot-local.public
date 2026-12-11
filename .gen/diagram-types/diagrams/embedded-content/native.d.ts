import type { EmbeddedContent, EmbeddedContentContext } from "./contracts.js";
/** Native templates select schema-owned fields; arbitrary metadata and claim tokens are excluded. */
export declare function nativeEmbeddedContent(context: EmbeddedContentContext): EmbeddedContent | undefined;
