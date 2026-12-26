import { poolMemberships } from "../subsystems/bpmn/membership.ts";
import { containerRelationOwner } from "./container-membership.js";
import { containerNodeAppearance } from "./container-node-appearance.js";
import type {
  Bounds,
  DiagramDisplayOptions,
  DiagramView,
  EdgeOccurrence,
  ModelDocument,
  NodeOccurrence,
  NodeType,
  Profile,
  Properties,
} from "./contracts.js";
import { entityCaption } from "./projections.js";
import { nodeTypeForView } from "./view-representation.js";

export function isContainerType(type: NodeType | undefined, fallbackSystemId = ""): boolean {
  if (!type) return false;
  const kind = type.localTypeId ?? type.id.split(":").at(-1);
  const system = type.systemId ?? fallbackSystemId;
  return (
    type.shape === "group" ||
    (system === "archimate4" && kind === "grouping") ||
    ((system === "bpmn" || type.id.startsWith("bpmn:")) &&
      ["participant", "lane", "process", "sub-process", "group"].includes(kind ?? ""))
  );
}
export const bodiesOverlap = (a: Bounds, b: Bounds): boolean =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
const encloses = (a: Bounds, b: Bounds) =>
  a.x <= b.x && a.y <= b.y && a.x + a.width >= b.x + b.width && a.y + a.height >= b.y + b.height;

export interface ContainerFacts {
  containers: Set<string>;
  links: Map<string, Set<string>>;
  members: Map<string, Set<string>>;
}
export function containerFacts(document: ModelDocument, profile: Profile): ContainerFacts {
  const types = new Map(profile.nodeTypes.map((type) => [type.id, type])),
    edgeTypes = new Map(profile.edgeTypes.map((type) => [type.id, type]));
  const containers = new Set(
    Object.values(document.entities)
      .filter((entity) => isContainerType(types.get(entity.type), profile.id))
      .map((entity) => entity.id),
  );
  const links = new Map<string, Set<string>>(),
    members = new Map<string, Set<string>>();
  const add = (map: Map<string, Set<string>>, owner: string, member: string) => {
    if (owner === member) return;
    const set = map.get(owner) ?? new Set<string>();
    set.add(member);
    map.set(owner, set);
  };
  // Ownership is independent of palette categories and node shape. Resolve all
  // owners first so relationship order cannot change membership classification.
  for (const edge of Object.values(document.relationships)) {
    const owner = containerRelationOwner(edgeTypes.get(edge.type), edge, profile.id);
    const id = owner === "source" ? edge.sourceId : owner === "target" ? edge.targetId : undefined;
    if (id && document.entities[id]) containers.add(id);
  }
  for (const edge of Object.values(document.relationships)) {
    add(links, edge.sourceId, edge.targetId);
    add(links, edge.targetId, edge.sourceId);
    const owner = containerRelationOwner(
      edgeTypes.get(edge.type),
      edge,
      profile.id,
      containers.has(edge.sourceId),
    );
    if (owner === "source") add(members, edge.sourceId, edge.targetId);
    else if (owner === "target") add(members, edge.targetId, edge.sourceId);
  }
  for (const row of poolMemberships(document, profile))
    if (row.poolId) {
      add(members, row.poolId, row.memberId);
      add(links, row.poolId, row.memberId);
    }
  // Process and lane membership are owner fields too; never use geometric containment as a source fact.
  for (const entity of Object.values(document.entities))
    if (
      ((types.get(entity.type)?.systemId ?? profile.id) === "bpmn" ||
        entity.type.startsWith("bpmn:")) &&
      types.get(entity.type)?.properties?.participantId
    ) {
      for (const field of ["processId", "laneId"]) {
        const parent = entity.properties[field];
        if (typeof parent === "string" && containers.has(parent)) {
          add(members, parent, entity.id);
          add(links, parent, entity.id);
        }
      }
    }
  return { containers, links, members };
}

/** Per-snapshot occurrence assignment. Rebuild after geometry or hints change;
 * keeping it local avoids stale identity caches when the editor moves a card. */
