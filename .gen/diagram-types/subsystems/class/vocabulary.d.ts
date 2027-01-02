import type { NotationVocabulary } from "../base/notation.ts";
export declare const CLASS_SYSTEM_ID = "class";
export declare const CLASS_VERSION = "0.1.0";
export declare const CLASS_NODE_KINDS: readonly ["classifier", "property", "operation", "parameter"];
export type ClassNodeKind = (typeof CLASS_NODE_KINDS)[number];
export declare const CLASS_EDGE_KINDS: readonly ["owns-property", "owns-operation", "has-parameter", "property-type", "parameter-type", "generalizes", "realizes", "association"];
export type ClassEdgeKind = (typeof CLASS_EDGE_KINDS)[number];
export declare const CLASS_OWNERSHIP_EDGES: readonly ["owns-property", "owns-operation", "has-parameter"];
export declare const classVocabulary: NotationVocabulary;
