import { GGraph, type GModelElement } from "@eclipse-glsp/graph";
import type { DiagramDisplayOptions, DiagramView, ModelSnapshot, Profile } from "../contracts.js";
/** View-scoped presentation cache. Source object identity invalidates semantic
 * content; resolved geometry also captures changes to neighboring port sides. */
export declare class DiagramProjectionCache {
    readonly elements: Map<string, {
        object: object;
        type: object;
        geometry: string;
        element: GModelElement;
    }>;
}
export declare function projectDiagram(snapshot: ModelSnapshot, view: DiagramView, profile: Profile, cache?: DiagramProjectionCache, display?: DiagramDisplayOptions): GGraph;
