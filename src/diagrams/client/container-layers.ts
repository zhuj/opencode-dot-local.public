import { containerNodeAppearance } from "../container-node-appearance.js";
import {
  bodiesOverlap,
  isContainedMembershipEdge,
  membershipConnectors,
  orderContainerLayers,
} from "../container-presentation.js";
import type { NodeShape, NodeType, Properties } from "../contracts.js";
import { decodeEndpointKey, nodeKey } from "../glsp/wire.js";

interface SceneItem {
  id: string;
  args?: Record<string, unknown>;
  position?: { x: number; y: number };
  size?: { width: number; height: number };
  sourceId?: string;
  targetId?: string;
}
const linksCache = new Map<string, string[]>();
export function containerLinks(value: unknown): string[] {
  if (typeof value !== "string" || !value) return [];
  const cached = linksCache.get(value);
  if (cached) return cached;
  try {
    const ids: unknown = JSON.parse(value);
    const result = Array.isArray(ids)
      ? ids.filter((id): id is string => typeof id === "string")
      : [];
    if (linksCache.size > 256) linksCache.clear();
    linksCache.set(value, result);
    return result;
  } catch {
    return [];
  }
}

/** At gesture start, carry assigned appearances only when their current bodies overlap a moving container. */
export function containerMovementSelection(
  ids: readonly string[],
  children: readonly SceneItem[],
): string[] {
  const byId = new Map(children.map((item) => [item.id, item]));
  const moving = new Set(ids.filter((id) => byId.has(id)));
  for (const id of moving) {
    const item = byId.get(id);
    if (item?.args?.container !== true || !item.position || !item.size) continue;
    const bounds = { ...item.position, ...item.size };
    for (const member of containerLinks(
      item.args.containerMoveMembers ?? item.args.containerMembers,
    )) {
      const key = nodeKey(member);
      const child = byId.get(key);
      if (
        child?.position &&
        child.size &&
        bodiesOverlap(bounds, { ...child.position, ...child.size })
      )
        moving.add(key);
    }
  }
  return [...moving];
}

/** Also runs before the transient position-only fast path, so dragging cannot retain stale z-order. */
export function orderSceneContainers<T extends SceneItem>(parent: {
  children: readonly T[];
  move(child: T, index: number): void;
}): boolean {
  const children = parent.children;
  const nodes = children.filter(
    (item) => item.position && item.size && typeof item.args?.entityId === "string",
  );
  const ordered = orderContainerLayers(
    nodes.map((item) => ({
      id: item.id,
      entityId: String(item.args!.entityId),
      ...item.position!,
      ...item.size!,
      container: item.args?.container === true,
      linkedIds: containerLinks(item.args?.containerLinks),
      item,
    })),
  ).map((item) => item.item);
  const nodeSet = new Set(nodes);
  let index = 0;
  const layered = children.map((child) => (nodeSet.has(child) ? ordered[index++] : child));
  const frameNodes = ordered
    .filter((node) => node.args?.groupFrame === true)
    .sort(
      (a, b) =>
        b.size!.width * b.size!.height - a.size!.width * a.size!.height || a.id.localeCompare(b.id),
    );
  const frames = new Set(frameNodes);
  const desired = [...frameNodes, ...layered.filter((child) => !frames.has(child))];
  if (desired.every((child, i) => child === children[i])) return false;
  for (let i = 0; i < desired.length; i++)
    if (parent.children[i] !== desired[i]) parent.move(desired[i], i);
  return true;
}

