import {
  compareId,
  createModelingContext,
  type ModelingContext,
  type ModelingNode,
  type ModelingSystem,
} from "../subsystems/data-type/modeling-context.ts";
import {
  buildSequenceOrder,
  sequenceMessageEvents,
  sequenceScope,
} from "../subsystems/sequence/model.ts";
import type { ModelDocument, Profile } from "./contracts.js";
import { modelingOwnerEdges, modelingTypeSlots } from "./modeling-operations.js";

export interface ModelingSceneNode {
  id: string;
  type: string;
  label: string;
  detail: string;
  x: number;
  y: number;
  width: number;
  height: number;
  shape: "card" | "row" | "actor" | "ellipse" | "frame" | "lifeline" | "event" | "execution";
  ownerId?: string;
  indent?: number;
}
export interface ModelingSceneEdge {
  id: string;
  sourceId: string;
  targetId: string;
  label: string;
  points: { x: number; y: number }[];
  dashed: boolean;
  arrow: "open" | "filled" | "triangle" | "none";
  cardinalities?: [string, string];
  hideLabel?: boolean;
}
export interface ModelingScene {
  renderer: ModelingSystem;
  width: number;
  height: number;
  nodes: ModelingSceneNode[];
  edges: ModelingSceneEdge[];
  notes: string[];
}
export interface ModelingSceneOptions {
  renderer: ModelingSystem;
  entityIds?: ReadonlySet<string>;
  relationshipIds?: ReadonlySet<string>;
  interactionId?: string;
}
const ownership = new Set(Object.values(modelingOwnerEdges));
const clipped = (text: string, maximum = 46) =>
  text.length > maximum ? `${text.slice(0, maximum - 1)}…` : text;
