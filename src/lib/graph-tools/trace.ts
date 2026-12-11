import { type ObjectRef, referenceKey } from "../model/index.ts";

export type TraceDirection = "outgoing" | "incoming";

export interface TraceLink {
  readonly id: string;
  readonly source: ObjectRef;
  readonly target: ObjectRef;
}

export interface TracePath {
  readonly target: ObjectRef;
  /** Ordered from the requested root, independently of the stored edge direction. */
  readonly path: readonly ObjectRef[];
  readonly edgeIds: readonly string[];
}

export interface TraceBoundary {
  readonly ref: ObjectRef;
  readonly direction: TraceDirection;
  readonly reason: "depth" | "nodes" | "edges" | "inspection" | "blocked";
}

export interface TraceIndex<Node extends ObjectRef, Edge extends TraceLink> {
  resolve(ref: ObjectRef): Node | undefined;
  adjacent(ref: ObjectRef, direction: TraceDirection): readonly Edge[];
}

/**
 * Index once, then visit only incident edges. The caller supplies all relation semantics;
 * an edge may be traversable in one direction without authorizing the reverse traversal.
 * Identities must already be resolved or represented by explicit ambiguity placeholders.
 */
export function createTraceIndex<Node extends ObjectRef, Edge extends TraceLink>(
  nodes: readonly Node[],
  edges: readonly Edge[],
  canTraverse: (edge: Edge, direction: TraceDirection) => boolean = () => true,
  signal?: AbortSignal,
): TraceIndex<Node, Edge> {
  const byIdentity = new Map<string, Node>();
  const outgoing = new Map<string, Edge[]>();
  const incoming = new Map<string, Edge[]>();
  const edgeIds = new Set<string>();
  for (const node of nodes) {
    signal?.throwIfAborted();
    const key = referenceKey(node);
    if (byIdentity.has(key)) throw new TypeError(`Duplicate trace identity: ${key}`);
    byIdentity.set(key, node);
  }
  for (const edge of edges) {
    signal?.throwIfAborted();
    if (edgeIds.has(edge.id)) throw new TypeError(`Duplicate trace edge: ${edge.id}`);
    edgeIds.add(edge.id);
    if (!byIdentity.has(referenceKey(edge.source)) || !byIdentity.has(referenceKey(edge.target)))
      throw new TypeError(`Trace edge has an unrepresented endpoint: ${edge.id}`);
    for (const direction of ["outgoing", "incoming"] as const) {
      if (!canTraverse(edge, direction)) continue;
      const adjacency = direction === "outgoing" ? outgoing : incoming;
      const key = referenceKey(direction === "outgoing" ? edge.source : edge.target);
      const entries = adjacency.get(key);
      if (entries) entries.push(edge);
      else adjacency.set(key, [edge]);
    }
  }
  // Stable neighbor ordering makes bounded results independent of filesystem discovery order.
  for (const adjacency of [outgoing, incoming])
    for (const edges of adjacency.values()) {
      signal?.throwIfAborted();
      edges.sort((left, right) => left.id.localeCompare(right.id));
    }
  return {
    resolve: (ref) => byIdentity.get(referenceKey(ref)),
    adjacent: (ref, direction) =>
      (direction === "outgoing" ? outgoing : incoming).get(referenceKey(ref)) ?? [],
  };
}

export interface BoundedTraceOptions<Node extends ObjectRef> {
  readonly directions: readonly TraceDirection[];
  readonly depth: number;
  readonly maxNodes: number;
  readonly maxEdges: number;
  readonly maxInspectedEdges: number;
  /** False retains a visible boundary node but never traverses through it. */
  readonly canExpand?: (node: Node) => boolean;
  readonly signal?: AbortSignal;
}

export interface DirectionTrace {
  readonly refs: readonly ObjectRef[];
  readonly paths: readonly TracePath[];
  readonly complete: boolean;
}

export interface BoundedTrace<Node extends ObjectRef, Edge extends TraceLink> {
  readonly nodes: readonly Node[];
  readonly edges: readonly Edge[];
  readonly directions: Readonly<Record<TraceDirection, DirectionTrace>>;
  readonly frontier: readonly TraceBoundary[];
  readonly inspectedEdges: number;
}

const refOf = (node: ObjectRef): ObjectRef => ({ type: node.type, id: node.id });

/**
 * Independent breadth-first traversals share a bounded output, never their visited sets.
 * Alternating incident edges gives both directions access to a shared budget. Node,
 * edge and inspection limits are enforced while expanding, not after building a closure.
 */
