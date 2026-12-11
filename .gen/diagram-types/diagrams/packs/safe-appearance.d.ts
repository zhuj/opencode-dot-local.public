import type { SafeEdge, SafeNode, SafeVocabulary } from "../../subsystems/safe/vocabulary/types.ts";
import type { EdgeType, NodeType, Profile } from "../contracts.js";
export declare function renderSafeNode({ category, ...node }: SafeNode): NodeType;
export declare function renderSafeEdge({ category, ...edge }: SafeEdge): EdgeType;
export declare function renderSafe(vocabulary: SafeVocabulary): Profile;
