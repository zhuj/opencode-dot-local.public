import type {
  NotationEdge,
  NotationNode,
  Properties,
  Scalar,
  SystemPin,
} from "../base/notation.ts";
import { objectReference, parseObjectReference } from "../object-reference-values.ts";

/** Small, source-only contract shared by the five modeling vocabularies. No editor dependencies. */
export interface ModelingNode {
  id: string;
  type: string;
  label?: string;
  properties: Readonly<Properties>;
}
export interface ModelingEdge extends ModelingNode {
  sourceId: string;
  targetId: string;
}
export interface ModelingDocument {
  entities: Readonly<Record<string, ModelingNode>>;
  relationships: Readonly<Record<string, ModelingEdge>>;
}
export interface ModelingTypeIdentity {
  id: string;
  systemId?: string;
  localTypeId?: string;
  sourceKind?: string;
}
export interface ModelingProfile extends SystemPin {
  systems?: readonly SystemPin[];
  nodeTypes: readonly (ModelingTypeIdentity & Pick<NotationNode, "properties">)[];
  edgeTypes: readonly (ModelingTypeIdentity & Partial<NotationEdge>)[];
}
export interface ModelingDiagnostic {
  code: string;
  message: string;
  severity: "error" | "warning" | "info";
  elementIds: string[];
}
export type ModelingSystem = "use-case" | "data-type" | "class" | "sequence" | "er";
export const MODELING_SYSTEMS: readonly ModelingSystem[] = [
  "use-case",
  "data-type",
  "class",
  "sequence",
  "er",
];
export const MODELING_VERSION = "0.1.0";
export const DATA_DEFINITIONS = [
  "scalar",
  "record",
  "enum",
  "alias",
  "collection",
  "union",
] as const;
export const DATA_DEFINITION_IDS: readonly string[] = DATA_DEFINITIONS.map(
  (id) => `data-type:${id}`,
);

export function typeIdentity(profile: ModelingProfile, type: ModelingTypeIdentity): string {
  if (type.sourceKind === "dot-local")
    return `dot-local:${type.localTypeId ?? type.id.replace(/^dot-local:/, "")}`;
  if (type.systemId)
    return `${type.systemId}:${type.localTypeId ?? type.id.replace(`${type.systemId}:`, "")}`;
  return type.id.includes(":") ? type.id : `${profile.id}:${type.localTypeId ?? type.id}`;
}
export const compareId = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