/** Follow current positions during live layout. Derived arrows never enter the source operation stream. */
export function updateMembershipGeometry(children: readonly SceneItem[]): void {
  const byId = new Map(children.map((item) => [item.id, item]));
  const inside = (item: SceneItem, id: string): boolean => {
    const member = byId.get(nodeKey(id));
    return !!(
      item.position &&
      item.size &&
      member?.position &&
      member.size &&
      member !== item &&
      member.position.x >= item.position.x &&
      member.position.y >= item.position.y &&
      member.position.x + member.size.width <= item.position.x + item.size.width &&
      member.position.y + member.size.height <= item.position.y + item.size.height
    );
  };
  const frameSeeds = new Map(
    children
      .filter((item) => item.args?.container === true)
      .map((item) => [
        item.id,
        [
          ...containerLinks(item.args!.containerMoveMembers ?? item.args!.containerMembers),
          ...containerLinks(item.args!.containerGeometricCandidates),
        ].filter((id) => inside(item, id)),
      ]),
  );
  const frameMembers = new Map<string, Set<string>>();
  for (const item of children) {
    if (!item.args || !item.position || !item.size) continue;
    if (item.args.container === true) {
      const pending = [...(frameSeeds.get(item.id) ?? [])],
        visited = new Set<string>(),
        members: string[] = [];
      while (pending.length) {
        const id = pending.shift()!;
        if (visited.has(id) || !inside(item, id)) continue;
        visited.add(id);
        members.push(id);
        pending.push(...(frameSeeds.get(nodeKey(id)) ?? []));
      }
      const active = item.args.nativeContainer === true || members.length > 0;
      let properties: Properties = {};
      try {
        const decoded: unknown = JSON.parse(
          String(item.args.notationProperties ?? item.args.bpmnProperties ?? "{}"),
        );
        if (decoded && typeof decoded === "object" && !Array.isArray(decoded))
          properties = decoded as Properties;
      } catch {
        /* A malformed hint cannot create content. */
      }
      const type: NodeType = {
        id: String(item.args.localTypeId ?? ""),
        localTypeId: String(item.args.localTypeId ?? ""),
        systemId: String(item.args.systemId ?? ""),
        label: String(item.args.typeLabel ?? ""),
        shape: String(item.args.shape ?? "rounded") as NodeShape,
        color: String(item.args.color ?? ""),
        fill: typeof item.args.fill === "string" && item.args.fill ? item.args.fill : undefined,
        icon: typeof item.args.icon === "string" && item.args.icon ? item.args.icon : undefined,
        sourceKind: item.args.sourceKind === "dot-local" ? "dot-local" : undefined,
        junction:
          item.args.junction === "and" || item.args.junction === "or"
            ? item.args.junction
            : undefined,
        special:
          item.args.special === "annotation" || item.args.special === "view"
            ? item.args.special
            : undefined,
      };
      const appearance = active
        ? containerNodeAppearance(type, item.size.width, item.size.height, properties, {
            status: typeof item.args.status === "string" ? item.args.status : undefined,
            populated: members.length > 0,
            title: String(item.args.frameTitle ?? item.args.label ?? ""),
          })
        : undefined;
      item.args.groupFrame = appearance !== undefined;
      item.args.groupFrameMembers = appearance ? JSON.stringify(members) : "";
      item.args.groupFrameHeader = appearance ? JSON.stringify(appearance.header) : "";
      if (appearance)
        frameMembers.set(
          item.id,
          new Set(containerLinks(item.args.containerMembers).filter((id) => inside(item, id))),
        );
    }
    if (item.args.showMembership !== true) continue;
    const members = containerLinks(item.args.containerMembers).flatMap((id) => {
      const member = byId.get(nodeKey(id));
      return member?.position && member.size ? [{ id, ...member.position, ...member.size }] : [];
    });
    item.args.membershipGeometry = JSON.stringify(
      membershipConnectors(
        { ...item.position, ...item.size },
        members,
        item.args.membershipRail === true,
      ),
    );
  }
  const hasMember = (ownerId: string, memberId: string) =>
    frameMembers.get(nodeKey(ownerId))?.has(memberId) === true;
  for (const item of children) {
    const owner = item.args?.membershipOwner;
    if (!item.args || (owner !== "source" && owner !== "target")) continue;
    const source = item.sourceId && decodeEndpointKey(item.sourceId),
      target = item.targetId && decodeEndpointKey(item.targetId);
    item.args.membershipHidden = !!(
      source &&
      target &&
      isContainedMembershipEdge(source.occurrenceId, target.occurrenceId, owner, hasMember)
    );
  }
}
