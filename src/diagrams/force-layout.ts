import {
  DEFAULT_MINIMUM_EDGE_DISTANCE,
  DEFAULT_MINIMUM_NODE_DISTANCE,
  DEFAULT_MINIMUM_NODE_EDGE_DISTANCE,
  DEFAULT_RELATION_DIRECTION,
  MAX_EDGE_DISTANCE,
  MAX_NODE_DISTANCE,
  MAX_NODE_EDGE_DISTANCE,
  MIN_EDGE_DISTANCE,
  MIN_NODE_DISTANCE,
  MIN_NODE_EDGE_DISTANCE,
} from "./connection-preferences.js";
import type { LayoutDirection, RelationDirection } from "./contracts.js";
import {
  type ForceHierarchyDiagnostics,
  type ForceHierarchyPlan,
  forceHierarchyPlan,
} from "./force-hierarchy.js";

/** In-memory force simulation. Coordinates at the public boundary are node top-lefts. */
export interface ForceLayoutNode {
  id: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  pinned?: boolean;
  /** Extra collision footprint, for named ports or other content outside the body. */
  padding?: { left?: number; right?: number; top?: number; bottom?: number };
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

export const DEFAULT_FORCE_LAYOUT_OPTIONS: Readonly<ForceLayoutOptions> = Object.freeze({
  minimumNodeDistance: DEFAULT_MINIMUM_NODE_DISTANCE,
  minimumNodeEdgeDistance: DEFAULT_MINIMUM_NODE_EDGE_DISTANCE,
  minimumEdgeDistance: DEFAULT_MINIMUM_EDGE_DISTANCE,
  respectPins: false,
  preserveManualRoutes: false,
  mode: "free",
  direction: "right",
  relationDirection: DEFAULT_RELATION_DIRECTION,
  hierarchyForce: 0.12,
  keepSettling: false,
  centerForce: 0.002,
  repelForce: 1600,
  linkForce: 0.08,
  linkDistance: 240,
  centerX: 0,
  centerY: 0,
  damping: 0.72,
  maxVelocity: 28,
  cooling: 0.018,
  minAlpha: 0.003,
  minVelocity: 0.08,
  theta: 0.85,
  collisionPadding: 12,
  collisionStrength: 0.7,
  maxCollisionNeighbors: 96,
  maxTicks: 1400,
  seed: 1,
});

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

export const FORCE_SETTLING_WINDOW_TICKS = 24;
export const FORCE_SETTLING_STABLE_TICKS = FORCE_SETTLING_WINDOW_TICKS * 2;
export const FORCE_SETTLING_HEAT_FLOOR = 0.15;
export const FORCE_SETTLING_REHEAT_ALPHA = 0.3;
/** A final safety stop is reported as a limit, never as measured stability. */
export const FORCE_SETTLING_MAX_TICKS = 100_000;
const stallWindowCount = 6;

interface MotionWindow {
  peakStep: number;
  excursion: number;
  returnRatio: number;
  clipped: boolean;
}

const finite = (value: unknown, fallback: number) =>
  typeof value === "number" && Number.isFinite(value) ? value : fallback;
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
const coordinate = (value: number) => clamp(value, -1e8, 1e8);

export function forceLayoutOptions(
  value: Partial<ForceLayoutOptions> = {},
  previous = DEFAULT_FORCE_LAYOUT_OPTIONS,
): ForceLayoutOptions {
  const number = (
    key: Exclude<
      keyof ForceLayoutOptions,
      | "keepSettling"
      | "respectPins"
      | "preserveManualRoutes"
      | "mode"
      | "direction"
      | "relationDirection"
    >,
    low: number,
    high: number,
  ) => clamp(finite(value[key], previous[key]), low, high);
  return {
    minimumNodeDistance: number("minimumNodeDistance", MIN_NODE_DISTANCE, MAX_NODE_DISTANCE),
    minimumNodeEdgeDistance: number(
      "minimumNodeEdgeDistance",
      MIN_NODE_EDGE_DISTANCE,
      MAX_NODE_EDGE_DISTANCE,
    ),
    minimumEdgeDistance: number("minimumEdgeDistance", MIN_EDGE_DISTANCE, MAX_EDGE_DISTANCE),
    respectPins: typeof value.respectPins === "boolean" ? value.respectPins : previous.respectPins,
    preserveManualRoutes:
      typeof value.preserveManualRoutes === "boolean"
        ? value.preserveManualRoutes
        : previous.preserveManualRoutes,
    mode: value.mode === "free" || value.mode === "hierarchical" ? value.mode : previous.mode,
    direction:
      value.direction === "right" ||
      value.direction === "left" ||
      value.direction === "down" ||
      value.direction === "up"
        ? value.direction
        : previous.direction,
    relationDirection:
      value.relationDirection === "forward" || value.relationDirection === "reverse"
        ? value.relationDirection
        : previous.relationDirection,
    hierarchyForce: number("hierarchyForce", 0, 2),
    keepSettling:
      typeof value.keepSettling === "boolean" ? value.keepSettling : previous.keepSettling,
    centerForce: number("centerForce", 0, 2),
    repelForce: number("repelForce", 0, 1e6),
    linkForce: number("linkForce", 0, 2),
    linkDistance: number("linkDistance", 1, 1e6),
    centerX: number("centerX", -1e8, 1e8),
    centerY: number("centerY", -1e8, 1e8),
    damping: number("damping", 0, 0.99),
    maxVelocity: number("maxVelocity", 0.01, 1000),
    cooling: number("cooling", 0.0001, 0.99),
    minAlpha: number("minAlpha", 0.00001, 0.9),
    minVelocity: number("minVelocity", 0.00001, 20),
    theta: number("theta", 0, 2),
    collisionPadding: number("collisionPadding", 0, 1000),
    collisionStrength: number("collisionStrength", 0, 1),
    maxCollisionNeighbors: Math.round(number("maxCollisionNeighbors", 4, 1024)),
    maxTicks: Math.round(number("maxTicks", 1, 100_000)),
    seed: Math.round(number("seed", 0, 0xffffffff)),
  };
}

function hash(value: string, seed: number): number {
  let result = (2166136261 ^ seed) >>> 0;
  for (let index = 0; index < value.length; index++)
    result = Math.imul(result ^ value.charCodeAt(index), 16777619) >>> 0;
  result ^= result >>> 16;
  return result >>> 0;
}

/** Typed-array quadtree rebuilt in place. Coincident buckets have bounded traversal. */
class QuadTree {
  count = 0;
  private capacity = 0;
  x = new Float64Array(0);
  y = new Float64Array(0);
  size = new Float64Array(0);
  mass = new Uint32Array(0);
  sumX = new Float64Array(0);
  sumY = new Float64Array(0);
  head = new Int32Array(0);
  leaf = new Uint8Array(0);
  children = new Int32Array(0);
  readonly next: Int32Array;

