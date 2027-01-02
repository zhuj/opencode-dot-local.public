import { type ModelingSystem } from "../subsystems/data-type/modeling-context.ts";
import type { ModelDocument, Profile } from "./contracts.js";
export interface ModelingSceneNode {
    id: string;
    type: string;
    label: string;
    detail: string;
    x: number;
    y: number;
    width: number;
    height: number;
    shape: "card" | "row" | "actor" | "ellipse" | "frame" | "lifeline" | "event" | "execution";
    ownerId?: string;
    indent?: number;
}
export interface ModelingSceneEdge {
    id: string;
    sourceId: string;
    targetId: string;
    label: string;
    points: {
        x: number;
        y: number;
    }[];
    dashed: boolean;
    arrow: "open" | "filled" | "triangle" | "none";
    cardinalities?: [string, string];
    hideLabel?: boolean;
}
export interface ModelingScene {
    renderer: ModelingSystem;
    width: number;
    height: number;
    nodes: ModelingSceneNode[];
    edges: ModelingSceneEdge[];
    notes: string[];
}
export interface ModelingSceneOptions {
    renderer: ModelingSystem;
    entityIds?: ReadonlySet<string>;
    relationshipIds?: ReadonlySet<string>;
    interactionId?: string;
}
export declare function buildModelingScene(document: ModelDocument, profile: Profile, options: ModelingSceneOptions): ModelingScene;
export declare const escapeModelingSvg: (value: string) => string;
/** Escaped, self-contained SVG usable by the live canvas and read-only previews. */
export declare function modelingSceneSvg(scene: ModelingScene): string;
