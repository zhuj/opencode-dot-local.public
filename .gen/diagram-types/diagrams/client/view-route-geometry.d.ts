import { type ViewGroupFrame } from "../container-presentation.js";
import type { ConnectionLayoutPreferences, EdgeOccurrence, ModelDocument, NodeOccurrence, NodeType, Point, PortDefinition } from "../contracts.js";
import { type PortTab } from "../port-geometry.js";
export declare function viewRoutePort(ports: ReadonlyMap<string, readonly PortDefinition[]>, node: NodeOccurrence, portId: string | undefined): PortTab | undefined;
/** Full endpoint-to-endpoint polyline used by both preview drawing and raw length measurements. */
export declare function viewRoutePoints(model: ModelDocument, edge: EdgeOccurrence, source: NodeOccurrence, target: NodeOccurrence, ports: ReadonlyMap<string, readonly PortDefinition[]>, sourceType?: NodeType, targetType?: NodeType, preferences?: ConnectionLayoutPreferences, groups?: ReadonlyMap<string, ViewGroupFrame>): Point[];