  constructor(
    private readonly positionsX: Float64Array,
    private readonly positionsY: Float64Array,
  ) {
    this.next = new Int32Array(positionsX.length);
  }

  private grow(): void {
    this.capacity = Math.max(64, this.capacity * 2);
    const grow = <T extends Float64Array | Uint32Array | Int32Array | Uint8Array>(
      array: T,
      size = this.capacity,
    ): T => {
      const result = new (array.constructor as { new (length: number): T })(size);
      result.set(array);
      return result;
    };
    this.x = grow(this.x);
    this.y = grow(this.y);
    this.size = grow(this.size);
    this.mass = grow(this.mass);
    this.sumX = grow(this.sumX);
    this.sumY = grow(this.sumY);
    this.head = grow(this.head);
    this.leaf = grow(this.leaf);
    this.children = grow(this.children, this.capacity * 4);
  }

  private create(x: number, y: number, size: number): number {
    if (this.count === this.capacity) this.grow();
    const quad = this.count++;
    this.x[quad] = x;
    this.y[quad] = y;
    this.size[quad] = size;
    this.mass[quad] = 0;
    this.sumX[quad] = 0;
    this.sumY[quad] = 0;
    this.head[quad] = -1;
    this.leaf[quad] = 1;
    this.children.fill(-1, quad * 4, quad * 4 + 4);
    return quad;
  }

  private child(quad: number, point: number): number {
    const half = this.size[quad] / 2;
    const right = this.positionsX[point] >= this.x[quad] + half ? 1 : 0;
    const bottom = this.positionsY[point] >= this.y[quad] + half ? 1 : 0;
    const slot = quad * 4 + right + bottom * 2;
    let child = this.children[slot];
    if (child === -1) {
      child = this.create(this.x[quad] + right * half, this.y[quad] + bottom * half, half);
      this.children[slot] = child;
    }
    return child;
  }

  private insert(point: number, quad: number, depth: number): void {
    this.mass[quad]++;
    this.sumX[quad] += this.positionsX[point];
    this.sumY[quad] += this.positionsY[point];
    if (!this.leaf[quad]) {
      this.insert(point, this.child(quad, point), depth + 1);
      return;
    }
    this.next[point] = this.head[quad];
    this.head[quad] = point;
    if (this.mass[quad] <= 4 || depth >= 24 || this.size[quad] < 0.0001) return;
    const first = this.head[quad];
    this.head[quad] = -1;
    this.leaf[quad] = 0;
    let current = first;
    while (current !== -1) {
      const next = this.next[current];
      this.insert(current, this.child(quad, current), depth + 1);
      current = next;
    }
  }

  build(): void {
    this.count = 0;
    const length = this.positionsX.length;
    if (!length) return;
    let minX = Infinity,
      minY = Infinity,
      maxX = -Infinity,
      maxY = -Infinity;
    for (let index = 0; index < length; index++) {
      const x = this.positionsX[index],
        y = this.positionsY[index];
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
    }
    this.create(minX - 0.01, minY - 0.01, Math.max(1, maxX - minX, maxY - minY) + 0.02);
    for (let index = 0; index < length; index++) this.insert(index, 0, 0);
  }
}

export class ForceLayoutSimulation {
  readonly ids: readonly string[];
  readonly size: number;
  private optionsValue: ForceLayoutOptions;
  private readonly indexes: Map<string, number>;
  private readonly x: Float64Array;
  private readonly y: Float64Array;
  private readonly vx: Float64Array;
  private readonly vy: Float64Array;
  private readonly width: Float64Array;
  private readonly height: Float64Array;
  private readonly left: Float64Array;
  private readonly right: Float64Array;
  private readonly top: Float64Array;
  private readonly bottom: Float64Array;
  private readonly fixed: Uint8Array;
  private readonly directions: Float64Array;
  private readonly source: Uint32Array;
  private readonly target: Uint32Array;
  private readonly weights: Float64Array;
  private readonly degrees: Uint32Array;
  private readonly tree: QuadTree;
  private readonly hierarchyEdges: readonly ForceLayoutEdge[];
  private hierarchy?: ForceHierarchyPlan;
  private hierarchyDirty = true;
  private stack = new Int32Array(64);
  private readonly cells = new Map<string, number[]>();
  private readonly stepX: Float64Array;
  private readonly stepY: Float64Array;
  private readonly collisionX: Float64Array;
  private readonly collisionY: Float64Array;
  private readonly halfWidth: Float64Array;
  private readonly halfHeight: Float64Array;
  private alpha = 1;
  private ticks = 0;
  private heatTicks = 0;
  private stableTicks = 0;
  private automaticReheats = 0;
  private settlingTicks = 0;
  private quietTicks = 0;
  private windowTicks = 0;
  private windowPeakStep = 0;
  private windowExcursion = 0;
  private windowClipped = false;
  private readonly windowX: Float64Array;
  private readonly windowY: Float64Array;
  private readonly windowTravel: Float64Array;
  private motionWindows: MotionWindow[] = [];
  private statsValue: ForceLayoutStats = {
    ticks: 0,
    alpha: 1,
    settled: false,
    maxSpeed: 0,
    energy: 0,
    repulsionVisits: 0,
    collisionChecks: 0,
    tickMs: 0,
    phase: "cooling",
    reheatCount: 0,
    stableWindowTicks: 0,
    maxDisplacement: 0,
  };

