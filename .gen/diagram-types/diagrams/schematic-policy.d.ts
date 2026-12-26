import type { EdgeType, LayoutEdgeRole, NodeLayoutHint, NodeType, Profile, ViewLayoutSettings } from "./contracts.js";
export interface SchematicEdgeRole {
    role: LayoutEdgeRole;
    direction: "forward" | "reverse";
}
export interface SchematicBand {
    id: string;
    order: number;
    annotation?: boolean;
}
/** Only relationships with ownership/decomposition semantics constrain hierarchy. */
export declare function schematicEdgeRole(profile: Profile, type: EdgeType, overrides?: ViewLayoutSettings["edgeRoles"]): SchematicEdgeRole;
export declare function schematicBand(profile: Profile, type: NodeType, hint?: NodeLayoutHint): SchematicBand;
