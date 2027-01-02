import type { ModelDocument, Operation, Profile, ViewLayoutSettings, ViewProjection } from "./contracts.js";
import type { RouteQuality } from "./typed-layout/route-quality.js";
export declare const readabilityDefaults: (saved?: ViewLayoutSettings) => {
    connectionRouting: "direct" | "perpendicular" | "smooth";
    minimumNodeDistance: number;
    spacing: number;
};
export declare function compareViews(original: ModelDocument, proposed: ModelDocument, profile: Profile, viewId: string): {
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
/** Compare only complete candidates from one recipe. A shorter path never buys a new crossing. */
export declare function readableCandidate(document: ModelDocument, profile: Profile, view: ViewProjection): ((operations: readonly Operation[], quality: RouteQuality) => number[] | undefined) | undefined;
export declare function compareReadability(left: readonly number[], right: readonly number[]): number;