  constructor(graph: ForceLayoutGraph, options: Partial<ForceLayoutOptions> = {}) {
    this.optionsValue = forceLayoutOptions(options);
    this.ids = graph.nodes.map((node) => node.id);
    this.size = this.ids.length;
    this.indexes = new Map(this.ids.map((id, index) => [id, index]));
    if (this.indexes.size !== this.size) throw new Error("Force-layout node IDs must be unique.");
    const doubles = () => new Float64Array(this.size);
    this.x = doubles();
    this.y = doubles();
    this.vx = doubles();
    this.vy = doubles();
    this.stepX = doubles();
    this.stepY = doubles();
    this.windowX = doubles();
    this.windowY = doubles();
    this.windowTravel = doubles();
    this.width = doubles();
    this.height = doubles();
    this.left = doubles();
    this.right = doubles();
    this.top = doubles();
    this.bottom = doubles();
    this.collisionX = doubles();
    this.collisionY = doubles();
    this.halfWidth = doubles();
    this.halfHeight = doubles();
    this.fixed = new Uint8Array(this.size);
    this.directions = doubles();
    this.degrees = new Uint32Array(this.size);
    const seed = this.optionsValue.seed;
    graph.nodes.forEach((node, index) => {
      const angle = (hash(node.id, seed) / 0xffffffff) * Math.PI * 2;
      this.directions[index] = angle;
      this.width[index] = clamp(finite(node.width, 160), 1, 100_000);
      this.height[index] = clamp(finite(node.height, 72), 1, 100_000);
      // Missing positions receive deterministic phyllotactic starts; saved positions are respected exactly.
      const radius = Math.sqrt(index + 0.5) * 90;
      const spiral = index * Math.PI * (3 - Math.sqrt(5)) + angle * 0.1;
      this.x[index] = coordinate(
        finite(
          node.x,
          this.optionsValue.centerX + radius * Math.cos(spiral) - this.width[index] / 2,
        ) +
          this.width[index] / 2,
      );
      this.y[index] = coordinate(
        finite(
          node.y,
          this.optionsValue.centerY + radius * Math.sin(spiral) - this.height[index] / 2,
        ) +
          this.height[index] / 2,
      );
      this.fixed[index] = node.pinned ? 1 : 0;
      for (const side of ["left", "right", "top", "bottom"] as const)
        this[side][index] = clamp(finite(node.padding?.[side], 0), 0, 100_000);
    });
    const edges = graph.edges.flatMap((edge) => {
      const source = this.indexes.get(edge.sourceId),
        target = this.indexes.get(edge.targetId);
      return source === undefined || target === undefined || source === target
        ? []
        : [{ source, target, weight: clamp(finite(edge.weight, 1), 0, 100) }];
    });
    this.source = Uint32Array.from(edges.map((edge) => edge.source));
    this.target = Uint32Array.from(edges.map((edge) => edge.target));
    this.weights = Float64Array.from(edges.map((edge) => edge.weight));
    this.hierarchyEdges = graph.edges.map((edge) => ({ ...edge }));
    for (const edge of edges) {
      this.degrees[edge.source]++;
      this.degrees[edge.target]++;
    }
    this.tree = new QuadTree(this.x, this.y);
    this.refreshHierarchy();
    this.resetMotion();
    this.statsValue.phase = this.optionsValue.keepSettling ? "settling" : "cooling";
    if (!this.hasMovableNodes()) this.settleWithoutMotion();
  }

  get options(): Readonly<ForceLayoutOptions> {
    return { ...this.optionsValue };
  }
  get stats(): Readonly<ForceLayoutStats> {
    return {
      ...this.statsValue,
      ...(this.hierarchy ? { hierarchy: { ...this.hierarchy.diagnostics } } : {}),
    };
  }

  /** Independent, transferable top-left pairs in the same order as ids. */
  positions(): Float32Array {
    const positions = new Float32Array(this.size * 2);
    for (let index = 0; index < this.size; index++) {
      positions[index * 2] = this.x[index] - this.width[index] / 2;
      positions[index * 2 + 1] = this.y[index] - this.height[index] / 2;
    }
    return positions;
  }