export class ContainerOccurrenceIndex {
  readonly facts: ContainerFacts;
  private readonly direct = new Map<string, string[]>();
  private readonly descendants = new Map<string, string[]>();
  private readonly containerIds = new Set<string>();
  constructor(
    document: ModelDocument,
    profile: Profile,
    view: DiagramView,
    facts?: ContainerFacts,
    private readonly check?: (work: number) => void,
  ) {
    check?.(Object.keys(document.entities).length + Object.keys(document.relationships).length + 1);
    this.facts = facts ?? containerFacts(document, profile);
    const nodes = Object.values(view.nodes),
      peers = new Map<string, NodeOccurrence[]>();
    for (const node of nodes) {
      check?.(1);
      const appearances = peers.get(node.entityId) ?? [];
      appearances.push(node);
      peers.set(node.entityId, appearances);
      if (this.facts.containers.has(node.entityId)) this.containerIds.add(node.id);
    }
    for (const appearances of peers.values()) {
      check?.(appearances.length * Math.max(1, Math.ceil(Math.log2(appearances.length))));
      appearances.sort(
        (a, b) => a.width * a.height - b.width * b.height || a.id.localeCompare(b.id),
      );
    }
    const owners = new Map<string, string[]>();
    for (const [owner, members] of this.facts.members) {
      check?.(1);
      if (!peers.has(owner)) continue;
      for (const member of members) {
        check?.(1);
        const rows = owners.get(member) ?? [];
        rows.push(owner);
        owners.set(member, rows);
      }
    }
    // Visit appearances in view order so both direct lists and breadth-first
    // movement preserve the established ordering, including cyclic membership.
    for (const node of nodes)
      for (const owner of owners.get(node.entityId) ?? []) {
        check?.(1);
        const appearances = peers.get(owner)!;
        const hint = view.nodeHints?.[node.id]?.containerOccurrenceId;
        const assigned =
          hint && view.nodes[hint]?.entityId === owner
            ? view.nodes[hint]
            : (appearances.find((peer) => {
                check?.(1);
                return encloses(peer, node);
              }) ?? (appearances.length === 1 ? appearances[0] : undefined));
        if (!assigned || assigned.id === node.id) continue;
        const members = this.direct.get(assigned.id) ?? [];
        members.push(node.id);
        this.direct.set(assigned.id, members);
      }
  }
  members(
    containerOccurrenceId: string,
    visibleIds?: ReadonlySet<string>,
    check = this.check,
  ): string[] {
    const members = this.direct.get(containerOccurrenceId) ?? [];
    check?.(members.length + 1);
    return visibleIds ? members.filter((id) => visibleIds.has(id)) : [...members];
  }
  movement(
    containerOccurrenceId: string,
    visibleIds?: ReadonlySet<string>,
    check = this.check,
  ): string[] {
    const cached = !visibleIds && this.descendants.get(containerOccurrenceId);
    if (cached) {
      check?.(cached.length + 1);
      return [...cached];
    }
    const visited = new Set([containerOccurrenceId]),
      pending = [containerOccurrenceId],
      members: string[] = [];
    for (let index = 0; index < pending.length; index++) {
      check?.(1);
      for (const id of this.direct.get(pending[index]) ?? []) {
        check?.(1);
        if (visited.has(id) || (visibleIds && !visibleIds.has(id))) continue;
        visited.add(id);
        members.push(id);
        if (this.containerIds.has(id)) pending.push(id);
      }
    }
    if (!visibleIds) this.descendants.set(containerOccurrenceId, members);
    return [...members];
  }
}

/** Resolve one appearance per source membership; duplicates can override the spatial/default choice. */
export function containerMemberOccurrences(
  document: ModelDocument,
  profile: Profile,
  view: DiagramView,
  containerOccurrenceId: string,
  visibleIds?: ReadonlySet<string>,
  facts?: ContainerFacts,
  index = new ContainerOccurrenceIndex(document, profile, view, facts),
): string[] {
  return index.members(containerOccurrenceId, visibleIds);
}

