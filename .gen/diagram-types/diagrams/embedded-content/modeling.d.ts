import type { EmbeddedContent, EmbeddedContentContext } from "./contracts.js";
/** Member-only and tiny notation elements deliberately keep their compact representation. */
export declare const MODELING_EMBEDDED_KINDS: Readonly<Record<string, readonly string[]>>;
export declare function modelingEmbeddedContent(context: EmbeddedContentContext): EmbeddedContent | undefined;
