import type { LayoutDirection, RelationDirection } from "./contracts.js";
import { type ForceHierarchyDiagnostics } from "./force-hierarchy.js";
/** In-memory force simulation. Coordinates at the public boundary are node top-lefts. */
export interface ForceLayoutNode {
    id: string;
    x?: number;
    y?: number;
    width?: number;
    height?: number;
    pinned?: boolean;
    /** Extra collision footprint, for named ports or other content outside the body. */
    padding?: {
        left?: number;
        right?: number;
        top?: number;
        bottom?: number;
    };
}
export interface ForceLayoutEdge {
    sourceId: string;
    targetId: string;
    weight?: number;
}
export interface ForceLayoutGraph {
    nodes: readonly ForceLayoutNode[];
    edges: readonly ForceLayoutEdge[];
}
export interface ForcePositionUpdate {
    id: string;
    x?: number;
    y?: number;
    width?: number;
    height?: number;
    padding?: ForceLayoutNode["padding"];
    pinned?: boolean;
}
export interface ForceLayoutOptions {
    minimumNodeDistance: number;
    /** Applied to automatic connections when live placement is routed. */
    minimumNodeEdgeDistance: number;
    minimumEdgeDistance: number;
    /** Saved view pins are optional; explicit session/drag pins in the graph remain exact. */
    respectPins: boolean;
    preserveManualRoutes: boolean;
    mode: "free" | "hierarchical";
    direction: LayoutDirection;
    /** Rank relationships in the selected order without changing stored endpoints. */
    relationDirection: RelationDirection;
    hierarchyForce: number;
    /** Session-only: keep evaluating displacement at useful heat until stable or explicitly stalled. */
    keepSettling: boolean;
    centerForce: number;
    repelForce: number;
    linkForce: number;
    linkDistance: number;
    centerX: number;
    centerY: number;
    damping: number;
    maxVelocity: number;
    cooling: number;
    minAlpha: number;
    minVelocity: number;
    /** Barnes–Hut opening angle. Zero is exact and is intended for small reference comparisons. */
    theta: number;
    collisionPadding: number;
    collisionStrength: number;
    /** Bounds dense/coincident collision work; candidate order rotates on subsequent ticks. */
    maxCollisionNeighbors: number;
    maxTicks: number;
    seed: number;
}
export declare const DEFAULT_FORCE_LAYOUT_OPTIONS: Readonly<ForceLayoutOptions>;
export interface ForceLayoutStats {
    ticks: number;
    alpha: number;
    settled: boolean;
    maxSpeed: number;
    energy: number;
    repulsionVisits: number;
    collisionChecks: number;
    tickMs: number;
    phase: "cooling" | "settling" | "settled" | "stalled";
    /** Automatic heat pulses; manual reheats and configuration changes are not counted. */
    reheatCount: number;
    /** Consecutive quiet ticks measured at useful heat, across complete observation windows. */
    stableWindowTicks: number;
    /** Actual largest node displacement on the latest tick, after coordinate/velocity limits. */
    maxDisplacement: number;
    settleReason?: "cooled" | "stable" | "stalled" | "tick-limit" | "no-movable-nodes";
    /** Structural facts only; this does not certify the number of visible crossings. */
    hierarchy?: ForceHierarchyDiagnostics;
}
export declare const FORCE_SETTLING_WINDOW_TICKS = 24;
export declare const FORCE_SETTLING_STABLE_TICKS: number;
export declare const FORCE_SETTLING_HEAT_FLOOR = 0.15;
export declare const FORCE_SETTLING_REHEAT_ALPHA = 0.3;
/** A final safety stop is reported as a limit, never as measured stability. */
export declare const FORCE_SETTLING_MAX_TICKS = 100000;
export declare function forceLayoutOptions(value?: Partial<ForceLayoutOptions>, previous?: Readonly<ForceLayoutOptions>): ForceLayoutOptions;
export declare class ForceLayoutSimulation {
    readonly ids: readonly string[];
    readonly size: number;
    private optionsValue;
    private readonly indexes;
    private readonly x;
    private readonly y;
    private readonly vx;
    private readonly vy;
    private readonly width;
    private readonly height;
    private readonly left;
    private readonly right;
    private readonly top;
    private readonly bottom;
    private readonly fixed;
    private readonly directions;
    private readonly source;
    private readonly target;
    private readonly weights;
    private readonly degrees;
    private readonly tree;
    private readonly hierarchyEdges;
    private hierarchy?;
    private hierarchyDirty;
    private stack;
    private readonly cells;
    private readonly stepX;
    private readonly stepY;
    private readonly collisionX;
    private readonly collisionY;
    private readonly halfWidth;
    private readonly halfHeight;
    private alpha;
    private ticks;
    private heatTicks;
    private stableTicks;
    private automaticReheats;
    private settlingTicks;
    private quietTicks;
    private windowTicks;
    private windowPeakStep;
    private windowExcursion;
    private windowClipped;
    private readonly windowX;
    private readonly windowY;
    private readonly windowTravel;
    private motionWindows;
    private statsValue;
    constructor(graph: ForceLayoutGraph, options?: Partial<ForceLayoutOptions>);
    get options(): Readonly<ForceLayoutOptions>;
    get stats(): Readonly<ForceLayoutStats>;
    /** Independent, transferable top-left pairs in the same order as ids. */
    positions(): Float32Array;
    configure(options: Partial<ForceLayoutOptions>): void;
    reheat(alpha?: number): void;
    private hasMovableNodes;
    private settleWithoutMotion;
    private resetWindow;
    private resetMotion;
    /** No low-alpha sample can prove stability. Observe both steps and excursions so
     * a node returning to its starting point does not hide an oscillation. */
    private observeMotion;
    updatePositions(updates: readonly ForcePositionUpdate[], reheat?: boolean): void;
    pin(id: string, x?: number, y?: number): void;
    unpin(id: string): void;
    private refreshHierarchy;
    private hierarchyConstraints;
    private repel;
    private links;
    private collisions;
    /** Enforce feasible node gaps without teleporting or changing explicit pins.
     * Soft springs alone can settle a fraction inside a requested minimum. This
     * bounded local projection shares the per-tick displacement limit and lets
     * crowded groups resolve over subsequent frames.
     */
    private enforceNodeDistance;
    tick(count?: number): Readonly<ForceLayoutStats>;
}
