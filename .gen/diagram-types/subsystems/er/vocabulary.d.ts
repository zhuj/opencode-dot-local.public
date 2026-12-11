import type { NotationVocabulary } from "../base/notation.ts";
export declare const ER_SYSTEM_ID = "er";
export declare const ER_VERSION = "0.1.0";
export declare const ER_NODE_KINDS: readonly ["entity", "attribute", "key", "key-member", "foreign-key", "foreign-key-member"];
export type ErNodeKind = (typeof ER_NODE_KINDS)[number];
export declare const ER_EDGE_KINDS: readonly ["owns-attribute", "attribute-type", "owns-key", "has-key-member", "key-member-attribute", "owns-foreign-key", "references-key", "has-foreign-key-member", "source-attribute", "target-key-member", "relationship", "implements-relationship"];
export type ErEdgeKind = (typeof ER_EDGE_KINDS)[number];
export declare const ER_OWNERSHIP_EDGES: readonly ["owns-attribute", "owns-key", "has-key-member", "owns-foreign-key", "has-foreign-key-member"];
export declare const erVocabulary: NotationVocabulary;
