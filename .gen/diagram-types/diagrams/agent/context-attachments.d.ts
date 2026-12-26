import type { ModelService } from "../service.js";
import { type AgentContext, type AgentDiagramAttachment } from "./contracts.js";
/** Resolve saved editor occurrences, never graph objects or SVG supplied by the browser. */
export declare function editorAttachmentAccess(service: Pick<ModelService, "getModel" | "getModelProfile">): {
    captureContext(context: AgentContext): Promise<Record<string, unknown>>;
    resolveAttachment(input: {
        context: AgentContext;
        label?: string;
    }): Promise<{
        context: {
            modelId: string;
            viewId: string;
            viewName?: string;
            revision: number;
            checksum: string;
            nodeIds?: string[];
            edgeIds?: string[];
            capturedAt: string;
            scope?: import("./contracts.js").AgentCaptureScope;
            freshness: "exact" | "latest";
        };
        snapshot: {
            kind: string;
            modelName: string;
            viewName: string;
            source: {
                modelId: string;
                viewId: string;
                revision: number;
                checksum: string;
                nodeIds: string[];
                edgeIds: string[];
                capturedAt: string;
                scope?: import("./contracts.js").AgentCaptureScope | undefined;
            };
            graph: {
                scope: string;
                viewTypeId: string;
                nodes: {
                    occurrenceId: string;
                    entityId: string;
                    type: string;
                    label: string | undefined;
                    selected: boolean;
                    includedForEdge: boolean;
                    includedForViewportEdge?: boolean | undefined;
                    bounds: {
                        x: number;
                        y: number;
                        width: number;
                        height: number;
                    };
                    properties: unknown;
                    ports: unknown;
                    attributes: unknown;
                }[];
                edges: {
                    occurrenceId: string;
                    relationshipId: string;
                    type: string;
                    sourceOccurrenceId: string;
                    targetOccurrenceId: string;
                    sourceId: string;
                    targetId: string;
                    label: string | undefined;
                    selected: boolean;
                    properties: unknown;
                    attributes: unknown;
                }[];
                boundary: {
                    occurrenceId: string;
                    relationshipId: string;
                    type: string;
                    sourceOccurrenceId: string;
                    targetOccurrenceId: string;
                    sourceId: string;
                    targetId: string;
                    label: string | undefined;
                    selected: boolean;
                    properties: unknown;
                    attributes: unknown;
                }[];
                counts: {
                    nodes: number;
                    edges: number;
                    viewNodes: number;
                    viewEdges: number;
                    selectedNodes: number;
                    selectedEdges: number;
                    boundary: number;
                };
                truncated: boolean;
                propertiesMayBeTruncated: boolean;
                propertyByteLimit: number;
                omissions: {
                    nodes: number;
                    edges: number;
                    boundary: number;
                    properties: number;
                    labels: number;
                    selectedNodes: number;
                    selectedEdges: number;
                };
            };
            preview: {
                svg: string;
                omittedNodes: number;
                omittedEdges: number;
                renderer: string;
                truncated: boolean;
            };
            link: {
                modelId: string;
                viewId: string;
                nodeIds: string[];
                edgeIds: string[];
            };
            instructions: string;
        };
        sourceDigest: string;
        label: string;
    }>;
    validateAttachment(attachment: AgentDiagramAttachment): Promise<void>;
};
