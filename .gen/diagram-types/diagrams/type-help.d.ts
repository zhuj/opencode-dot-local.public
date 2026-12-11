import { type DocumentationLink, type EdgeType, type NodeType, type Properties, type PropertySpec } from "./contracts.js";
export interface HelpContent {
    title: string;
    summary: string;
    details: string[];
    links: DocumentationLink[];
    badge?: string;
}
type HelpType = NodeType | EdgeType;
type Kind = "node" | "edge";
export declare function typeHelp(type: HelpType, kind: Kind): HelpContent;
/** Describe the proposed relationship in its stored endpoint order. */
export declare function relationshipHelp(type: EdgeType, sourceLabel: string, targetLabel: string, properties?: Properties): HelpContent;
export declare function propertyHelp(key: string, spec: PropertySpec, type?: HelpType): HelpContent;
export {};
