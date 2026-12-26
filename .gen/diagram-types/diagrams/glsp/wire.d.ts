import { type BpmnTypeIdentity } from "../bpmn-appearance.js";
import type { NodeShape } from "../contracts.js";
export declare const DIAGRAM_TYPE = "local-diagrams";
export declare const nodeType: (type: string) => string;
export declare const edgeType: (type: string) => string;
export declare const PORT_TYPE = "port:platform";
export declare const SMOOTH_ROUTER = "platform-smooth";
export declare const nodeKey: (id: string) => string;
export declare const edgeKey: (id: string) => string;
export declare const portKey: (occurrenceId: string, portId: string) => string;
export declare const endpointKey: (occurrenceId: string, portId?: string) => string;
export declare function decodeEndpointKey(key: string): {
    occurrenceId: string;
    portId?: string;
} | undefined;
export declare const externalUpdateKind = "platformSnapshotChanged";
export declare const NODE_SIZE: {
    readonly width: 172;
    readonly height: 62;
};
export declare const nodeSize: (shape: NodeShape, type?: BpmnTypeIdentity) => {
    width: number;
    height: number;
};