function memberDetail(ctx: ModelingContext, node: ModelingNode): string {
  const kind = ctx.canonical(node),
    slot = modelingTypeSlots[kind],
    type = slot ? ctx.target(node.id, slot) : undefined;
  const typeLabel = type?.label ?? (modelingTypeSlots[kind] ? "type unset" : "");
  if (["class:property", "class:parameter"].includes(kind))
    return [
      ctx.text(node, "direction"),
      typeLabel,
      `${ctx.number(node, "lower", 1)}..${ctx.text(node, "upper", "1")}`,
      ctx.property(node, "nullable") ? "nullable" : "",
    ]
      .filter(Boolean)
      .join(" · ");
  if (kind === "data-type:field")
    return [
      typeLabel,
      ctx.property(node, "required") ? "required" : "optional",
      ctx.property(node, "nullable") ? "nullable" : "",
    ]
      .filter(Boolean)
      .join(" · ");
  if (kind === "data-type:enum-value")
    return `${ctx.text(node, "literalKind", "string")}: ${ctx.text(node, "literal")}`;
  if (kind === "data-type:variant")
    return [ctx.text(node, "tagValue"), typeLabel].filter(Boolean).join(" · ");
  if (kind === "er:attribute")
    return [typeLabel, ctx.property(node, "nullable") ? "nullable" : "required"].join(" · ");
  if (kind === "er:key") return ctx.text(node, "kind", "candidate");
  if (kind === "er:key-member")
    return ctx.target(node.id, "er:key-member-attribute")?.label ?? "attribute unset";
  if (kind === "er:foreign-key")
    return `→ ${ctx.target(node.id, "er:references-key")?.label ?? "key unset"}`;
  if (kind === "er:foreign-key-member")
    return `${ctx.target(node.id, "er:source-attribute")?.label ?? "attribute unset"} → ${ctx.target(node.id, "er:target-key-member")?.label ?? "member unset"}`;
  if (kind === "data-type:scalar") return ctx.text(node, "scalarKind", "string");
  if (kind === "data-type:collection")
    return [
      ctx.text(node, "collectionKind", "list"),
      ...["item", "key", "value"].flatMap((slot) => {
        const target = ctx.target(node.id, `data-type:${slot}-type`);
        return target ? [`${slot}: ${target.label}`] : [];
      }),
    ].join(" · ");
  if (kind === "class:classifier") return ctx.text(node, "classifierKind", "class");
  if (kind === "er:entity")
    return [
      ctx.text(node, "modelLevel", "logical"),
      ctx.text(node, "storageFamily", "unspecified"),
    ].join(" · ");
  if (kind === "data-type:alias")
    return `${ctx.property(node, "opaque") ? "opaque" : "transparent"} → ${ctx.target(node.id, "data-type:alias-of")?.label ?? "type unset"}`;
  return ctx.canonical(node).split(":").at(-1)?.replaceAll("-", " ") ?? "";
}
function linkedSceneEdges(
  ctx: ModelingContext,
  nodes: ModelingSceneNode[],
  options: ModelingSceneOptions,
): ModelingSceneEdge[] {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  function boundary(node: ModelingSceneNode, toward: { x: number; y: number }) {
    const x = node.x + node.width / 2,
      y = node.y + node.height / 2,
      dx = toward.x - x,
      dy = toward.y - y;
    if (!dx && !dy) return { x, y };
    const scale =
      node.shape === "ellipse"
        ? 1 / Math.sqrt((dx / (node.width / 2)) ** 2 + (dy / (node.height / 2)) ** 2)
        : Math.min(
            dx ? node.width / 2 / Math.abs(dx) : Infinity,
            dy ? node.height / 2 / Math.abs(dy) : Infinity,
          );
    return { x: x + dx * scale, y: y + dy * scale };
  }
  return ctx.edges.flatMap((edge) => {
    if (
      (options.relationshipIds && !options.relationshipIds.has(edge.id)) ||
      ownership.has(ctx.canonical(edge))
    )
      return [];
    const source = byId.get(edge.sourceId),
      target = byId.get(edge.targetId);
    if (!source || !target || ctx.is(edge, "use-case:in-scope")) return [];
    const s = { x: source.x + source.width / 2, y: source.y + source.height / 2 },
      t = { x: target.x + target.width / 2, y: target.y + target.height / 2 };
    const type = ctx.canonical(edge),
      generalization = type.endsWith(":generalizes") || type === "class:realizes";
    const points =
      source.id === target.id
        ? [
            { x: source.x + source.width, y: s.y },
            { x: source.x + source.width + 28, y: s.y },
            { x: source.x + source.width + 28, y: source.y - 24 },
            { x: s.x, y: source.y - 24 },
            { x: s.x, y: source.y },
          ]
        : [boundary(source, t), boundary(target, s)];
    return [
      {
        id: edge.id,
        sourceId: edge.sourceId,
        targetId: edge.targetId,
        label: edge.label || type.split(":").at(-1)!.replaceAll("-", " "),
        points,
        ...(source.shape === "row" && modelingTypeSlots[source.type] === type && !edge.label
          ? { hideLabel: true }
          : {}),
        dashed: ["use-case:includes", "use-case:extends", "class:realizes"].includes(type),
        arrow: generalization
          ? ("triangle" as const)
          : type === "class:association" ||
              type === "er:relationship" ||
              type === "use-case:participates-in"
            ? ("none" as const)
            : ("open" as const),
        ...(["class:association", "er:relationship"].includes(type)
          ? {
              cardinalities: [
                `${ctx.number(edge, "sourceLower", 0)}..${ctx.text(edge, "sourceUpper", "*")}`,
                `${ctx.number(edge, "targetLower", 0)}..${ctx.text(edge, "targetUpper", "*")}`,
              ] as [string, string],
            }
          : {}),
      },
    ];
  });
}
function compartmentScene(ctx: ModelingContext, options: ModelingSceneOptions): ModelingScene {
  const visible = ctx.nodes.filter((node) => !options.entityIds || options.entityIds.has(node.id)),
    visibleIds = new Set(visible.map((item) => item.id));
  const members = new Set(
    ctx.edges
      .filter(
        (edge) =>
          ownership.has(ctx.canonical(edge)) &&
          visibleIds.has(edge.sourceId) &&
          visibleIds.has(edge.targetId),
      )
      .map((edge) => edge.targetId),
  );
  const roots = visible.filter((node) => !members.has(node.id));
  const nodes: ModelingSceneNode[] = [];
  let x = 28,
    y = 28,
    rowHeight = 0;
  for (const root of roots) {
    const rows: { item: ModelingNode; depth: number }[] = [],
      seen = new Set([root.id]);
    function collect(id: string, depth: number) {
      const children = ctx
        .outgoing(id)
        .filter((edge) => ownership.has(ctx.canonical(edge)))
        .map((edge) => ctx.document.entities[edge.targetId])
        .filter((child): child is ModelingNode => !!child && visibleIds.has(child.id))
        .sort(
          (a, b) =>
            ctx.canonical(a).localeCompare(ctx.canonical(b)) ||
            ctx.number(a, "ordinal") - ctx.number(b, "ordinal") ||
            compareId(a.id, b.id),
        );
      for (const child of children) {
        if (seen.has(child.id)) continue;
        seen.add(child.id);
        rows.push({ item: child, depth });
        if (depth < 8) collect(child.id, depth + 1);
      }
    }
    collect(root.id, 0);
    const height = 66 + rows.length * 43;
    nodes.push({
      id: root.id,
      type: ctx.canonical(root),
      label: root.label ?? root.id,
      detail: memberDetail(ctx, root),
      x,
      y,
      width: 330,
      height,
      shape: "card",
    });
    for (const [index, { item, depth }] of rows.entries())
      nodes.push({
        id: item.id,
        type: ctx.canonical(item),
        label: item.label ?? item.id,
        detail: memberDetail(ctx, item),
        x: x + 1,
        y: y + 65 + index * 43,
        width: 328,
        height: 43,
        shape: "row",
        ownerId: root.id,
        indent: depth,
      });
    rowHeight = Math.max(rowHeight, height);
    x += 374;
    if (x > 850) {
      x = 28;
      y += rowHeight + 72;
      rowHeight = 0;
    }
  }
  return {
    renderer: options.renderer,
    width: roots.length > 2 ? 1120 : Math.max(430, roots.length * 374),
    height: Math.max(280, y + rowHeight + 40),
    nodes,
    edges: linkedSceneEdges(ctx, nodes, options),
    notes: [
      "Compartment rows are canonical member objects. Editing a row updates that same object in every view.",
    ],
  };
}
function useCaseScene(ctx: ModelingContext, options: ModelingSceneOptions): ModelingScene {
  const visible = ctx.nodes.filter((node) => !options.entityIds || options.entityIds.has(node.id));
  const nodes: ModelingSceneNode[] = [],
    boundary = visible.filter((node) => ctx.is(node, "use-case:system-boundary"));
  const placed = new Set<string>();
  let y = 28;
  for (const frame of boundary) {
    const members = ctx
      .incoming(frame.id, "use-case:in-scope")
      .map((edge) => ctx.document.entities[edge.sourceId])
      .filter(
        (item): item is ModelingNode =>
          !!item && visible.some((node) => node.id === item.id) && !placed.has(item.id),
      );
    const height = Math.max(160, Math.ceil(members.length / 2) * 112 + 65);
    nodes.push({
      id: frame.id,
      type: ctx.canonical(frame),
      label: frame.label ?? frame.id,
      detail: "system scope",
      shape: "frame",
      x: 290,
      y,
      width: 580,
      height,
    });
    placed.add(frame.id);
    members.forEach((item, index) => {
      nodes.push({
        id: item.id,
        type: ctx.canonical(item),
        label: item.label ?? item.id,
        detail: ctx.text(item, "level", "user-goal"),
        shape: "ellipse",
        x: 320 + (index % 2) * 270,
        y: y + 54 + Math.floor(index / 2) * 112,
        width: 240,
        height: 76,
        ownerId: frame.id,
      });
      placed.add(item.id);
    });
    y += height + 50;
  }
  let actorY = 38;
  for (const item of visible.filter((item) => !placed.has(item.id))) {
    const actor =
      ctx.is(item, "use-case:actor") ||
      ["archimate4:businessActor", "archimate4:role", "dot-local:safe_team"].includes(
        ctx.canonical(item),
      );
    const useCase = ctx.is(item, "use-case:use-case");
    nodes.push({
      id: item.id,
      type: ctx.canonical(item),
      label: item.label ?? item.id,
      detail: memberDetail(ctx, item),
      shape: actor ? "actor" : useCase ? "ellipse" : "card",
      x: actor ? 35 : 330,
      y: actor ? actorY : y,
      width: actor ? 190 : 300,
      height: actor ? 112 : 76,
    });
    if (actor) actorY += 155;
    else y += 116;
  }
  return {
    renderer: options.renderer,
    width: 930,
    height: Math.max(280, y, actorY + 20),
    nodes,
    edges: linkedSceneEdges(ctx, nodes, options),
    notes: ["Scope comes from in-scope relations. A boundary's position never changes membership."],
  };
}
function sequenceScene(ctx: ModelingContext, options: ModelingSceneOptions): ModelingScene {
  const visible = (id: string) => !options.entityIds || options.entityIds.has(id);
  const root = options.interactionId
    ? ctx.document.entities[options.interactionId]
    : ctx.of("sequence", "interaction").find((item) => visible(item.id));
  if (!root)
    return {
      renderer: "sequence",
      width: 700,
      height: 280,
      nodes: [],
      edges: [],
      notes: ["Create an interaction and add lifeline roles to begin."],
    };
  const scope = (item: ModelingNode) => sequenceScope(ctx, item.id).root?.id === root.id;
  const lifelines = ctx
    .of("sequence", "lifeline")
    .filter((item) => visible(item.id) && scope(item))
    .sort(
      (a, b) =>
        ctx.number(a, "displayOrder") - ctx.number(b, "displayOrder") || compareId(a.id, b.id),
    );
  const xs = new Map(lifelines.map((item, index) => [item.id, 130 + index * 225]));
  const order = buildSequenceOrder(ctx.document, ctx.profile, root.id);
  const displayEvents = order.events
    .filter((item) => visible(item.id))
    .sort(
      (a, b) =>
        (order.ranks.get(a.id) ?? 0) - (order.ranks.get(b.id) ?? 0) ||
        ctx.number(a, "displayOrder") - ctx.number(b, "displayOrder") ||
        compareId(a.id, b.id),
    );
  const ys = new Map(displayEvents.map((item, index) => [item.id, 180 + index * 48]));
  const contextNodes = ctx.nodes.filter(
    (item) => visible(item.id) && !ctx.canonical(item).startsWith("sequence:"),
  );
  const interactionWidth = Math.max(560, lifelines.length * 225 + 90),
    width = interactionWidth + (contextNodes.length ? 330 : 0),
    height = Math.max(390, displayEvents.length * 48 + 260, contextNodes.length * 90 + 100);
  const nodes: ModelingSceneNode[] = [
    {
      id: root.id,
      type: ctx.canonical(root),
      label: root.label ?? root.id,
      detail: "interaction",
      x: 20,
      y: 12,
      width: interactionWidth - 40,
      height: height - 24,
      shape: "frame",
    },
  ];
  for (const fragment of ctx
    .of("sequence", "fragment")
    .filter((item) => visible(item.id) && scope(item))) {
    const events = displayEvents.filter((item) =>
      sequenceScope(ctx, item.id).ancestors.some((ancestor) => ancestor.id === fragment.id),
    );
    const top = events.length
      ? Math.min(...events.map((item) => ys.get(item.id)!)) - 32
      : height - 100;
    const bottom = events.length
      ? Math.max(...events.map((item) => ys.get(item.id)!)) + 36
      : height - 35;
    nodes.push({
      id: fragment.id,
      type: ctx.canonical(fragment),
      label: `${ctx.text(fragment, "operator")} · ${fragment.label ?? ""}`,
      detail: "fragment",
      x: 47,
      y: top,
      width: interactionWidth - 94,
      height: Math.max(70, bottom - top),
      shape: "frame",
      ownerId: root.id,
    });
    for (const operand of ctx
      .children(fragment.id, "sequence:has-operand")
      .filter((item) => visible(item.id))) {
      const first = events.find((item) =>
        sequenceScope(ctx, item.id).ancestors.some((ancestor) => ancestor.id === operand.id),
      );
      nodes.push({
        id: operand.id,
        type: ctx.canonical(operand),
        label: `[${ctx.text(operand, "guard", operand.label ?? "")}]`,
        detail: "operand",
        x: 56,
        y: first ? ys.get(first.id)! - 25 : top + 26 + ctx.number(operand, "ordinal") * 24,
        width: interactionWidth - 112,
        height: 22,
        shape: "row",
        ownerId: fragment.id,
      });
    }
  }
  for (const lifeline of lifelines)
    nodes.push({
      id: lifeline.id,
      type: ctx.canonical(lifeline),
      label: ctx.text(lifeline, "roleName", lifeline.label ?? ""),
      detail:
        ctx.target(lifeline.id, "sequence:represents")?.label ??
        ctx.target(lifeline.id, "sequence:typed-by")?.label ??
        "lifeline role",
      x: xs.get(lifeline.id)! - 84,
      y: 55,
      width: 168,
      height: height - 85,
      shape: "lifeline",
      ownerId: root.id,
    });
  for (const event of displayEvents) {
    const lifeline = ctx.target(event.id, "sequence:on-lifeline"),
      x = lifeline && xs.get(lifeline.id);
    if (x === undefined) continue;
    nodes.push({
      id: event.id,
      type: ctx.canonical(event),
      label: event.label ?? event.id,
      detail: ctx.text(event, "eventKind"),
      x: x - 5,
      y: ys.get(event.id)! - 5,
      width: 10,
      height: 10,
      shape: "event",
      ownerId: lifeline!.id,
    });
  }
  for (const execution of ctx
    .of("sequence", "execution")
    .filter((item) => visible(item.id) && scope(item))) {
    const lifeline = ctx.target(execution.id, "sequence:execution-on"),
      start = ctx.target(execution.id, "sequence:starts-at"),
      finish = ctx.target(execution.id, "sequence:finishes-at");
    const x = lifeline && xs.get(lifeline.id),
      top = start && ys.get(start.id),
      bottom = finish && ys.get(finish.id);
    if (x !== undefined && top !== undefined && bottom !== undefined)
      nodes.push({
        id: execution.id,
        type: ctx.canonical(execution),
        label: execution.label ?? execution.id,
        detail: "execution",
        x: x - 8,
        y: top,
        width: 16,
        height: Math.max(10, bottom - top),
        shape: "execution",
      });
  }
  contextNodes.forEach((item, index) =>
    nodes.push({
      id: item.id,
      type: ctx.canonical(item),
      label: item.label ?? item.id,
      detail: memberDetail(ctx, item),
      x: interactionWidth + 18,
      y: 55 + index * 90,
      width: 280,
      height: 68,
      shape: "card",
    }),
  );
  const edges: ModelingSceneEdge[] = [];
  for (const message of ctx.rels("sequence", "message")) {
    if (options.relationshipIds && !options.relationshipIds.has(message.id)) continue;
    const { send, receive } = sequenceMessageEvents(ctx, message),
      sx = xs.get(message.sourceId),
      tx = xs.get(message.targetId);
    const sy = send && ys.get(send.id),
      ty = receive && ys.get(receive.id);
    if (sx === undefined || tx === undefined || sy === undefined || ty === undefined) continue;
    const kind = ctx.text(message, "messageKind", "sync-call");
    edges.push({
      id: message.id,
      sourceId: message.sourceId,
      targetId: message.targetId,
      label: message.label ?? "Message",
      points:
        sx === tx
          ? [
              { x: sx, y: sy },
              { x: sx + 65, y: sy },
              { x: sx + 65, y: ty },
              { x: tx, y: ty },
            ]
          : [
              { x: sx, y: sy },
              { x: tx, y: ty },
            ],
      dashed: kind === "reply",
      arrow: kind === "sync-call" ? "filled" : "open",
    });
  }
  edges.push(
    ...linkedSceneEdges(ctx, nodes, options).filter((edge) => {
      const source = ctx.document.relationships[edge.id],
        kind = source && ctx.canonical(source);
      return (
        kind &&
        (!kind.startsWith("sequence:") ||
          ["sequence:typed-by", "sequence:represents", "sequence:executes"].includes(kind))
      );
    }),
  );
  return {
    renderer: "sequence",
    width,
    height,
    nodes,
    edges,
    notes: [
      "Y positions respect the authored partial order; independent events are staggered for readability without creating order.",
      ...(order.cyclic.length
        ? ["Invalid causal cycle: repair the source order before relying on this display."]
        : []),
    ],
  };
}