  configure(options: Partial<ForceLayoutOptions>): void {
    const wasKeeping = this.optionsValue.keepSettling;
    this.optionsValue = forceLayoutOptions(options, this.optionsValue);
    if (
      [
        "mode",
        "direction",
        "relationDirection",
        "linkDistance",
        "minimumNodeDistance",
        "collisionPadding",
        "centerX",
        "centerY",
      ].some((key) => key in options)
    )
      this.hierarchyDirty = true;
    if (this.optionsValue.mode === "free") this.hierarchy = undefined;
    if (Object.keys(options).some((key) => key !== "keepSettling")) this.reheat(0.65);
    else if (!wasKeeping && this.optionsValue.keepSettling)
      this.reheat(FORCE_SETTLING_REHEAT_ALPHA);
    else if (wasKeeping && !this.optionsValue.keepSettling) {
      // Disarming is not an input force. Keep the exact heat and velocities so
      // the current run can cool naturally, and a settled run remains asleep.
      this.resetMotion();
      this.statsValue = {
        ...this.statsValue,
        stableWindowTicks: 0,
        phase: this.statsValue.settled ? this.statsValue.phase : "cooling",
      };
    }
  }

  reheat(alpha = 0.75): void {
    if (!this.hasMovableNodes()) {
      this.settleWithoutMotion();
      return;
    }
    this.alpha = Math.max(this.alpha, clamp(finite(alpha, 0.75), 0.01, 1));
    this.heatTicks = 0;
    this.stableTicks = 0;
    this.resetMotion();
    this.statsValue = {
      ...this.statsValue,
      alpha: this.alpha,
      settled: false,
      phase: this.optionsValue.keepSettling ? "settling" : "cooling",
      settleReason: undefined,
      stableWindowTicks: 0,
    };
  }

  private hasMovableNodes(): boolean {
    return this.fixed.some((value) => !value);
  }

  private settleWithoutMotion(): void {
    this.alpha = 0;
    this.statsValue = {
      ...this.statsValue,
      alpha: 0,
      settled: true,
      phase: "settled",
      settleReason: "no-movable-nodes",
      maxSpeed: 0,
      energy: 0,
      maxDisplacement: 0,
      stableWindowTicks: 0,
    };
  }

  private resetWindow(): void {
    this.windowX.set(this.x);
    this.windowY.set(this.y);
    this.windowTravel.fill(0);
    this.windowTicks = 0;
    this.windowPeakStep = 0;
    this.windowExcursion = 0;
    this.windowClipped = false;
  }

  private resetMotion(): void {
    this.settlingTicks = 0;
    this.quietTicks = 0;
    this.motionWindows = [];
    this.resetWindow();
  }

  /** No low-alpha sample can prove stability. Observe both steps and excursions so
   * a node returning to its starting point does not hide an oscillation. */
  private observeMotion(
    maxDisplacement: number,
    clipped: boolean,
    sampledAlpha: number,
  ): ForceLayoutStats["settleReason"] {
    this.settlingTicks++;
    this.windowTicks++;
    this.windowPeakStep = Math.max(this.windowPeakStep, maxDisplacement);
    this.windowClipped ||= clipped;
    const stepTolerance = Math.max(0.015, this.optionsValue.minVelocity);
    const excursionTolerance = Math.max(0.5, stepTolerance * 6);
    const quiet =
      sampledAlpha >= FORCE_SETTLING_HEAT_FLOOR &&
      maxDisplacement <= stepTolerance &&
      this.windowExcursion <= excursionTolerance &&
      !this.windowClipped;
    this.quietTicks = quiet ? this.quietTicks + 1 : 0;
    if (this.quietTicks >= FORCE_SETTLING_STABLE_TICKS) return "stable";
    if (this.windowTicks >= FORCE_SETTLING_WINDOW_TICKS) {
      let travel = 0,
        net = 0;
      for (let index = 0; index < this.size; index++)
        if (!this.fixed[index]) {
          travel += this.windowTravel[index];
          net += Math.hypot(
            this.x[index] - this.windowX[index],
            this.y[index] - this.windowY[index],
          );
        }
      this.motionWindows.push({
        peakStep: this.windowPeakStep,
        excursion: this.windowExcursion,
        returnRatio: travel > 1e-9 ? net / travel : 0,
        clipped: this.windowClipped,
      });
      if (this.motionWindows.length > stallWindowCount) this.motionWindows.shift();
      if (this.motionWindows.length === stallWindowCount) {
        const before = Math.max(...this.motionWindows.slice(0, 3).map((window) => window.peakStep));
        const after = Math.max(...this.motionWindows.slice(3).map((window) => window.peakStep));
        const returning =
          this.motionWindows.filter((window) => window.returnRatio < 0.35).length >= 4;
        const constrained = this.motionWindows.every(
          (window) => window.clipped && window.excursion < excursionTolerance,
        );
        // Sustained returning motion with no material amplitude reduction is a
        // stall, not convergence. Linear travel or shrinking oscillation continues.
        if (constrained || (returning && after >= before * 0.95)) return "stalled";
      }
      this.resetWindow();
    }
    return this.settlingTicks >= FORCE_SETTLING_MAX_TICKS ? "tick-limit" : undefined;
  }

