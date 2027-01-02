import type { NotationVocabulary } from "../base/notation.ts";
export declare const DATA_TYPE_SYSTEM_ID = "data-type";
export declare const DATA_TYPE_VERSION = "0.1.0";
export declare const DATA_TYPE_NODE_KINDS: readonly ["scalar", "record", "field", "enum", "enum-value", "alias", "collection", "union", "variant"];
export type DataTypeNodeKind = (typeof DATA_TYPE_NODE_KINDS)[number];
export declare const DATA_TYPE_EDGE_KINDS: readonly ["has-field", "field-type", "has-value", "alias-of", "item-type", "key-type", "value-type", "has-variant", "variant-type"];
export type DataTypeEdgeKind = (typeof DATA_TYPE_EDGE_KINDS)[number];
export declare const DATA_TYPE_OWNERSHIP_EDGES: readonly ["has-field", "has-value", "has-variant"];
export declare const dataTypeVocabulary: NotationVocabulary;