export function createModelingContext(document: ModelingDocument, profile: ModelingProfile) {
  const diagnostics: ModelingDiagnostic[] = [];
  const nodeTypes = new Map(profile.nodeTypes.map((type) => [type.id, type]));
  const edgeTypes = new Map(profile.edgeTypes.map((type) => [type.id, type]));
  const nodes = Object.values(document.entities);
  const edges = Object.values(document.relationships);
  const outgoingIndex = new Map<string, ModelingEdge[]>(),
    incomingIndex = new Map<string, ModelingEdge[]>();
  for (const edge of edges) {
    const from = outgoingIndex.get(edge.sourceId) ?? [];
    from.push(edge);
    outgoingIndex.set(edge.sourceId, from);
    const to = incomingIndex.get(edge.targetId) ?? [];
    to.push(edge);
    incomingIndex.set(edge.targetId, to);
  }
  const canonical = (item: ModelingNode) => {
    const type = nodeTypes.get(item.type) ?? edgeTypes.get(item.type);
    return type ? typeIdentity(profile, type) : item.type;
  };
  const active = (system: ModelingSystem) =>
    profile.systems
      ? profile.systems.some((pin) => pin.id === system && pin.version === MODELING_VERSION)
      : profile.id === system && profile.version === MODELING_VERSION;
  const is = (item: ModelingNode | undefined, id: string): boolean =>
    !!item && canonical(item) === id;
  const of = (system: ModelingSystem, kind?: string) =>
    active(system)
      ? nodes.filter((item) =>
          kind ? is(item, `${system}:${kind}`) : canonical(item).startsWith(`${system}:`),
        )
      : [];
  const rels = (system: ModelingSystem, kind?: string) =>
    active(system)
      ? edges.filter((item) =>
          kind ? is(item, `${system}:${kind}`) : canonical(item).startsWith(`${system}:`),
        )
      : [];
  const outgoing = (id: string, kind?: string) =>
    (outgoingIndex.get(id) ?? []).filter((edge) => !kind || is(edge, kind));
  const incoming = (id: string, kind?: string) =>
    (incomingIndex.get(id) ?? []).filter((edge) => !kind || is(edge, kind));
  const target = (id: string, kind: string): ModelingNode | undefined => {
    const edge = outgoing(id, kind)[0];
    return edge ? document.entities[edge.targetId] : undefined;
  };
  const parent = (id: string, kinds: readonly string[]): ModelingNode | undefined => {
    const edge = incoming(id).find((edge) => kinds.includes(canonical(edge)));
    return edge ? document.entities[edge.sourceId] : undefined;
  };
  const children = (id: string, kind: string) =>
    outgoing(id, kind)
      .map((edge) => document.entities[edge.targetId])
      .filter((item): item is ModelingNode => !!item);
  const property = (item: ModelingNode, key: string): Scalar | undefined =>
    item.properties[key] ??
    (nodeTypes.get(item.type)?.properties ?? edgeTypes.get(item.type)?.properties)?.[key]?.default;
  const text = (item: ModelingNode, key: string, fallback = "") =>
    String(property(item, key) ?? fallback);
  const number = (item: ModelingNode, key: string, fallback = 0) => {
    const value = property(item, key);
    return typeof value === "number" ? value : fallback;
  };
  function report(
    code: string,
    message: string,
    ids: readonly string[],
    severity: ModelingDiagnostic["severity"] = "error",
  ) {
    diagnostics.push({ code, message, elementIds: [...new Set(ids)], severity });
  }
  function reference(
    item: ModelingNode,
    key: string,
    allowed: readonly string[],
    required = false,
  ): ModelingNode | undefined {
    const value = property(item, key);
    if (value === undefined || value === "") {
      if (required)
        report(
          "modeling_missing_reference",
          `${key} needs a canonical object reference.`,
          [item.id],
          "warning",
        );
      return;
    }
    const parsed = typeof value === "string" ? parseObjectReference(value) : undefined;
    const edgeReference = parsed?.kind === "object" && parsed.type.startsWith("edge:");
    const candidates = edgeReference ? edges : nodes;
    const found =
      parsed?.kind === "object"
        ? candidates.find((candidate) => {
            const objectType = `${edgeReference ? "edge" : "node"}:${canonical(candidate)}`;
            return (
              (parsed.type === objectType && parsed.id === candidate.id) ||
              (!edgeReference &&
                parsed.type === candidate.properties.sourceType &&
                parsed.id === candidate.properties.sourceId)
            );
          })
        : undefined;
    if (!found || !allowed.includes(canonical(found))) {
      report(
        "modeling_invalid_reference",
        `${key} must name an existing ${allowed.join(" or ")} using its canonical reference.`,
        [item.id],
      );
      return;
    }
    return found;
  }
  function single(id: string, edgeKind: string, required = true): ModelingNode | undefined {
    const links = outgoing(id, edgeKind);
    if (links.length > 1)
      report("modeling_multiple_slot", `${edgeKind} has one target.`, [
        id,
        ...links.map((edge) => edge.id),
      ]);
    if (required && !links.length)
      report("modeling_missing_slot", `Choose a target for ${edgeKind}.`, [id], "warning");
    return links[0] ? document.entities[links[0].targetId] : undefined;
  }
  function owned(item: ModelingNode, kinds: readonly string[]): ModelingNode | undefined {
    const links = incoming(item.id).filter((edge) => kinds.includes(canonical(edge)));
    if (links.length > 1)
      report("modeling_multiple_owner", "A member has one canonical owner.", [
        item.id,
        ...links.map((edge) => edge.sourceId),
      ]);
    if (!links.length)
      report(
        "modeling_missing_owner",
        "Attach this member to its canonical owner.",
        [item.id],
        "warning",
      );
    return links[0] ? document.entities[links[0].sourceId] : undefined;
  }
  function uniqueMembers(owner: ModelingNode, edgeKind: string, names = true) {
    const members = children(owner.id, edgeKind);
    const ordinals = new Map<number, string>(),
      labels = new Map<string, string>();
    for (const member of members) {
      const ordinal = number(member, "ordinal", -1);
      if (!Number.isSafeInteger(ordinal) || ordinal < 0)
        report("modeling_invalid_ordinal", "Member ordinal must be a non-negative safe integer.", [
          member.id,
        ]);
      const previous = ordinals.get(ordinal);
      if (previous)
        report("modeling_duplicate_ordinal", "Members of one collection need distinct ordinals.", [
          owner.id,
          previous,
          member.id,
        ]);
      ordinals.set(ordinal, member.id);
      const name = member.label?.trim();
      if (names && name) {
        const duplicate = labels.get(name);
        if (duplicate)
          report(
            "modeling_duplicate_member_name",
            "Member names must be distinct within their owner.",
            [owner.id, duplicate, member.id],
          );
        labels.set(name, member.id);
      }
    }
    return members.sort(
      (a, b) => number(a, "ordinal") - number(b, "ordinal") || compareId(a.id, b.id),
    );
  }
  const ref = (item: ModelingNode, edge = false) =>
    objectReference({ type: `${edge ? "edge" : "node"}:${canonical(item)}`, id: item.id });
  return {
    document,
    profile,
    diagnostics,
    nodes,
    edges,
    canonical,
    active,
    is,
    of,
    rels,
    outgoing,
    incoming,
    target,
    parent,
    children,
    property,
    text,
    number,
    report,
    reference,
    single,
    owned,
    uniqueMembers,
    ref,
  };
}
export type ModelingContext = ReturnType<typeof createModelingContext>;