  updatePositions(updates: readonly ForcePositionUpdate[], reheat = true): void {
    let changed = false;
    for (const update of updates) {
      const index = this.indexes.get(update.id);
      if (index === undefined) continue;
      if (update.width !== undefined && Number.isFinite(update.width)) {
        const width = clamp(update.width, 1, 100_000);
        this.x[index] += (width - this.width[index]) / 2;
        this.width[index] = width;
      }
      if (update.height !== undefined && Number.isFinite(update.height)) {
        const height = clamp(update.height, 1, 100_000);
        this.y[index] += (height - this.height[index]) / 2;
        this.height[index] = height;
      }
      for (const side of ["left", "right", "top", "bottom"] as const) {
        if (update.padding?.[side] !== undefined)
          this[side][index] = clamp(finite(update.padding[side], this[side][index]), 0, 100_000);
      }
      if (update.x !== undefined && Number.isFinite(update.x))
        this.x[index] = coordinate(update.x + this.width[index] / 2);
      if (update.y !== undefined && Number.isFinite(update.y))
        this.y[index] = coordinate(update.y + this.height[index] / 2);
      if (update.pinned !== undefined) this.fixed[index] = update.pinned ? 1 : 0;
      this.vx[index] = 0;
      this.vy[index] = 0;
      changed = true;
    }
    if (changed) this.hierarchyDirty = true;
    if (changed && reheat) this.reheat();
  }

  pin(id: string, x?: number, y?: number): void {
    this.updatePositions([{ id, x, y, pinned: true }]);
  }
  unpin(id: string): void {
    this.updatePositions([{ id, pinned: false }]);
  }

  private refreshHierarchy(): void {
    if (!this.hierarchyDirty) return;
    this.hierarchyDirty = false;
    if (this.optionsValue.mode !== "hierarchical") {
      this.hierarchy = undefined;
      return;
    }
    this.hierarchy = forceHierarchyPlan(
      {
        nodes: this.ids.map((id, index) => ({
          id,
          x: this.x[index] - this.width[index] / 2,
          y: this.y[index] - this.height[index] / 2,
          width: this.width[index],
          height: this.height[index],
          pinned: !!this.fixed[index],
          padding: {
            left: this.left[index],
            right: this.right[index],
            top: this.top[index],
            bottom: this.bottom[index],
          },
        })),
        edges: this.hierarchyEdges,
      },
      this.optionsValue,
    );
  }

  private hierarchyConstraints(): void {
    const plan = this.hierarchy,
      strength = this.optionsValue.hierarchyForce * this.alpha;
    if (!plan || !strength) return;
    const separate = (source: number, target: number, distance: number, primary: boolean) => {
      if (this.fixed[source] && this.fixed[target]) return;
      const horizontal = primary ? plan.horizontal : !plan.horizontal,
        sign = primary ? plan.sign : 1;
      const coordinates = horizontal ? this.x : this.y,
        offsets = horizontal ? plan.offsetX : plan.offsetY;
      const gap =
        sign * (coordinates[target] + offsets[target] - coordinates[source] - offsets[source]);
      if (gap >= distance) return;
      const force = (distance - gap) * strength;
      const velocities = horizontal ? this.vx : this.vy;
      if (!this.fixed[source]) velocities[source] -= sign * force * (this.fixed[target] ? 1 : 0.5);
      if (!this.fixed[target]) velocities[target] += sign * force * (this.fixed[source] ? 1 : 0.5);
    };
    for (const pair of plan.rankPairs) separate(pair.source, pair.target, pair.distance, true);
    for (const pair of plan.orderPairs) separate(pair.source, pair.target, pair.distance, false);
  }

  private repel(): number {
    const strength = this.optionsValue.repelForce * this.alpha;
    if (!strength || this.size < 2) return 0;
    const tree = this.tree;
    tree.build();
    if (this.stack.length < tree.count + 4) this.stack = new Int32Array(tree.count + 4);
    const theta2 = this.optionsValue.theta ** 2;
    let visits = 0;
    for (let index = 0; index < this.size; index++) {
      if (this.fixed[index]) continue;
      const x = this.x[index],
        y = this.y[index];
      let cursor = 1;
      this.stack[0] = 0;
      while (cursor) {
        const quad = this.stack[--cursor];
        visits++;
        const mass = tree.mass[quad];
        const contains =
          x >= tree.x[quad] &&
          y >= tree.y[quad] &&
          x <= tree.x[quad] + tree.size[quad] &&
          y <= tree.y[quad] + tree.size[quad];
        const dx = x - tree.sumX[quad] / mass,
          dy = y - tree.sumY[quad] / mass;
        const distance2 = dx * dx + dy * dy;
        if (
          (!contains && tree.size[quad] ** 2 < theta2 * distance2) ||
          (tree.leaf[quad] && mass > 4)
        ) {
          const others = mass - (contains ? 1 : 0);
          if (!others) continue;
          let ox = contains ? x - (tree.sumX[quad] - x) / others : dx;
          let oy = contains ? y - (tree.sumY[quad] - y) / others : dy;
          if (ox * ox + oy * oy < 0.000001) {
            ox = Math.cos(this.directions[index]);
            oy = Math.sin(this.directions[index]);
          }
          const force = (strength * others) / Math.max(144, ox * ox + oy * oy);
          this.vx[index] += ox * force;
          this.vy[index] += oy * force;
        } else if (tree.leaf[quad]) {
          for (let other = tree.head[quad]; other !== -1; other = tree.next[other]) {
            if (other === index) continue;
            let ox = x - this.x[other],
              oy = y - this.y[other];
            if (ox * ox + oy * oy < 0.000001) {
              const direction =
                this.directions[Math.min(index, other)] + this.directions[Math.max(index, other)];
              const sign = index < other ? 1 : -1;
              ox = Math.cos(direction) * sign;
              oy = Math.sin(direction) * sign;
            }
            const force = strength / Math.max(144, ox * ox + oy * oy);
            this.vx[index] += ox * force;
            this.vy[index] += oy * force;
          }
        } else {
          const slot = quad * 4;
          for (let child = 0; child < 4; child++)
            if (tree.children[slot + child] !== -1)
              this.stack[cursor++] = tree.children[slot + child];
        }
      }
    }
    return visits;
  }

