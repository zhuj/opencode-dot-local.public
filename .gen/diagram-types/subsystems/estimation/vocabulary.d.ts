import type { PropertySpec } from "../base/notation.ts";
export declare const ESTIMATION_SYSTEM_ID = "estimation";
export declare const ESTIMATION_NODE_KINDS: readonly ["root", "section", "task", "category", "role", "estimate", "note"];
export declare const ESTIMATION_EDGE_KINDS: readonly ["parent-of", "depends-on", "requires", "relates"];
export type EstimationNodeKind = (typeof ESTIMATION_NODE_KINDS)[number];
export type EstimationEdgeKind = (typeof ESTIMATION_EDGE_KINDS)[number];
export declare const estimationDocumentation: {
    label: string;
    url: string;
}[];
export declare const estimationVocabulary: {
    id: string;
    version: string;
    label: string;
    description: string;
    nodeTypes: ({
        id: string;
        label: string;
        description: string;
        properties: {
            description: PropertySpec;
        };
    } | {
        id: string;
        label: string;
        description: string;
        properties: {
            description: PropertySpec;
            optimistic: PropertySpec;
            mostLikely: PropertySpec;
            pessimistic: PropertySpec;
        };
    } | {
        id: string;
        label: string;
        description: string;
        properties: {
            description: PropertySpec;
            kind: {
                type: "enum";
                label: string;
                options: string[];
                default: string;
            };
        };
    })[];
    edgeTypes: ({
        id: string;
        label: string;
        description: string;
        sources: string[];
        targets: string[];
        connections: {
            source: string;
            target: string;
        }[];
        maxIncoming: number;
        properties: {
            order: {
                type: "number";
                label: string;
                minimum: number;
                integer: true;
                description: string;
            };
        };
    } | {
        connections?: undefined;
        maxIncoming?: undefined;
        properties?: undefined;
        id: string;
        label: string;
        description: string;
        sources: ("category" | "estimate" | "note" | "role" | "root" | "section" | "task")[];
        targets: ("category" | "estimate" | "note" | "role" | "root" | "section" | "task")[];
    })[];
    constraints: {
        kind: "forest";
        edgeTypes: string[];
    }[];
};
export interface EstimationTypeIdentity {
    id: string;
    systemId?: string;
    localTypeId?: string;
}
export declare function estimationKind(type: EstimationTypeIdentity | undefined, fallbackSystemId?: string): EstimationNodeKind | undefined;
export declare function estimationRelationshipKind(type: EstimationTypeIdentity | undefined, fallbackSystemId?: string): EstimationEdgeKind | undefined;
