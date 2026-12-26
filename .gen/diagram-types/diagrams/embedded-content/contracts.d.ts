import type { Entity, ModelDocument, NodeType, Profile } from "../contracts.js";
export type ContentOrigin = "authored" | "linked" | "calculated";
export type EmbeddedSection = {
    kind: "markdown";
    title?: string;
    body: string;
    origin?: ContentOrigin;
} | {
    kind: "facts";
    title?: string;
    rows: {
        label: string;
        value: string;
    }[];
    origin?: ContentOrigin;
} | {
    kind: "table";
    title?: string;
    columns: string[];
    rows: string[][];
    total?: number;
    origin?: ContentOrigin;
} | {
    kind: "notice";
    text: string;
};
/** Read-only transport. Source bodies and joined rows are never saved in view hints. */
export interface EmbeddedContent {
    sections: EmbeddedSection[];
}
export interface EmbeddedContentContext {
    document: ModelDocument;
    profile: Profile;
    entity: Entity;
    type: NodeType;
    system: string;
    kind: string;
    source?: {
        object: Record<string, unknown>;
        body: string;
    };
    now?: string;
}
export type EmbeddedContentProvider = (context: EmbeddedContentContext) => EmbeddedContent | undefined;