  private links(): void {
    const strength = this.optionsValue.linkForce * this.alpha;
    if (!strength) return;
    for (let edge = 0; edge < this.source.length; edge++) {
      const source = this.source[edge],
        target = this.target[edge];
      let dx = this.x[target] - this.x[source],
        dy = this.y[target] - this.y[source];
      let length = Math.hypot(dx, dy);
      if (length < 0.001) {
        dx = Math.cos(this.directions[source]);
        dy = Math.sin(this.directions[source]);
        length = 1;
      }
      const footprint =
        (Math.max(
          this.width[source] + this.left[source] + this.right[source],
          this.height[source] + this.top[source] + this.bottom[source],
        ) +
          Math.max(
            this.width[target] + this.left[target] + this.right[target],
            this.height[target] + this.top[target] + this.bottom[target],
          )) /
        2;
      // Long directed links must not pull multiple semantic ranks into one level.
      const hierarchyDistance = this.hierarchy
        ? Math.hypot(
            this.hierarchy.x[target] - this.hierarchy.x[source],
            this.hierarchy.y[target] - this.hierarchy.y[source],
          )
        : 0;
      const desired = this.hierarchy
        ? Math.max(
            footprint +
              Math.max(this.optionsValue.minimumNodeDistance, this.optionsValue.collisionPadding),
            hierarchyDistance,
          )
        : Math.max(
            this.optionsValue.linkDistance,
            footprint +
              Math.max(this.optionsValue.minimumNodeDistance, this.optionsValue.collisionPadding),
          );
      const magnitude =
        (((length - desired) / length) * strength * this.weights[edge]) /
        Math.max(1, Math.min(this.degrees[source], this.degrees[target]));
      const bias = this.fixed[source]
        ? 1
        : this.fixed[target]
          ? 0
          : this.degrees[source] / (this.degrees[source] + this.degrees[target]);
      if (!this.fixed[source]) {
        this.vx[source] += dx * magnitude * (1 - bias);
        this.vy[source] += dy * magnitude * (1 - bias);
      }
      if (!this.fixed[target]) {
        this.vx[target] -= dx * magnitude * bias;
        this.vy[target] -= dy * magnitude * bias;
      }
    }
  }

  private collisions(): number {
    const options = this.optionsValue;
    if (!options.collisionStrength || this.size < 2) return 0;
    this.cells.clear();
    let cellSize = 8;
    for (let index = 0; index < this.size; index++) {
      this.collisionX[index] = this.x[index] + (this.right[index] - this.left[index]) / 2;
      this.collisionY[index] = this.y[index] + (this.bottom[index] - this.top[index]) / 2;
      this.halfWidth[index] =
        (this.width[index] +
          this.left[index] +
          this.right[index] +
          Math.max(options.minimumNodeDistance, options.collisionPadding)) /
        2;
      this.halfHeight[index] =
        (this.height[index] +
          this.top[index] +
          this.bottom[index] +
          Math.max(options.minimumNodeDistance, options.collisionPadding)) /
        2;
      cellSize = Math.max(cellSize, this.halfWidth[index] * 2, this.halfHeight[index] * 2);
    }
    for (let index = 0; index < this.size; index++) {
      const key = `${Math.floor(this.collisionX[index] / cellSize)},${Math.floor(this.collisionY[index] / cellSize)}`;
      const cell = this.cells.get(key);
      if (cell) cell.push(index);
      else this.cells.set(key, [index]);
    }
    let checks = 0;
    for (let index = 0; index < this.size; index++) {
      if (this.fixed[index]) continue;
      const cellX = Math.floor(this.collisionX[index] / cellSize),
        cellY = Math.floor(this.collisionY[index] / cellSize);
      let budget = options.maxCollisionNeighbors;
      // Rotate the starting neighboring cell to keep a dense cell from permanently starving another one.
      const start = (this.ticks + index) % 9;
      for (let neighbor = 0; neighbor < 9 && budget; neighbor++) {
        const offset = (neighbor + start) % 9;
        const cell = this.cells.get(
          `${cellX + (offset % 3) - 1},${cellY + Math.floor(offset / 3) - 1}`,
        );
        if (!cell) continue;
        const begin = (this.ticks * 31 + index) % cell.length;
        for (let ordinal = 0; ordinal < cell.length && budget; ordinal++) {
          const other = cell[(begin + ordinal) % cell.length];
          // A directed half-strength pass keeps the cap fair even for coincident nodes.
          if (other === index) continue;
          budget--;
          checks++;
          const dx = this.collisionX[index] - this.collisionX[other],
            dy = this.collisionY[index] - this.collisionY[other];
          const overlapX = this.halfWidth[index] + this.halfWidth[other] - Math.abs(dx);
          const overlapY = this.halfHeight[index] + this.halfHeight[other] - Math.abs(dy);
          if (overlapX <= 0 || overlapY <= 0) continue;
          const magnitude = options.collisionStrength * (this.fixed[other] ? 1 : 0.5);
          let separateX = overlapX < overlapY,
            directionX = dx,
            directionY = dy;
          if (this.hierarchy) {
            const plan = this.hierarchy;
            const targetX =
              plan.x[index] + plan.offsetX[index] - plan.x[other] - plan.offsetX[other];
            const targetY =
              plan.y[index] + plan.offsetY[index] - plan.y[other] - plan.offsetY[other];
            const clearX = Math.abs(targetX) >= this.halfWidth[index] + this.halfWidth[other];
            const clearY = Math.abs(targetY) >= this.halfHeight[index] + this.halfHeight[other];
            // Current-side repulsion can lock two nodes in the wrong order
            // after reversing the flow. Resolve a collision toward a feasible
            // target separation instead; integration still caps every step.
            // Conflicting pinned targets retain ordinary collision handling.
            if (clearX || clearY) {
              separateX = clearX && (!clearY || overlapX < overlapY);
              directionX = targetX;
              directionY = targetY;
            }
          }
          if (separateX)
            this.vx[index] +=
              (directionX ? Math.sign(directionX) : index < other ? -1 : 1) * overlapX * magnitude;
          else
            this.vy[index] +=
              (directionY ? Math.sign(directionY) : index < other ? -1 : 1) * overlapY * magnitude;
        }
      }
    }
    return checks;
  }

