import type { Entity, Relationship } from "../contracts.js";
import type { ContentOrigin, EmbeddedContent, EmbeddedContentContext, EmbeddedSection } from "./contracts.js";
export declare const MAX_EMBEDDED_ROWS = 24;
export declare const MAX_EMBEDDED_TEXT = 32000;
export declare const record: (value: unknown) => Record<string, unknown>;
export declare const array: (value: unknown) => unknown[];
export declare function at(value: unknown, path: string): unknown;
export declare function text(value: unknown): string;
export declare function label(value: string): string;
/** Bounded lists disclose omissions; zero and false remain authored values. */
export declare class ContentBuilder {
    readonly sections: EmbeddedSection[];
    facts(title: string, values: readonly (readonly [string, unknown])[], origin?: ContentOrigin): this;
    fields(title: string, object: unknown, fields: readonly (string | readonly [string, string])[], origin?: ContentOrigin): this;
    markdown(title: string, body: unknown): this;
    table(title: string, columns: string[], rows: readonly (readonly unknown[])[], origin?: ContentOrigin): this;
    notice(message: string): this;
    build(): EmbeddedContent;
}
export declare function nodeIdentity(context: Pick<EmbeddedContentContext, "profile">, entity: Entity): {
    system: string;
    kind: string;
};
export declare function edgeIdentity(context: Pick<EmbeddedContentContext, "profile">, edge: Relationship): {
    system: string;
    kind: string;
};
export declare function edges(context: EmbeddedContentContext, id: string, system: string, kind: string, direction?: "out" | "in" | "both"): Relationship[];
export declare function linked(context: EmbeddedContentContext, id: string, system: string, kind: string, direction?: "out" | "in"): Entity[];
export declare function entityLabel(context: EmbeddedContentContext, id: unknown): string;
/** Native relation fields hold source IDs, not generated diagram IDs. Resolve with the source type. */
export declare function nativeLabel(context: EmbeddedContentContext, sourceType: string, id: unknown): string;
