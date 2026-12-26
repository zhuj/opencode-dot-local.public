import { type Bounds, type ModelDocument, type Profile } from "./contracts.js";
export declare const layoutFixes: readonly ["size-peers", "align-domains", "straighten-path", "distribute-x", "distribute-y", "reduce-crossings", "tidy-container", "fit-container", "capability-tiles", "nest-members", "repair-connections"];
export type LayoutFix = (typeof layoutFixes)[number];
export declare function dependencyKeys(document: ModelDocument, profile: Profile, viewId: string, ids: readonly string[]): string[];
/** Plan one presentation-only change. The caller must recheck the original revision on apply. */
export declare function planLayoutFix(document: ModelDocument, profile: Profile, request: {
    viewId: string;
    action: LayoutFix;
    nodeIds: readonly string[];
}): Promise<{
    operations: {
        kind: "updateViewLayout";
        viewId: string;
        nodes?: Record<string, Bounds>;
        edges?: Record<string, import("./contracts.js").EdgeGeometryPatch>;
        settings?: import("./contracts.js").ViewLayoutSettings | null;
        nodeHints?: Record<string, import("./contracts.js").NodeLayoutHint | null>;
    }[];
    proposed: ModelDocument;
    readability: {
        viewId: string;
        complete: boolean;
        before: {
            nodes: number;
            routes: number;
            nodeOverlaps: number;
            routeObstacles: number;
            captionCollisions: number;
            invalidRoutes: number;
            sharedSegments: number;
            crossings: number;
            mainPathCrossings: number;
            backwards: number;
            bends: number;
            length: number;
        };
        after: {
            nodes: number;
            routes: number;
            nodeOverlaps: number;
            routeObstacles: number;
            captionCollisions: number;
            invalidRoutes: number;
            sharedSegments: number;
            crossings: number;
            mainPathCrossings: number;
            backwards: number;
            bends: number;
            length: number;
        };
    };
}>;