  /** Enforce feasible node gaps without teleporting or changing explicit pins.
   * Soft springs alone can settle a fraction inside a requested minimum. This
   * bounded local projection shares the per-tick displacement limit and lets
   * crowded groups resolve over subsequent frames.
   */
  private enforceNodeDistance(): void {
    const options = this.optionsValue;
    if (this.size < 2) return;
    const gap = options.minimumNodeDistance + 0.001;
    let cellSize = 8;
    for (let index = 0; index < this.size; index++) {
      this.halfWidth[index] = (this.width[index] + this.left[index] + this.right[index] + gap) / 2;
      this.halfHeight[index] =
        (this.height[index] + this.top[index] + this.bottom[index] + gap) / 2;
      cellSize = Math.max(cellSize, this.halfWidth[index] * 2, this.halfHeight[index] * 2);
    }
    const shift = (index: number, horizontal: boolean, delta: number): number => {
      if (this.fixed[index]) return 0;
      const values = horizontal ? this.x : this.y,
        starts = horizontal ? this.stepX : this.stepY;
      const perpendicular = horizontal
        ? this.y[index] - this.stepY[index]
        : this.x[index] - this.stepX[index];
      const allowance = Math.sqrt(Math.max(0, options.maxVelocity ** 2 - perpendicular ** 2));
      const previous = values[index];
      values[index] = coordinate(
        clamp(previous + delta, starts[index] - allowance, starts[index] + allowance),
      );
      return values[index] - previous;
    };
    for (let pass = 0; pass < 3; pass++) {
      this.cells.clear();
      for (let index = 0; index < this.size; index++) {
        this.collisionX[index] = this.x[index] + (this.right[index] - this.left[index]) / 2;
        this.collisionY[index] = this.y[index] + (this.bottom[index] - this.top[index]) / 2;
        const key = `${Math.floor(this.collisionX[index] / cellSize)},${Math.floor(this.collisionY[index] / cellSize)}`;
        const cell = this.cells.get(key);
        if (cell) cell.push(index);
        else this.cells.set(key, [index]);
      }
      let changed = false;
      for (let index = 0; index < this.size; index++) {
        const cellX = Math.floor(this.collisionX[index] / cellSize),
          cellY = Math.floor(this.collisionY[index] / cellSize);
        let budget = Math.max(4, Math.floor(options.maxCollisionNeighbors / 3));
        const start = (this.ticks + index) % 9;
        for (let neighbor = 0; neighbor < 9 && budget; neighbor++) {
          const offset = (neighbor + start) % 9;
          const cell = this.cells.get(
            `${cellX + (offset % 3) - 1},${cellY + Math.floor(offset / 3) - 1}`,
          );
          if (!cell) continue;
          const begin = (this.ticks * 31 + index) % cell.length;
          for (let ordinal = 0; ordinal < cell.length && budget; ordinal++) {
            const other = cell[(begin + ordinal) % cell.length];
            if (other <= index || (this.fixed[index] && this.fixed[other])) continue;
            budget--;
            const dx =
              this.x[index] -
              this.x[other] +
              (this.right[index] - this.left[index] - this.right[other] + this.left[other]) / 2;
            const dy =
              this.y[index] -
              this.y[other] +
              (this.bottom[index] - this.top[index] - this.bottom[other] + this.top[other]) / 2;
            const overlapX = this.halfWidth[index] + this.halfWidth[other] - Math.abs(dx);
            const overlapY = this.halfHeight[index] + this.halfHeight[other] - Math.abs(dy);
            if (overlapX <= 0 || overlapY <= 0) continue;
            let horizontal = overlapX < overlapY,
              normal = horizontal ? dx : dy;
            if (this.hierarchy) {
              const plan = this.hierarchy;
              const targetX =
                plan.x[index] + plan.offsetX[index] - plan.x[other] - plan.offsetX[other];
              const targetY =
                plan.y[index] + plan.offsetY[index] - plan.y[other] - plan.offsetY[other];
              const clearX =
                Math.abs(targetX) + 0.002 >= this.halfWidth[index] + this.halfWidth[other];
              const clearY =
                Math.abs(targetY) + 0.002 >= this.halfHeight[index] + this.halfHeight[other];
              if (clearX || clearY) {
                horizontal = clearX && (!clearY || overlapX < overlapY);
                normal = horizontal ? targetX : targetY;
              }
            }
            const sign = normal ? Math.sign(normal) : index < other ? -1 : 1;
            const depth = horizontal ? overlapX : overlapY;
            const moved = shift(index, horizontal, sign * depth * (this.fixed[other] ? 1 : 0.5));
            const remaining = Math.max(0, depth - Math.abs(moved));
            const second = shift(other, horizontal, -sign * remaining);
            if (Math.abs(moved) + Math.abs(second) < depth - 0.00001)
              shift(index, horizontal, sign * (remaining - Math.abs(second)));
            changed ||= Math.abs(moved) + Math.abs(second) > 0.00001;
          }
        }
      }
      if (!changed) break;
    }
  }

