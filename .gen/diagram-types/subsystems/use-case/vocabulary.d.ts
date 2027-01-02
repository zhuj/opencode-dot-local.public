import type { NotationVocabulary } from "../base/notation.ts";
export declare const USE_CASE_SYSTEM_ID = "use-case";
export declare const USE_CASE_VERSION = "0.1.0";
export declare const USE_CASE_NODE_KINDS: readonly ["actor", "use-case", "system-boundary"];
export type UseCaseNodeKind = (typeof USE_CASE_NODE_KINDS)[number];
export declare const USE_CASE_EDGE_KINDS: readonly ["participates-in", "in-scope", "includes", "extends", "generalizes"];
export type UseCaseEdgeKind = (typeof USE_CASE_EDGE_KINDS)[number];
export declare const USE_CASE_OWNERSHIP_EDGES: readonly [];
export declare const useCaseVocabulary: NotationVocabulary;