/** Geometry-only movement follows assigned visible appearances, including nested containers once. */
export function containerMovementOccurrences(
  document: ModelDocument,
  profile: Profile,
  view: DiagramView,
  containerOccurrenceId: string,
  visibleIds?: ReadonlySet<string>,
  facts?: ContainerFacts,
  index = new ContainerOccurrenceIndex(document, profile, view, facts),
): string[] {
  return index.movement(containerOccurrenceId, visibleIds);
}

/** Global member area without occurrence membership; see viewGroupFrames for populated frames. */
export function containerContentBounds(
  type: NodeType,
  bounds: Bounds,
  fallbackSystemId = "",
  display: DiagramDisplayOptions = {},
  properties: Readonly<Properties> = {},
): Bounds {
  const shown = nodeTypeForView(type, display, { properties: { ...properties } });
  const content = containerNodeAppearance(shown, bounds.width, bounds.height, properties, {
    fallbackSystemId,
  })?.content;
  return content
    ? { ...content, x: bounds.x + content.x, y: bounds.y + content.y }
    : { x: bounds.x, y: bounds.y, width: 0, height: 0 };
}

export interface ViewGroupFrame {
  occurrenceId: string;
  bounds: Bounds;
  header: Bounds;
  content: Bounds;
  reserved: Bounds[];
  nativeContainer: boolean;
  /** Canonically assigned visible descendants wholly inside this appearance. */
  members: string[];
  directMembers: string[];
  /** Geometry only; callers must explicitly opt into a native-shell fallback. */
  enclosed: string[];
  /** Unowned occurrences fully enclosed by a native group/pool/lane shell. */
  geometricMembers: string[];
  /** Canonical members plus the conservative native-shell fallback and its descendants. */
  effectiveMembers: string[];
}

export interface GroupFrameControls {
  /** Incremental work charges; callers may throw to stop bounded resolution. */
  check?: (work: number) => void;
  index?: ContainerOccurrenceIndex;
}

/** A semantic owner becomes a painted frame when it actually encloses a member.
 * Native group/pool/lane shells remain frames when empty. This never changes
 * membership, source types, bounds, or occurrence assignments. */
export function viewGroupFrames(
  document: ModelDocument,
  profile: Profile,
  view: DiagramView,
  display: DiagramDisplayOptions = {},
  visibleIds?: ReadonlySet<string>,
  controls: GroupFrameControls = {},
): Map<string, ViewGroupFrame> {
  const index =
    controls.index ??
    new ContainerOccurrenceIndex(document, profile, view, undefined, controls.check);
  const facts = index.facts,
    types = new Map(profile.nodeTypes.map((type) => [type.id, type]));
  const nodes = Object.values(view.nodes);
  const ownedEntities = new Set([...facts.members.values()].flatMap((members) => [...members]));
  const result = new Map<string, ViewGroupFrame>();
  for (const node of nodes) {
    controls.check?.(1);
    if (!facts.containers.has(node.entityId) || (visibleIds && !visibleIds.has(node.id))) continue;
    const entity = document.entities[node.entityId],
      type = types.get(entity?.type);
    if (!entity || !type) continue;
    const enclosedMember = (id: string) => {
      controls.check?.(1);
      return (!visibleIds || visibleIds.has(id)) && encloses(node, view.nodes[id]);
    };
    const directMembers = index.members(node.id, undefined, controls.check).filter(enclosedMember);
    const members = index.movement(node.id, undefined, controls.check).filter(enclosedMember);
    const nativeContainer = isContainerType(type, profile.id);
    if (!nativeContainer && !members.length) continue;
    const enclosed = nodes
      .filter((other) => {
        controls.check?.(1);
        return (
          other.id !== node.id && (!visibleIds || visibleIds.has(other.id)) && encloses(node, other)
        );
      })
      .map((other) => other.id);
    const geometricMembers = nativeContainer
      ? enclosed.filter((id) => !ownedEntities.has(view.nodes[id].entityId))
      : [];
    const effectiveMembers = [...new Set([...members, ...geometricMembers])];
    const shown = nodeTypeForView(type, display, entity);
    const appearance = containerNodeAppearance(shown, node.width, node.height, entity.properties, {
      fallbackSystemId: profile.id,
      populated: effectiveMembers.length > 0,
      title: entityCaption(entity, shown, document),
    });
    if (!appearance) continue;
    const global = (bounds: Bounds): Bounds => ({
      ...bounds,
      x: node.x + bounds.x,
      y: node.y + bounds.y,
    });
    result.set(node.id, {
      occurrenceId: node.id,
      bounds: { x: node.x, y: node.y, width: node.width, height: node.height },
      header: global(appearance.header),
      content: global(appearance.content),
      reserved: appearance.reserved.map(global),
      nativeContainer,
      members,
      directMembers,
      enclosed,
      geometricMembers,
      effectiveMembers,
    });
  }
  // A geometric parent also contains the assigned descendants of its enclosed
  // child frame. Multiple parents remain explicit; no arbitrary winner is chosen.
  const direct = new Map([...result].map(([id, frame]) => [id, frame.effectiveMembers]));
  for (const frame of result.values()) {
    const visited = new Set([frame.occurrenceId]),
      pending = [...frame.effectiveMembers],
      members: string[] = [];
    for (let index = 0; index < pending.length; index++) {
      controls.check?.(1);
      const id = pending[index];
      if (visited.has(id) || !view.nodes[id] || !encloses(frame.bounds, view.nodes[id])) continue;
      visited.add(id);
      members.push(id);
      pending.push(...(direct.get(id) ?? []));
    }
    frame.effectiveMembers = members;
  }
  return result;
}

