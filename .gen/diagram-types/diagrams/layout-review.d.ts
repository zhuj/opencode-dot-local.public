import type { ModelDocument, Profile } from "./contracts.js";
import type { LayoutFix } from "./layout-fixes.js";
export type LayoutFinding = {
    code: string;
    severity: "error" | "warning" | "info";
    message: string;
    targets: string[];
    protected: boolean;
    /** Diagnostic evidence only; these nodes are not repair targets. */
    obstacles?: {
        nodeIds: string[];
        omitted: number;
    };
    fix?: {
        action: LayoutFix;
        nodeIds: string[];
    };
};
/** Presentation audit, never a semantic validation verdict or permission to move a node. */
export declare function reviewLayout(document: ModelDocument, profile: Profile, viewId: string): {
    complete: boolean;
    metrics: {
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
    findings: LayoutFinding[];
    omitted: number;
};
/** Keep crossing identities independent of the truncated diagnostic list. */
export declare function inspectLayout(document: ModelDocument, profile: Profile, viewId: string): {
    report: {
        complete: boolean;
        metrics: {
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
        findings: LayoutFinding[];
        omitted: number;
    };
    crossedEdges: Set<string>;
    groups: undefined;
} | {
    report: {
        complete: boolean;
        metrics: {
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
        findings: LayoutFinding[];
        omitted: number;
    };
    crossedEdges: Set<string>;
    groups: import("./layout-groups.js").LayoutGroups;
};
