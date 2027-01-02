import type { Bounds, DiagramDisplayOptions, DiagramView, ModelDocument, NodeType, Point, PortDefinition, PortLayoutHint, Profile } from "./contracts.js";
/** Derived presentation marker; it never belongs to a semantic port source. */
export interface PlacedPort extends PortDefinition {
    layoutSide?: PortDefinition["side"];
    layoutOffset?: number;
}
export interface PortPlacementNode extends Bounds {
    id: string;
    ports?: readonly PortDefinition[];
    portHints?: Readonly<Record<string, PortLayoutHint>>;
}
export interface PortPlacementEdge {
    sourceId: string;
    targetId: string;
    sourcePortId?: string;
    targetPortId?: string;
    routingPoints?: readonly Point[];
}
/** Schema declarations order saved instance ports; removed defaults are never restored. */
export declare function schemaOrderedPorts(ports: readonly PortDefinition[] | undefined, type?: Pick<NodeType, "ports">): PortDefinition[];
/** Presentation only: a strict majority of incident directions chooses left; ties and unused slots choose right. */
export declare function placePorts(nodes: readonly PortPlacementNode[], edges: readonly PortPlacementEdge[]): Map<string, PlacedPort[]>;
/** Resolve the entire projected view before applying preview or selection limits. */
export declare function portsForView(document: ModelDocument, profile: Profile, view: DiagramView, display?: DiagramDisplayOptions): Map<string, PlacedPort[]>;