export function buildModelingScene(
  document: ModelDocument,
  profile: Profile,
  options: ModelingSceneOptions,
): ModelingScene {
  const ctx = createModelingContext(document, profile);
  return options.renderer === "sequence"
    ? sequenceScene(ctx, options)
    : options.renderer === "use-case"
      ? useCaseScene(ctx, options)
      : compartmentScene(ctx, options);
}
export const escapeModelingSvg = (value: string): string =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
/** Escaped, self-contained SVG usable by the live canvas and read-only previews. */
export function modelingSceneSvg(scene: ModelingScene): string {
  const esc = escapeModelingSvg,
    nodeSvg = (node: ModelingSceneNode) => {
      const { x, y, width: w, height: h } = node,
        title = `<title>${esc(node.label)} — ${esc(node.type)}${node.detail ? ` · ${esc(node.detail)}` : ""}</title>`;
      const label = (tx: number, ty: number, value: string, css = "label", anchor = "start") =>
        `<text x="${tx}" y="${ty}" class="${css}" text-anchor="${anchor}">${esc(clipped(value))}</text>`;
      let body = "";
      if (node.shape === "actor")
        body = `<circle cx="${x + w / 2}" cy="${y + 15}" r="12"/><path d="M ${x + w / 2} ${y + 27} v 34 m -26 -20 h 52 m -26 20 l -23 27 m 23 -27 l 23 27" fill="none"/>${label(x + w / 2, y + 97, node.label, "label", "middle")}`;
      else if (node.shape === "ellipse")
        body = `<ellipse cx="${x + w / 2}" cy="${y + h / 2}" rx="${w / 2}" ry="${h / 2}"/>${label(x + w / 2, y + h / 2 - 2, node.label, "label", "middle")}${label(x + w / 2, y + h / 2 + 17, node.detail, "detail", "middle")}`;
      else if (node.shape === "lifeline")
        body = `<path class="lifeline" d="M ${x + w / 2} ${y + 58} V ${y + h}"/><rect x="${x}" y="${y}" width="${w}" height="58" rx="4"/>${label(x + w / 2, y + 24, node.label, "label", "middle")}${label(x + w / 2, y + 44, node.detail, "detail", "middle")}`;
      else if (node.shape === "event") body = `<circle cx="${x + w / 2}" cy="${y + h / 2}" r="5"/>`;
      else if (node.shape === "execution")
        body = `<rect x="${x}" y="${y}" width="${w}" height="${h}"/>`;
      else if (node.shape === "frame")
        body = `<rect class="frame" x="${x}" y="${y}" width="${w}" height="${h}" rx="3"/>${label(x + 12, y + 22, node.label)}`;
      else if (node.shape === "row")
        body = `<rect class="member" x="${x}" y="${y}" width="${w}" height="${h}"/>${label(x + 12 + (node.indent ?? 0) * 14, y + 16, node.label)}${h > 25 ? label(x + 12 + (node.indent ?? 0) * 14, y + 33, node.detail, "detail") : ""}`;
      else
        body = `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="5"/>${label(x + 12, y + 25, node.label)}${label(x + 12, y + 46, node.detail, "detail")}`;
      return `<g data-entity-id="${esc(node.id)}" class="modeling-object modeling-${node.shape}" tabindex="0" role="button" aria-label="${esc(node.label)}">${title}${body}</g>`;
    };
  const edgeSvg = (edge: ModelingSceneEdge) => {
    const first = edge.points[0],
      last = edge.points.at(-1)!;
    const path = edge.points
      .map((point, index) => `${index ? "L" : "M"} ${point.x} ${point.y}`)
      .join(" ");
    const midpoint = edge.points[Math.floor((edge.points.length - 1) / 2)]!;
    return `<g data-relationship-id="${esc(edge.id)}" class="modeling-object modeling-edge" tabindex="0" role="button" aria-label="${esc(edge.label)}"><title>${esc(edge.label)}</title><path class="edge-hit" d="${path}"/><path class="edge" d="${path}"${edge.dashed ? ' stroke-dasharray="6 4"' : ""}${edge.arrow !== "none" ? ` marker-end="url(#modeling-arrow-${edge.arrow})"` : ""}/>${edge.hideLabel ? "" : `<text class="edge-label" x="${edge.points.length > 2 ? midpoint.x + 8 : (first.x + last.x) / 2}" y="${edge.points.length > 2 ? midpoint.y - 8 : (first.y + last.y) / 2 - 8}" text-anchor="middle">${esc(clipped(edge.label, 40))}</text>`}${edge.cardinalities ? `<text class="detail" x="${first.x + 10}" y="${first.y + 18}">${esc(edge.cardinalities[0])}</text><text class="detail" x="${last.x - 10}" y="${last.y + 18}" text-anchor="end">${esc(edge.cardinalities[1])}</text>` : ""}</g>`;
  };
  const frames = scene.nodes.filter((node) => node.shape === "frame"),
    foreground = scene.nodes.filter((node) => node.shape !== "frame");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${scene.width}" height="${scene.height}" viewBox="0 0 ${scene.width} ${scene.height}" role="img" aria-label="${esc(scene.renderer)} model"><style>
    .modeling-object{stroke:#496075;stroke-width:1.4;fill:#f4f8fc;cursor:pointer}.label{font:600 13px system-ui;fill:#1f3345;stroke:none}.detail{font:11px system-ui;fill:#546879;stroke:none}.frame{fill:#f6f8fa;fill-opacity:.32;stroke-dasharray:6 3}.member{fill:#fff;stroke:#dbe2ea;stroke-width:.7}.lifeline{stroke-dasharray:5 5;fill:none}.edge{fill:none;stroke:#53697c;stroke-width:1.5}.edge-hit{fill:none;stroke:transparent;stroke-width:16}.edge-label{font:12px system-ui;fill:#334b5d;stroke:#fff;stroke-width:4;paint-order:stroke}.is-selected>rect,.is-selected>ellipse,.is-selected>circle,.is-selected>.edge{stroke:#2563eb;stroke-width:3}.is-highlighted>rect,.is-highlighted>ellipse{stroke:#ca8a04;stroke-width:3}.modeling-event circle{fill:#435b70}.modeling-execution rect{fill:#dce7f3}
    </style><defs><marker id="modeling-arrow-open" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M 1 1 L 9 5 L 1 9" fill="none" stroke="#53697c"/></marker><marker id="modeling-arrow-filled" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 Z" fill="#53697c"/></marker><marker id="modeling-arrow-triangle" viewBox="0 0 12 12" refX="11" refY="6" markerWidth="10" markerHeight="10" orient="auto-start-reverse"><path d="M 1 1 L 11 6 L 1 11 Z" fill="#fff" stroke="#53697c"/></marker></defs>${frames.map(nodeSvg).join("")}${scene.renderer === "sequence" ? foreground.map(nodeSvg).join("") + scene.edges.map(edgeSvg).join("") : scene.edges.map(edgeSvg).join("") + foreground.map(nodeSvg).join("")}</svg>`;
}
