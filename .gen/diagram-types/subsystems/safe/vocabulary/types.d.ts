import type { NotationEdge, NotationNode, NotationVocabulary } from "../../base/notation.ts";
/** These declarations describe modeled concepts, not persisted safe_* records. */
export interface SafeNode extends Omit<NotationNode, "ports"> {
    category: string;
}
export interface SafeEdge extends NotationEdge {
    category: string;
    description: string;
}
export interface SafeVocabulary extends NotationVocabulary {
    nodeTypes: SafeNode[];
    edgeTypes: SafeEdge[];
}
