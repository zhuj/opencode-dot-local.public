import type { EdgeType, Properties } from "./contracts.js";

/** Placement follows relationship semantics, not the choice of line markers. */
export function isFlexibleHierarchyEdge(type: EdgeType, properties: Properties): boolean {
  if (type.universalKind === "is-the-same") return false;
  const directed = type.properties?.directed;
  if ((properties.directed ?? directed?.default) === true) return false;
  const localId = type.localTypeId ?? type.id.slice(type.id.lastIndexOf(":") + 1);
  return (
    type.universalKind === "relates" || (localId === "association" && directed?.type === "boolean")
  );
}

type PlacementEdge = { source: string; target: string };
interface CondensedComponent {
  readonly id: string;
  readonly hardRank: number;
}

interface FlexibleHierarchy {
  /** Longest-path ranks of the directed condensation in the active flow direction. */
  readonly components: readonly CondensedComponent[];
  readonly edges: readonly PlacementEdge[];
  readonly preferredRoots?: readonly string[];
  readonly reverse?: boolean;
}

interface FlexibleComponent extends CondensedComponent {
  readonly index: number;
  readonly equalNeighbors: Set<FlexibleComponent>;
  readonly laterNeighbors: Set<FlexibleComponent>;
  depth: number;
}

const compareId = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/**
 * Use a breadth traversal within each equal-hard-rank group. Starting at a
 * leaf when possible preserves paths; same-depth chords stay lateral rather
 * than adding depth solely to make every link point forward.
 */
function assignEqualRankDepths(
  components: readonly FlexibleComponent[],
  options: Pick<FlexibleHierarchy, "preferredRoots" | "reverse">,
): void {
  const preferred = new Set(options.preferredRoots);
  const seen = new Set<FlexibleComponent>();
  for (const start of components) {
    if (!start.equalNeighbors.size || seen.has(start)) continue;
    const group = [start],
      roots: FlexibleComponent[] = [];
    let leaf = start;
    seen.add(start);
    for (const node of group) {
      if (preferred.has(node.id)) roots.push(node);
      const degree = node.equalNeighbors.size,
        leafDegree = leaf.equalNeighbors.size;
      if (degree < leafDegree || (degree === leafDegree && node.id < leaf.id)) leaf = node;
      for (const next of node.equalNeighbors)
        if (!seen.has(next)) {
          seen.add(next);
          group.push(next);
        }
    }
    const queue = roots.length ? [...roots] : [leaf];
    for (const root of queue) root.depth = 0;
    for (const source of queue)
      for (const target of source.equalNeighbors)
        if (target.depth < 0) {
          target.depth = source.depth + 1;
          queue.push(target);
        }
    // Reversal applies to automatic flow, not roots the user chose explicitly.
    if (options.reverse && !roots.length) for (const node of group) node.depth = -node.depth;
  }
}

/** Use (hard rank, flexible depth) to orient placement arcs without introducing cycles. */
export function orientFlexibleHierarchyEdges(input: FlexibleHierarchy): PlacementEdge[] {
  const { components, edges } = input;
  if (!edges.length) return [];
  const nodes = components.map(
    (component, index): FlexibleComponent => ({
      ...component,
      index,
      depth: -1,
      equalNeighbors: new Set(),
      laterNeighbors: new Set(),
    }),
  );
  const byId = new Map(nodes.map((node) => [node.id, node]));
  for (const edge of edges) {
    const source = byId.get(edge.source),
      target = byId.get(edge.target);
    if (source === undefined || target === undefined || source === target) continue;
    const [first, second] = source.index < target.index ? [source, target] : [target, source];
    first.laterNeighbors.add(second);
    if (source.hardRank === target.hardRank) {
      source.equalNeighbors.add(target);
      target.equalNeighbors.add(source);
    }
  }
  assignEqualRankDepths(nodes, input);
  const result: PlacementEdge[] = [];
  for (const source of nodes) {
    for (const target of source.laterNeighbors) {
      const hardOrder = source.hardRank - target.hardRank;
      const order = hardOrder || source.depth - target.depth;
      if (order < 0) result.push({ source: source.id, target: target.id });
      if (order > 0) result.push({ source: target.id, target: source.id });
    }
  }
  // Stable order for consumers, even when component and occurrence arrays vary.
  return result.sort((a, b) => compareId(a.source, b.source) || compareId(a.target, b.target));
}
