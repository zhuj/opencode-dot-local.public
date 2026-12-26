import type { GEdge } from "@eclipse-glsp/client";
import type { EdgeRouting, EdgeType, ModelSnapshot, Point, Profile } from "../contracts.js";
import { type DisplayedVersion } from "./bend-gesture.js";
import { type GridSettings } from "./grid.js";
import { WorkspaceNode, WorkspacePort } from "./profile-views.js";
export declare const AUTO_CONNECTION_TYPE = "@auto";
export interface ConnectionEndpoint {
    id: string;
    element: WorkspaceNode | WorkspacePort;
    node: WorkspaceNode;
    entityId: string;
    occurrenceId: string;
    portId?: string;
    direction?: string;
    edgeTypes?: string[];
    point: Point;
    anchor: Point;
}
type AutoEndpoint = Pick<ConnectionEndpoint, "id" | "entityId" | "occurrenceId" | "portId">;
export interface AutoConnectionRequest {
    source: AutoEndpoint;
    target: AutoEndpoint;
    routingPoints: Point[];
    routing?: EdgeRouting;
    routeMode?: "auto" | "manual";
    position: {
        clientX: number;
        clientY: number;
    };
    version: DisplayedVersion;
    signal: AbortSignal;
}
export declare const autoEndpoint: ({ id, entityId, occurrenceId, portId, }: ConnectionEndpoint) => AutoEndpoint;
export interface ConnectionResult {
    allowed: boolean;
    reason?: string;
}
export declare function connectionEndpoint(element: unknown, point?: Point): ConnectionEndpoint | undefined;
export interface CreateConnection {
    kind: "create";
    endpoint: ConnectionEndpoint;
    type: EdgeType;
}
export interface AutoConnection {
    kind: "auto";
    endpoint: ConnectionEndpoint;
}
export interface ReconnectConnection {
    kind: "reconnect";
    edge: GEdge;
    type: EdgeType;
    side: "source" | "target";
    source: ConnectionEndpoint;
    target: ConnectionEndpoint;
}
export declare function creationType(profile: Profile, viewType: string, endpoint: ConnectionEndpoint, preferred?: string): EdgeType | undefined;
export declare function orthogonalConnection(source: ConnectionEndpoint, target: ConnectionEndpoint, waypoints?: Point[], grid?: GridSettings): Point[];
export declare function orthogonalRun(from: Point, to: Point, halfWidth: number, halfHeight: number, grid?: GridSettings): Point[];
export declare function reconnection(profile: Profile, edge: GEdge, side: "source" | "target"): ReconnectConnection | undefined;
export declare function existingEndpoints(connection: CreateConnection | ReconnectConnection, candidate: ConnectionEndpoint): {
    source: ConnectionEndpoint;
    target: ConnectionEndpoint;
};
export declare function validateConnection(modelId: string, viewId: string, connection: CreateConnection | ReconnectConnection, candidate: ConnectionEndpoint, version: DisplayedVersion, signal: AbortSignal, working?: ModelSnapshot, profile?: Profile): Promise<ConnectionResult>;
export {};
