import type { PortSemantics, Properties } from "../base/notation.ts";
import type { AssertionAnnotation } from "../semantics/contracts.ts";
/** Source-level values, independent of any diagram, renderer or editor. */
export type JsonValue = string | number | boolean | null | JsonValue[] | {
    [key: string]: JsonValue;
};
export type ObjectMetadata = Record<string, JsonValue>;
export type ObjectTags = Record<string, string>;
export interface FlexCard {
    type: string;
    card: ObjectMetadata;
    /** Omission means version 1. */
    schemaVersion?: number;
    updatedAt?: string;
}
export interface FlexCardType {
    name?: string;
    /** Omission means version 1; cards must name the same effective version. */
    version?: number;
    /** With either binding present, only explicitly listed kinds and types are allowed. */
    nodeTypes?: string[];
    edgeTypes?: string[];
    /** JSON Schema draft-07, with local references and supported formats. */
    schema: ObjectMetadata;
}
export interface ObjectAttributes {
    metadata?: ObjectMetadata;
    tags?: ObjectTags;
    flex?: FlexCard[];
}
/** One stable semantic identity. The qualified type selects its strict domain schema. */
export interface DomainNode<Port extends PortSemantics = PortSemantics> extends ObjectAttributes {
    id: string;
    type: string;
    label: string;
    properties: Properties;
    ports?: Port[];
}
/** Relationships are source objects too; endpoints never refer to view occurrence IDs. */
export interface DomainEdge extends ObjectAttributes {
    id: string;
    type: string;
    sourceId: string;
    targetId: string;
    sourcePortId?: string;
    targetPortId?: string;
    label?: string;
    properties: Properties;
    /** Evidence and conditions belong to this relationship's stable semantic identity. */
    assertion?: AssertionAnnotation;
}
/** Views have a model-scoped address; names and positions are not part of identity. */
export type DomainObjectReference = {
    kind: "node" | "edge";
    id: string;
} | {
    kind: "view";
    modelId: string;
    viewId: string;
};