/** Detects cycles without recursion; large or malformed models remain bounded. */
export function topologicalRanks(
  ids: readonly string[],
  links: readonly { sourceId: string; targetId: string }[],
) {
  const known = new Set(ids),
    incoming = new Map(ids.map((id) => [id, 0])),
    targets = new Map<string, Set<string>>();
  for (const { sourceId, targetId } of links) {
    if (!known.has(sourceId) || !known.has(targetId)) continue;
    const set = targets.get(sourceId) ?? new Set<string>();
    if (!set.has(targetId)) {
      set.add(targetId);
      incoming.set(targetId, (incoming.get(targetId) ?? 0) + 1);
    }
    targets.set(sourceId, set);
  }
  const ready = ids.filter((id) => incoming.get(id) === 0).sort(compareId),
    ranks = new Map<string, number>();
  const order: string[] = [];
  let cursor = 0;
  for (const id of ready) ranks.set(id, 0);
  while (cursor < ready.length) {
    const id = ready[cursor++];
    if (id === undefined) continue;
    order.push(id);
    for (const next of [...(targets.get(id) ?? [])].sort(compareId)) {
      ranks.set(next, Math.max(ranks.get(next) ?? 0, (ranks.get(id) ?? 0) + 1));
      incoming.set(next, (incoming.get(next) ?? 1) - 1);
      if (incoming.get(next) === 0) ready.push(next);
    }
  }
  const ordered = new Set(order);
  return { ranks, order, cyclic: ids.filter((id) => !ordered.has(id)) };
}

export function validateMultiplicity(
  ctx: ModelingContext,
  node: ModelingNode,
  lowerKey = "lower",
  upperKey = "upper",
) {
  const lower = ctx.number(node, lowerKey, 1),
    upper = ctx.text(node, upperKey, "1");
  const maximum = upper === "*" ? Infinity : /^\d+$/.test(upper) ? Number(upper) : NaN;
  if (
    !Number.isSafeInteger(lower) ||
    lower < 0 ||
    !(maximum === Infinity || Number.isSafeInteger(maximum)) ||
    maximum < lower
  )
    ctx.report(
      "modeling_invalid_multiplicity",
      `${lowerKey}/${upperKey} must be a non-negative lower bound and an integer upper bound ≥ lower, or *.`,
      [node.id],
    );
}