/** All applicable canonical ancestors; multiple memberships stay explicit. */
export function groupFrameAncestors(
  frames: ReadonlyMap<string, ViewGroupFrame>,
  occurrenceId: string,
): ViewGroupFrame[] {
  return [...frames.values()].filter((frame) => frame.effectiveMembers.includes(occurrenceId));
}

/** A membership link is implicit only in the actual containing owner occurrence. */
export function isContainedMembershipEdge(
  sourceId: string,
  targetId: string,
  owner: "source" | "target" | undefined,
  hasMember: (ownerId: string, memberId: string) => boolean,
): boolean {
  if (owner === undefined || sourceId === targetId) return false;
  return owner === "source" ? hasMember(sourceId, targetId) : hasMember(targetId, sourceId);
}

export function visibleViewEdges(
  document: ModelDocument,
  profile: Profile,
  view: DiagramView,
  frames: ReadonlyMap<string, ViewGroupFrame>,
): EdgeOccurrence[] {
  const edges = Object.values(view.edges);
  if (!frames.size) return edges;
  const types = new Map(profile.edgeTypes.map((type) => [type.id, type]));
  const hasMember = (ownerId: string, memberId: string) =>
    frames.get(ownerId)?.directMembers.includes(memberId) === true;
  return edges.filter((edge) => {
    const relation = document.relationships[edge.relationshipId];
    const owner =
      relation &&
      containerRelationOwner(
        types.get(relation.type),
        relation,
        profile.id,
        frames.has(edge.sourceOccurrenceId),
      );
    return !isContainedMembershipEdge(
      edge.sourceOccurrenceId,
      edge.targetOccurrenceId,
      owner,
      hasMember,
    );
  });
}

/** Owner-to-descendant body edges attach to the visible title region. Explicit
 * named ports are resolved first by callers and retain their original anchors. */
export function groupEndpointBounds(
  frame:
    | (Pick<ViewGroupFrame, "header" | "members"> &
        Partial<Pick<ViewGroupFrame, "effectiveMembers">>)
    | undefined,
  counterpartOccurrenceId: string,
): Bounds | undefined {
  return (frame?.effectiveMembers ?? frame?.members)?.includes(counterpartOccurrenceId)
    ? frame!.header
    : undefined;
}

