import { type DiagramView, type Entity, type ModelDocument, type NodeOccurrence, type Operation, type PortDefinition, type Profile } from "./contracts.js";
/** Stable preview/persisted identity for one edge label, including repeated appearances. */
export declare function edgeLabelOccurrenceId(edgeOccurrenceId: string): string;
export interface EdgeConnectionEndpoint {
    occurrence: NodeOccurrence;
    entity: Entity;
    port?: PortDefinition;
    /** Present when this endpoint is the join at an edge label. */
    edgeOccurrenceId?: string;
}
/**
 * Resolve node, port and edge-label picks against one current view. New label
 * joins emit presentation operations only: their entity is the canonical,
 * readonly projection of the existing relationship, never a duplicate object.
 */
export declare function createEdgeEndpointResolver(document: ModelDocument, profile: Profile, view: DiagramView): {
    resolve: (key: string) => EdgeConnectionEndpoint; /** Drain each new placement once; one resolver can translate a compound edit. */
    operations: () => Operation[];
};
