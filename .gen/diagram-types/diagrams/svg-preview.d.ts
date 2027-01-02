import type { DiagramDisplayOptions, Entity, ModelSnapshot, Profile, ViewProjection } from "./contracts.js";
import { buildModelingScene } from "./modeling-scene.js";
/** Bounded, dependency-free SVG using the editor's shells, ports, routes and markers. No layout writes. */
export declare function renderViewSvg(snapshot: ModelSnapshot, profile: Profile, view: ViewProjection, maxBytes?: number, display?: DiagramDisplayOptions, options?: {
    embedded?: boolean;
    maxNodes?: number;
    maxEdges?: number;
    fullCaptions?: boolean;
}): {
    svg: string;
    nodes: number;
    edges: number;
    omittedNodes: number;
    omittedEdges: number;
    renderer: string;
};
export interface ReferencedViewPreview {
    href?: string;
    caption: string;
    state: "ready" | "external" | "unavailable" | "cycle";
}
export interface ReferencedTargetImage {
    svg: string;
    omittedNodes: number;
    omittedEdges: number;
    renderer: string;
}
export type ReferencedTargetRenderer = (snapshot: ModelSnapshot, profile: Profile, target: ViewProjection, maxBytes?: number) => ReferencedTargetImage;
/** A failed native scene can still have a valid bounded graph projection. Both fallbacks are disclosed. */
export declare function renderReferencedTarget(snapshot: ModelSnapshot, profile: Profile, target: ViewProjection, maxBytes?: number, buildScene?: typeof buildModelingScene): ReferencedTargetImage;
/** One level only: target references are cards. No target query refresh or layout writes. */
export declare function referencedViewPreview(snapshot: ModelSnapshot, profile: Profile, parentViewId: string, entity: Entity, allowExternal?: boolean, renderTarget?: ReferencedTargetRenderer): ReferencedViewPreview;