  tick(count = 1): Readonly<ForceLayoutStats> {
    if (this.statsValue.settled) return this.stats;
    this.refreshHierarchy();
    count = clamp(Math.floor(finite(count, 1)), 1, 1000);
    for (let iteration = 0; iteration < count && !this.statsValue.settled; iteration++) {
      const start = performance.now();
      const options = this.optionsValue;
      if (options.keepSettling && this.alpha <= FORCE_SETTLING_HEAT_FLOOR) {
        this.alpha = FORCE_SETTLING_REHEAT_ALPHA;
        this.heatTicks = 0;
        this.automaticReheats++;
      }
      const sampledAlpha = this.alpha;
      for (let index = 0; index < this.size; index++) {
        this.vx[index] *= options.damping;
        this.vy[index] *= options.damping;
        if (!this.fixed[index]) {
          if (this.hierarchy) {
            // Center attraction reinforces each rank's translated target rather
            // than collapsing every level toward the same global coordinate.
            const strength = (options.hierarchyForce + options.centerForce) * this.alpha;
            this.vx[index] += (this.hierarchy.x[index] - this.x[index]) * strength;
            this.vy[index] += (this.hierarchy.y[index] - this.y[index]) * strength;
          } else {
            this.vx[index] += (options.centerX - this.x[index]) * options.centerForce * this.alpha;
            this.vy[index] += (options.centerY - this.y[index]) * options.centerForce * this.alpha;
          }
        }
      }
      const repulsionVisits = this.repel();
      this.links();
      this.hierarchyConstraints();
      const collisionChecks = this.collisions();
      let maxSpeed = 0,
        energy = 0,
        maxDisplacement = 0,
        clipped = false;
      this.stepX.set(this.x);
      this.stepY.set(this.y);
      for (let index = 0; index < this.size; index++) {
        if (this.fixed[index]) {
          this.vx[index] = 0;
          this.vy[index] = 0;
          continue;
        }
        const velocity = Math.hypot(this.vx[index], this.vy[index]);
        if (velocity > options.maxVelocity) {
          this.vx[index] *= options.maxVelocity / velocity;
          this.vy[index] *= options.maxVelocity / velocity;
          clipped = true;
        }
        const speed = Math.min(velocity, options.maxVelocity);
        const previousX = this.x[index],
          previousY = this.y[index];
        this.x[index] = coordinate(previousX + this.vx[index]);
        this.y[index] = coordinate(previousY + this.vy[index]);
        const displacement = Math.hypot(this.x[index] - previousX, this.y[index] - previousY);
        maxDisplacement = Math.max(maxDisplacement, displacement);
        if (displacement + 0.000001 < speed) clipped = true;
        maxSpeed = Math.max(maxSpeed, speed);
        energy += speed * speed;
      }
      this.enforceNodeDistance();
      maxDisplacement = 0;
      for (let index = 0; index < this.size; index++) {
        const displacement = Math.hypot(
          this.x[index] - this.stepX[index],
          this.y[index] - this.stepY[index],
        );
        maxDisplacement = Math.max(maxDisplacement, displacement);
        if (options.keepSettling) {
          this.windowTravel[index] += displacement;
          this.windowExcursion = Math.max(
            this.windowExcursion,
            Math.hypot(this.x[index] - this.windowX[index], this.y[index] - this.windowY[index]),
          );
        }
      }
      this.alpha *= 1 - options.cooling;
      if (options.keepSettling) this.alpha = Math.max(FORCE_SETTLING_HEAT_FLOOR, this.alpha);
      this.ticks++;
      this.heatTicks++;
      this.stableTicks =
        this.alpha < options.minAlpha && maxSpeed < options.minVelocity ? this.stableTicks + 1 : 0;
      const reason = options.keepSettling
        ? this.observeMotion(maxDisplacement, clipped, sampledAlpha)
        : this.stableTicks >= 5
          ? "cooled"
          : this.heatTicks >= options.maxTicks
            ? "tick-limit"
            : undefined;
      const settled = reason !== undefined;
      this.statsValue = {
        ticks: this.ticks,
        alpha: this.alpha,
        settled,
        maxSpeed,
        energy: energy / Math.max(1, this.size),
        repulsionVisits,
        collisionChecks,
        tickMs: performance.now() - start,
        phase: settled
          ? reason === "stalled" || reason === "tick-limit"
            ? "stalled"
            : "settled"
          : options.keepSettling
            ? "settling"
            : "cooling",
        reheatCount: this.automaticReheats,
        stableWindowTicks: this.quietTicks,
        maxDisplacement,
        settleReason: reason,
      };
    }
    return this.stats;
  }
}