export function boundedTrace<Node extends ObjectRef, Edge extends TraceLink>(
  index: TraceIndex<Node, Edge>,
  root: ObjectRef,
  options: BoundedTraceOptions<Node>,
): BoundedTrace<Node, Edge> {
  const { depth, maxNodes, maxEdges, maxInspectedEdges, signal } = options;
  for (const [name, value] of Object.entries({ depth, maxNodes, maxEdges, maxInspectedEdges }))
    if (!Number.isSafeInteger(value) || value < (name === "depth" ? 0 : 1))
      throw new RangeError(
        `${name} must be a ${name === "depth" ? "nonnegative" : "positive"} integer.`,
      );
  signal?.throwIfAborted();
  const rootNode = index.resolve(root);
  if (!rootNode) throw new TypeError(`Trace root is not represented: ${referenceKey(root)}`);
  const rootKey = referenceKey(root);
  const nodes = new Map<string, Node>([[rootKey, rootNode]]);
  const edges = new Map<string, Edge>();
  const frontier: TraceBoundary[] = [];
  const boundaryKeys = new Set<string>();
  type Visit = { ref: ObjectRef; depth: number; parent?: string; edgeId?: string };
  type Walk = {
    direction: TraceDirection;
    visits: Map<string, Visit>;
    queue: Visit[];
    cursor: number;
    current?: { visit: Visit; edges: readonly Edge[]; cursor: number };
    complete: boolean;
  };
  const walks = [...new Set(options.directions)].map(
    (direction): Walk => ({
      direction,
      visits: new Map([[rootKey, { ref: refOf(root), depth: 0 }]]),
      queue: [{ ref: refOf(root), depth: 0 }],
      cursor: 0,
      complete: true,
    }),
  );
  const boundary = (walk: Walk, ref: ObjectRef, reason: TraceBoundary["reason"]) => {
    walk.complete = false;
    const key = JSON.stringify([walk.direction, referenceKey(ref), reason]);
    if (boundaryKeys.has(key)) return;
    boundaryKeys.add(key);
    frontier.push({ ref: refOf(ref), direction: walk.direction, reason });
  };
  let inspectedEdges = 0;
  let inspectionExhausted = false;
  const pending = (walk: Walk) => walk.current !== undefined || walk.cursor < walk.queue.length;
  while (walks.some(pending) && !inspectionExhausted) {
    for (const walk of walks) {
      signal?.throwIfAborted();
      // Loading terminal vertices is cheap; only incident edges consume the shared budget.
      while (!walk.current && walk.cursor < walk.queue.length) {
        signal?.throwIfAborted();
        const visit = walk.queue[walk.cursor++];
        if (!visit) continue;
        const current = index.resolve(visit.ref);
        if (!current) throw new TypeError("Trace index changed during traversal.");
        if (options.canExpand?.(current) === false) {
          boundary(walk, current, "blocked");
          continue;
        }
        const incident = index.adjacent(current, walk.direction);
        if (incident.length) walk.current = { visit, edges: incident, cursor: 0 };
      }
      if (!walk.current) continue;
      const visit = walk.current.visit;
      const edge = walk.current.edges[walk.current.cursor];
      if (!edge) throw new TypeError("Trace index changed during traversal.");
      if (inspectedEdges >= maxInspectedEdges) {
        boundary(walk, visit.ref, "inspection");
        inspectionExhausted = true;
        break;
      }
      inspectedEdges++;
      walk.current.cursor++;
      if (walk.current.cursor === walk.current.edges.length) delete walk.current;
      const nextRef = walk.direction === "outgoing" ? edge.target : edge.source;
      const nextKey = referenceKey(nextRef);
      const visited = walk.visits.has(nextKey);
      if (!visited && visit.depth >= depth) {
        boundary(walk, visit.ref, "depth");
        continue;
      }
      const exhausted =
        !edges.has(edge.id) && edges.size >= maxEdges
          ? "edges"
          : !nodes.has(nextKey) && nodes.size >= maxNodes
            ? "nodes"
            : undefined;
      if (exhausted) {
        boundary(walk, visit.ref, exhausted);
        walk.cursor = walk.queue.length;
        delete walk.current;
        continue;
      }
      const next = index.resolve(nextRef);
      if (!next) throw new TypeError("Trace index has an unrepresented endpoint.");
      nodes.set(nextKey, next);
      edges.set(edge.id, edge);
      if (visited) continue;
      const nextVisit = {
        ref: refOf(nextRef),
        depth: visit.depth + 1,
        parent: referenceKey(visit.ref),
        edgeId: edge.id,
      };
      walk.visits.set(nextKey, nextVisit);
      walk.queue.push(nextVisit);
    }
  }
  if (inspectionExhausted)
    for (const walk of walks) if (pending(walk)) boundary(walk, root, "inspection");
  const directions: Record<TraceDirection, DirectionTrace> = {
    outgoing: { refs: [], paths: [], complete: true },
    incoming: { refs: [], paths: [], complete: true },
  };
  for (const walk of walks) {
    const paths: TracePath[] = [];
    for (const visit of walk.visits.values()) {
      const path: ObjectRef[] = [];
      const edgeIds: string[] = [];
      let current: Visit | undefined = visit;
      while (current) {
        path.push(current.ref);
        if (current.edgeId !== undefined) edgeIds.push(current.edgeId);
        current = current.parent === undefined ? undefined : walk.visits.get(current.parent);
      }
      paths.push({ target: visit.ref, path: path.reverse(), edgeIds: edgeIds.reverse() });
    }
    directions[walk.direction] = {
      refs: [...walk.visits.values()].map((visit) => visit.ref),
      paths,
      complete: walk.complete,
    };
  }
  return {
    nodes: [...nodes.values()],
    edges: [...edges.values()],
    directions,
    frontier,
    inspectedEdges,
  };
}