export interface LayerNode extends Bounds {
  id: string;
  entityId: string;
  container: boolean;
  linkedIds: readonly string[];
}
export interface MembershipConnector {
  memberId: string;
  path: string;
  arrow: string;
}
/** Local coordinates of a read-only member → container overlay, without creating an editable edge. */
export function membershipConnectors(
  container: Bounds,
  members: readonly (Bounds & { id: string })[],
  rail = false,
): MembershipConnector[] {
  const end = { x: rail ? 12 : container.width / 2, y: rail ? container.height / 2 : 12 };
  return members.map((member) => {
    const start = {
      x: member.x - container.x + member.width / 2,
      y: member.y - container.y + member.height / 2,
    };
    const length = Math.hypot(end.x - start.x, end.y - start.y) || 1,
      ux = (end.x - start.x) / length,
      uy = (end.y - start.y) / length;
    return {
      memberId: member.id,
      path: `M ${start.x} ${start.y} L ${end.x} ${end.y}`,
      arrow: `M ${end.x - ux * 8 - uy * 4} ${end.y - uy * 8 + ux * 4} L ${end.x} ${end.y} L ${end.x - ux * 8 + uy * 4} ${end.y - uy * 8 - ux * 4}`,
    };
  });
}
/** Stable partial order. Container/container ties use area then ID, so cyclic source links cannot cycle paint order. */
export function orderContainerLayers<T extends LayerNode>(nodes: readonly T[]): T[] {
  const byEntity = new Map<string, T[]>();
  nodes.forEach((node) => {
    const rows = byEntity.get(node.entityId) ?? [];
    rows.push(node);
    byEntity.set(node.entityId, rows);
  });
  const rank = new Map(nodes.map((node, index) => [node.id, index])),
    outgoing = new Map<string, Set<string>>(),
    incoming = new Map(nodes.map((node) => [node.id, 0]));
  for (const node of nodes)
    if (node.container)
      for (const id of node.linkedIds)
        for (const target of byEntity.get(id) ?? []) {
          if (target.id === node.id || !bodiesOverlap(node, target)) continue;
          if (
            target.container &&
            (node.width * node.height < target.width * target.height ||
              (node.width * node.height === target.width * target.height &&
                node.id.localeCompare(target.id) > 0))
          )
            continue;
          const edges = outgoing.get(node.id) ?? new Set<string>();
          if (!edges.has(target.id)) {
            edges.add(target.id);
            incoming.set(target.id, incoming.get(target.id)! + 1);
            outgoing.set(node.id, edges);
          }
        }
  const byId = new Map(nodes.map((node) => [node.id, node])),
    ready = nodes.filter((node) => incoming.get(node.id) === 0),
    result: T[] = [];
  while (ready.length) {
    const node = ready.shift()!;
    result.push(node);
    for (const id of outgoing.get(node.id) ?? []) {
      incoming.set(id, incoming.get(id)! - 1);
      if (incoming.get(id) !== 0) continue;
      const target = byId.get(id)!,
        index = ready.findIndex((other) => rank.get(other.id)! > rank.get(id)!);
      if (index < 0) ready.push(target);
      else ready.splice(index, 0, target);
    }
  }
  return result.length === nodes.length ? result : [...nodes];
}

export function orderedViewNodes(
  document: ModelDocument,
  profile: Profile,
  view: DiagramView,
  frames?: ReadonlyMap<string, ViewGroupFrame>,
  index = new ContainerOccurrenceIndex(document, profile, view),
): NodeOccurrence[] {
  const facts = index.facts;
  frames ??= viewGroupFrames(document, profile, view, {}, undefined, { index });
  return orderContainerLayers(
    Object.values(view.nodes).map((node) => ({
      ...node,
      container:
        facts.containers.has(node.entityId) ||
        view.nodeHints?.[node.id]?.viewReferenceDisplay === "embed",
      linkedIds: [...(facts.links.get(node.entityId) ?? [])],
    })),
  ).sort(
    (a, b) =>
      Number(frames.has(b.id)) - Number(frames.has(a.id)) ||
      (frames.has(a.id) && frames.has(b.id)
        ? b.width * b.height - a.width * a.height || a.id.localeCompare(b.id)
        : 0),
  );
}
