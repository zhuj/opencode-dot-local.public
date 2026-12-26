import type { EdgeType, Relationship } from "./contracts.js";
export declare function isNativeContainerRelation(type: EdgeType, fallbackSystemId?: string): boolean;
/** Ownership is vocabulary data, not a guess from a label, icon, palette group,
 * or arrow marker. The returned end is the owner, never the member. */
export declare function containerRelationOwner(type: EdgeType | undefined, relation: Relationship, fallbackSystemId?: string, sourceIsContainer?: boolean): "source" | "target" | undefined;
