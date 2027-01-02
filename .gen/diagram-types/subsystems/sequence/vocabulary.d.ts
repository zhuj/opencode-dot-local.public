import type { NotationVocabulary } from "../base/notation.ts";
export declare const SEQUENCE_SYSTEM_ID = "sequence";
export declare const SEQUENCE_VERSION = "0.1.0";
export declare const SEQUENCE_NODE_KINDS: readonly ["interaction", "lifeline", "event", "execution", "fragment", "operand"];
export type SequenceNodeKind = (typeof SEQUENCE_NODE_KINDS)[number];
export declare const SEQUENCE_EDGE_KINDS: readonly ["has-lifeline", "contains", "has-operand", "on-lifeline", "execution-on", "starts-at", "finishes-at", "precedes", "message", "typed-by", "represents", "executes"];
export type SequenceEdgeKind = (typeof SEQUENCE_EDGE_KINDS)[number];
export declare const SEQUENCE_OWNERSHIP_EDGES: readonly ["has-lifeline", "contains", "has-operand"];
export declare const sequenceVocabulary: NotationVocabulary;
