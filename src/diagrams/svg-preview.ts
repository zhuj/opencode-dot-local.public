import {
  type BpmnCaption,
  type BpmnPrimitive,
  bpmnAppearance,
  bpmnCaptionLines,
  bpmnCaptionText,
} from "./bpmn-appearance.js";
import { routePath, routeSegments, routeTangent } from "./client/routing.js";
import { effectiveEdgeRouting } from "./connection-preferences.js";
import { containerNodeAppearance } from "./container-node-appearance.js";
import {
  ContainerOccurrenceIndex,
  containerMemberOccurrences,
  membershipConnectors,
  orderedViewNodes,
  viewGroupFrames,
  visibleViewEdges,
} from "./container-presentation.js";
import type {
  Bounds,
  DiagramDisplayOptions,
  Entity,
  ModelSnapshot,
  Point,
  Profile,
  ViewProjection,
} from "./contracts.js";
import { dfdAppearance } from "./dfd-appearance.js";
import { edgeAppearance, edgeDash, markerShape } from "./edge-appearance.js";
import { resolveEdgeLabelGeometry } from "./edge-label-geometry.js";
import {
  captionBoxAttributes,
  effectiveLabelAppearance,
  routeCaption,
  routeLabelPosition,
} from "./edge-labels.js";
import {
  embeddedContentPanel,
  embeddedNodeAppearance,
  embeddedNodeClipPrimitives,
} from "./embedded-node-appearance.js";
import { createUuid } from "./id.js";
import { MAX_MODEL_ENTITIES, MAX_MODEL_RELATIONSHIPS } from "./model-limits.js";
import { buildModelingScene, modelingSceneSvg } from "./modeling-scene.js";
import { nodeAppearance } from "./node-appearance.js";
import { nodeBodyPrimitives } from "./node-body.js";
import { NODE_STYLE, nodeInk } from "./node-style.js";
import { ALL_VIEW_ID } from "./packs/view-types.js";
import {
  PORT_TAB_FILL,
  PORT_TAB_INK,
  portTabShape,
  portTabs,
  portTabTextPosition,
} from "./port-geometry.js";
import { portsForView } from "./port-placement.js";
import { embeddedViewPreviewBudget } from "./preview-policy.js";
import { entityCaption, projectView } from "./projections.js";
import { measureSchematicCaption } from "./schematic-geometry.js";
import { DYNAMIC_VIEW_LABEL, DYNAMIC_VIEW_MARKER, isDynamicViewReference } from "./view-kind.js";
import { viewReferenceAddress } from "./view-references.js";
import { edgeTypeForView, nodeTypeForView } from "./view-representation.js";

const escapeSvgText = (value: unknown): string =>
  String(value)
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "")
    .replace(
      /[&<>"']/g,
      (character) =>
        ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[character]!,
    );
function element(tag: string, attributes: Record<string, unknown>, body = ""): string {
  return `<${tag}${Object.entries(attributes)
    .filter(([, value]) => value !== undefined)
    .map(([key, value]) => ` ${key}="${escapeSvgText(value)}"`)
    .join("")}>${body}</${tag}>`;
}
const _center = (bounds: Bounds): Point => ({
  x: bounds.x + bounds.width / 2,
  y: bounds.y + bounds.height / 2,
});
function appearanceText(
  label: string,
  caption: BpmnCaption,
  fill: string,
  part: "title" | "type" | "status",
  notation: string,
): string {
  if (!label || caption.rows < 1) return "";
  return element(
    "text",
    {
      x: caption.x,
      y: caption.y,
      "text-anchor": caption.anchor,
      transform: caption.transform,
      "font-size": caption.fontSize,
      "font-weight": part === "title" ? 650 : 500,
      fill,
      [`data-${notation}-caption`]: part,
    },
    bpmnCaptionLines(label, caption)
      .map((line) => element("tspan", { x: caption.x, y: line.y }, escapeSvgText(line.text)))
      .join(""),
  );
}
function appearancePrimitive(primitive: BpmnPrimitive, notation: string, status = false): string {
  const attribute = `data-${notation}-${status ? "status-part" : "part"}`;
  const text =
    "text" in primitive && typeof primitive.text === "string" ? escapeSvgText(primitive.text) : "";
  return element(
    primitive.tag,
    { ...primitive.attrs, [attribute]: primitive.part },
    text +
      (primitive.children ?? [])
        .map((child) => appearancePrimitive(child, notation, status))
        .join(""),
  );
}
/** Bounded, dependency-free SVG using the editor's shells, ports, routes and markers. No layout writes. */
export function renderViewSvg(
  snapshot: ModelSnapshot,
  profile: Profile,
  view: ViewProjection,
  maxBytes = 128 * 1024,
  display: DiagramDisplayOptions = {},
  options: {
    embedded?: boolean;
    maxNodes?: number;
    maxEdges?: number;
    fullCaptions?: boolean;
  } = {},
) {
  const { document } = snapshot;
  // Separate exported SVGs can share one HTML document; masks must not capture
  // a same-named occurrence from another export or preview.
  const appearanceScope = createUuid();
  const containerIndex = new ContainerOccurrenceIndex(document, profile, view);
  const frames = viewGroupFrames(document, profile, view, display, undefined, {
    index: containerIndex,
  });
  const labelGeometry = resolveEdgeLabelGeometry(document, profile, view, display);
  const allNodes = orderedViewNodes(document, profile, view, frames, containerIndex).map(
    (node) => labelGeometry.nodes[node.id]!,
  );
  const allEdges = visibleViewEdges(document, profile, view, frames);
  const nodeLimit = Math.max(0, Math.min(MAX_MODEL_ENTITIES, Math.floor(options.maxNodes ?? 200)));
  const edgeLimit = Math.max(
    0,
    Math.min(MAX_MODEL_RELATIONSHIPS, Math.floor(options.maxEdges ?? 400)),
  );
  const previews = new Map<string, ReferencedViewPreview>();
  // Repeated occurrences of one referenced view reuse one rendered target scene.
  const previewByEntity = new Map<string, ReferencedViewPreview>();
  const previewBudget = embeddedViewPreviewBudget(options.embedded);
  for (const node of allNodes) {
    if (previews.size >= previewBudget) break;
    if (view.nodeHints?.[node.id]?.viewReferenceDisplay === "embed") {
      const entity = document.entities[node.entityId];
      if (
        entity &&
        profile.nodeTypes.some((type) => type.id === entity.type && type.special === "view")
      ) {
        let preview = previewByEntity.get(entity.id);
        if (!preview) {
          preview = referencedViewPreview(snapshot, profile, view.id, entity, false);
          previewByEntity.set(entity.id, preview);
        }
        previews.set(node.id, preview);
      }
    }
  }
  const nodeTypes = new Map(
    profile.nodeTypes.map((type) => [
      type.id,
      type.systemId
        ? type
        : {
            ...type,
            systemId: profile.id,
            localTypeId: type.localTypeId ?? type.id,
          },
    ]),
  );
  const edgeTypes = new Map(profile.edgeTypes.map((type) => [type.id, type]));
  const placements = portsForView(document, profile, view, display);
  const render = (limit: number) => {
    const nodes = allNodes.slice(0, limit),
      visible = new Map(nodes.map((node) => [node.id, node]));
    const candidates = allEdges
      .filter(
        (edge) => visible.has(edge.sourceOccurrenceId) && visible.has(edge.targetOccurrenceId),
      )
      .slice(0, edgeLimit);
    // A bounded export may omit the edge that gives a label endpoint its
    // visible attachment. Remove that connector and its dependent connectors
    // together; otherwise they would end at an invisible caption.
    const included = new Set(candidates.map((edge) => edge.id)),
      dependants = new Map<string, string[]>(),
      pending: string[] = [];
    for (const edge of candidates)
      for (const nodeId of [edge.sourceOccurrenceId, edge.targetOccurrenceId]) {
        const backingId = labelGeometry.bindings.get(nodeId);
        if (!backingId) continue;
        const values = dependants.get(backingId) ?? [];
        values.push(edge.id);
        dependants.set(backingId, values);
        if (!included.has(backingId)) pending.push(edge.id);
      }
    for (let index = 0; index < pending.length; index++) {
      const id = pending[index]!;
      if (included.delete(id)) pending.push(...(dependants.get(id) ?? []));
    }
    const edges = candidates.filter((edge) => included.has(edge.id));
    const portLayouts = new Map(
      nodes.map((node) => [node.id, portTabs(placements.get(node.id), node)]),
    );
    const extents: Bounds[] = [...nodes];
    const layers: string[] = [];
    const frameLayers: string[] = [];
    for (const edge of edges) {
      const relationship = document.relationships[edge.relationshipId],
        sourceType = edgeTypes.get(relationship?.type);
      const source = visible.get(edge.sourceOccurrenceId),
        target = visible.get(edge.targetOccurrenceId);
      if (!relationship || !sourceType || !source || !target) continue;
      const type = edgeTypeForView(sourceType, display, relationship);
      const routing = effectiveEdgeRouting(edge, view.layout);
      const points = labelGeometry.routes.get(edge.id) ?? [];
      extents.push(...points.map((point) => ({ ...point, width: 1, height: 1 })));
      const segments = routeSegments(points, routing),
        style = edgeAppearance(type, relationship.properties);
      // Smooth routes may extend beyond their authored bends. A Bezier curve
      // stays inside its control hull, so include it before sizing the image.
      for (const segment of segments)
        for (const control of [segment.firstControl, segment.secondControl])
          if (control) extents.push({ ...control, width: 1, height: 1 });
      layers.push(
        element("path", {
          d: routePath(segments),
          fill: "none",
          stroke: style.color,
          "stroke-width": 1.75,
          "stroke-dasharray": edgeDash(style.lineStyle),
        }),
      );
      const first = segments[0],
        last = segments.at(-1);
      if (first && last)
        for (const [marker, tip, direction] of [
          [
            style.sourceMarker,
            first.start,
            { x: -routeTangent(first, 0).x, y: -routeTangent(first, 0).y },
          ],
          [style.targetMarker, last.end, routeTangent(last, 1)],
        ] as const) {
          const shape = markerShape(marker, style.color, tip, direction);
          if (shape)
            layers.push(
              element(
                "g",
                { transform: shape.transform, stroke: style.color, "stroke-width": 1.55 },
                element(shape.tag, shape.attributes),
              ),
            );
        }
      for (const [field, segment, ratio] of [
        ["sourceMultiplicity", first, 0.2],
        ["targetMultiplicity", last, 0.8],
        ["influenceStrength", segments[Math.floor(segments.length / 2)], 0.5],
      ] as const) {
        const value = relationship.properties[field];
        const label = typeof value === "string" || typeof value === "number" ? String(value) : "";
        const placement = routeLabelPosition(label, segment, ratio);
        if (!placement) continue;
        const size = measureSchematicCaption(label);
        extents.push({ x: placement.x - size.width / 2, y: placement.y - 14, ...size });
        layers.push(
          element(
            "text",
            {
              x: placement.x,
              y: placement.y,
              "text-anchor": "middle",
              "font-size": 11,
              fill: "#334b66",
              "data-edge-annotation": field,
            },
            escapeSvgText(label),
          ),
        );
      }
      const caption = labelGeometry.captions.get(edge.id);
      if (caption) {
        const text = options.fullCaptions ? caption : caption.slice(0, 120);
        const placement = routeCaption(
          text,
          points,
          {
            routing,
            placement: edge.labelPlacement,
            appearance: effectiveLabelAppearance(edge.labelAppearance, view.layout),
          },
          segments,
        );
        if (placement) {
          extents.push(placement.bounds);
          const caption = element(
            "text",
            {
              x: placement.x,
              y: placement.y,
              "text-anchor": "middle",
              "font-size": 11,
              fill: "#334b66",
            },
            placement.lines
              .map((line, index) =>
                element(
                  "tspan",
                  { x: placement.x, y: placement.y + index * 14 },
                  escapeSvgText(line),
                ),
              )
              .join(""),
          );
          const box = placement.box
            ? element("rect", captionBoxAttributes(placement.box, style.color))
            : "";
          layers.push(
            box || placement.transform
              ? element("g", { transform: placement.transform }, box + caption)
              : caption,
          );
        }
      }
    }
    for (const node of nodes) {
      if (labelGeometry.bindings.has(node.id)) continue;
      const entity = document.entities[node.entityId],
        sourceType = nodeTypes.get(entity?.type);
      if (!entity || !sourceType) continue;
      const type = nodeTypeForView(sourceType, display, entity);
      const label = entityCaption(entity, type, document);
      const dynamicView = isDynamicViewReference(document, entity, sourceType);
      const bpmn = bpmnAppearance(type, node.width, node.height, entity.properties);
      const dfd = bpmn ? undefined : dfdAppearance(type, node.width, node.height);
      const appearanceOptions = {
        instanceId: `svg:${appearanceScope}:${view.id}:${node.id}`,
        fallbackSystemId: profile.id,
        reservedRight: dynamicView ? 16 : 0,
      };
      const embedAppearance =
        previewBudget > 0 &&
        view.nodeHints?.[node.id]?.viewReferenceDisplay === "embed" &&
        sourceType.special === "view"
          ? embeddedNodeAppearance(
              type,
              node.width,
              node.height,
              entity.properties,
              appearanceOptions,
            )
          : undefined;
      const frame = frames.get(node.id);
      const groupAppearance = frame
        ? containerNodeAppearance(type, node.width, node.height, entity.properties, {
            ...appearanceOptions,
            populated: frame.effectiveMembers.length > 0,
            title: label,
          })
        : undefined;
      if (embedAppearance && groupAppearance) {
        embedAppearance.graphic = groupAppearance.graphic;
        const bottom = embedAppearance.content.y + embedAppearance.content.height;
        embedAppearance.content.y = Math.max(embedAppearance.content.y, groupAppearance.content.y);
        embedAppearance.content.height = Math.max(0, bottom - embedAppearance.content.y);
      }
      const appearance =
        embedAppearance?.graphic ??
        groupAppearance?.graphic ??
        (bpmn || dfd
          ? undefined
          : nodeAppearance(type, node.width, node.height, entity.properties, appearanceOptions));
      const notation = appearance ?? bpmn ?? dfd;
      const notationName = appearance?.notation ?? (bpmn ? "bpmn" : dfd ? "dfd" : undefined);
      let body = element("title", {}, escapeSvgText(label));
      body += notation
        ? notation.primitives
            .map((primitive) => appearancePrimitive(primitive, notationName!))
            .join("")
        : nodeBodyPrimitives(type, node.width, node.height)
            .map(({ tag, attributes }) => element(tag, attributes))
            .join("");
      if (appearance) {
        body +=
          appearanceText(label, appearance.caption, appearance.ink, "title", appearance.notation) +
          appearanceText(
            appearance.typeLabel,
            appearance.typeCaption,
            appearance.ink,
            "type",
            appearance.notation,
          );
        if (appearance.status) {
          body += appearance.status.primitives
            .map((primitive) => appearancePrimitive(primitive, appearance.notation, true))
            .join("");
          body += appearanceText(
            appearance.status.label,
            appearance.status.caption,
            appearance.status.ink,
            "status",
            appearance.notation,
          );
        }
      } else if (notation) {
        const caption = notation.caption,
          text = bpmnCaptionText(label, entity.properties, caption);
        body += element(
          "text",
          {
            x: caption.x,
            y: caption.y,
            "text-anchor": caption.anchor,
            transform: caption.transform,
            "font-size": caption.fontSize,
            "font-weight": 650,
            fill:
              caption.placement === "inside" || caption.placement === "rail"
                ? nodeInk(type.fill ?? "#FFFFFF")
                : NODE_STYLE.ink,
            [`data-${notationName}-caption`]: "title",
          },
          bpmnCaptionLines(text, caption)
            .map((line) => element("tspan", { x: caption.x, y: line.y }, escapeSvgText(line.text)))
            .join(""),
        );
      } else if (type.shape !== "junction")
        body += element(
          "text",
          {
            x: node.width / 2,
            y: node.height / 2,
            "text-anchor": "middle",
            "dominant-baseline": "middle",
            "font-size": 12,
            "font-weight": 650,
            fill: nodeInk(type.fill ?? "#FFFFFF"),
          },
          escapeSvgText(label.slice(0, Math.max(8, Math.floor(node.width / 7)))),
        );
      if (dynamicView)
        body += element(
          "text",
          {
            x: node.width - 9,
            y: 16,
            "text-anchor": "middle",
            "font-size": 18,
            "font-weight": 700,
            fill: "#315b85",
            "aria-label": DYNAMIC_VIEW_LABEL,
          },
          element("title", {}, DYNAMIC_VIEW_LABEL) + DYNAMIC_VIEW_MARKER,
        );
      if (embedAppearance) {
        const preview = previews.get(node.id);
        const { graphic, content, footer } = embedAppearance;
        const clipId = `embed-${appearanceScope}-${Array.from(node.id)
          .map((character) => character.codePointAt(0)!.toString(16))
          .join("-")}`;
        const panel = embeddedContentPanel(content),
          panelClipId = `${clipId}-panel`;
        const caption = {
          ...footer,
          x: panel.content.x,
          y: panel.content.y + 10,
          width: panel.content.width,
        };
        body +=
          element(
            "defs",
            {},
            element(
              "clipPath",
              { id: clipId, clipPathUnits: "userSpaceOnUse" },
              embeddedNodeClipPrimitives(graphic)
                .map((primitive) => element(primitive.tag, primitive.attrs))
                .join(""),
            ) +
              element(
                "clipPath",
                { id: panelClipId, clipPathUnits: "userSpaceOnUse" },
                element("rect", panel.bounds),
              ),
          ) +
          element(
            "g",
            { "clip-path": `url(#${clipId})` },
            element("rect", {
              ...panel.bounds,
              fill: panel.fill,
              stroke: "none",
              "pointer-events": "none",
              "data-embed-panel": "true",
            }) +
              element(
                "g",
                { "clip-path": `url(#${panelClipId})` },
                appearanceText(
                  preview?.caption ?? "Nested preview unavailable · Open referenced view",
                  caption,
                  panel.ink,
                  "type",
                  "embed",
                ) +
                  (preview?.href
                    ? element("image", {
                        x: panel.content.x,
                        y: panel.content.y + 16,
                        width: panel.content.width,
                        height: Math.max(0, panel.content.height - 16),
                        href: preview.href,
                        preserveAspectRatio: "xMidYMid meet",
                        "pointer-events": "none",
                      })
                    : ""),
              ) +
              appearanceText("Read-only preview", footer, graphic.ink, "type", "embed"),
          );
      }
      if (view.nodeHints?.[node.id]?.showMembership) {
        const members = containerMemberOccurrences(
          document,
          profile,
          view,
          node.id,
          new Set(visible.keys()),
          containerIndex.facts,
          containerIndex,
        ).map((id) => view.nodes[id]);
        const rail = bpmn?.kind === "participant" || bpmn?.kind === "lane";
        body += membershipConnectors(node, members, rail)
          .map((connector) =>
            element(
              "g",
              { "data-membership-projection": connector.memberId, "pointer-events": "none" },
              element("path", {
                d: connector.path,
                fill: "none",
                stroke: "#697d93",
                "stroke-width": 1.3,
                "stroke-dasharray": "5 4",
              }) +
                element("path", {
                  d: connector.arrow,
                  fill: "none",
                  stroke: "#697d93",
                  "stroke-width": 1.5,
                }),
            ),
          )
          .join("");
      }
      for (const tab of portLayouts.get(node.id) ?? []) {
        extents.push({
          x: node.x + tab.x,
          y: node.y + tab.y,
          width: tab.width,
          height: tab.height,
        });
        const label = portTabTextPosition(tab.side, tab.width, tab.height);
        body += element(
          "g",
          { transform: `translate(${tab.x} ${tab.y})` },
          element("polygon", {
            points: portTabShape(tab.side, tab.width, tab.height),
            fill: PORT_TAB_FILL,
            stroke: PORT_TAB_INK,
          }) +
            element(
              "text",
              {
                x: label.x,
                y: label.y,
                "dominant-baseline": "middle",
                "text-anchor": "middle",
                "font-size": 10,
                fill: PORT_TAB_INK,
              },
              escapeSvgText(tab.label),
            ),
        );
      }
      (frames.has(node.id) ? frameLayers : layers).push(
        element(
          "g",
          {
            transform: `translate(${node.x} ${node.y})`,
            "data-node-notation": notationName,
            "data-group-frame": frames.has(node.id) ? "true" : undefined,
            ...(notationName
              ? {
                  [`data-${notationName}-type`]: notation?.kind,
                  [`data-${notationName}-family`]: appearance?.family,
                }
              : {}),
          },
          body,
        ),
      );
    }
    let minX = 0,
      minY = 0,
      maxX = 100,
      maxY = 80;
    for (const bounds of extents) {
      minX = Math.min(minX, bounds.x);
      minY = Math.min(minY, bounds.y);
      maxX = Math.max(maxX, bounds.x + bounds.width);
      maxY = Math.max(maxY, bounds.y + bounds.height);
    }
    minX -= 30;
    minY -= 30;
    maxX += 30;
    maxY += 30;
    const svg = element(
      "svg",
      {
        xmlns: "http://www.w3.org/2000/svg",
        role: "img",
        viewBox: `${minX} ${minY} ${maxX - minX} ${maxY - minY}`,
        width: Math.min(1200, maxX - minX),
        "font-family": "system-ui, sans-serif",
      },
      element("title", {}, escapeSvgText(view.name)) + frameLayers.join("") + layers.join(""),
    );
    return { svg, nodes: nodes.length, edges: edges.length };
  };
  let limit = Math.min(allNodes.length, nodeLimit),
    output = render(limit);
  while (new TextEncoder().encode(output.svg).byteLength > maxBytes && limit > 0) {
    limit = Math.floor(limit / 2);
    output = render(limit);
  }
  return {
    ...output,
    omittedNodes: allNodes.length - output.nodes,
    omittedEdges: allEdges.length - output.edges,
    renderer: "dot-local-svg/1",
  };
}

export interface ReferencedViewPreview {
  href?: string;
  caption: string;
  state: "ready" | "external" | "unavailable" | "cycle";
}
export interface ReferencedTargetImage {
  svg: string;
  omittedNodes: number;
  omittedEdges: number;
  renderer: string;
}
export type ReferencedTargetRenderer = (
  snapshot: ModelSnapshot,
  profile: Profile,
  target: ViewProjection,
  maxBytes?: number,
) => ReferencedTargetImage;
/** A failed native scene can still have a valid bounded graph projection. Both fallbacks are disclosed. */
export function renderReferencedTarget(
  snapshot: ModelSnapshot,
  profile: Profile,
  target: ViewProjection,
  maxBytes = 24 * 1024,
  buildScene: typeof buildModelingScene = buildModelingScene,
): ReferencedTargetImage {
  const renderer =
    profile.viewTypes?.find((type) => type.id === target.viewTypeId)?.renderer ?? "graph";
  if (
    renderer === "use-case" ||
    renderer === "data-type" ||
    renderer === "class" ||
    renderer === "sequence" ||
    renderer === "er"
  ) {
    try {
      const entityIds = [...new Set(Object.values(target.nodes).map((node) => node.entityId))],
        relationshipIds = new Set(Object.values(target.edges).map((edge) => edge.relationshipId));
      let limit = Math.min(200, entityIds.length);
      let scene = buildScene(snapshot.document, profile, {
        renderer,
        entityIds: new Set(entityIds.slice(0, limit)),
        relationshipIds,
      });
      let svg = modelingSceneSvg(scene);
      while (new TextEncoder().encode(svg).byteLength > maxBytes && limit > 0) {
        limit = Math.floor(limit / 2);
        scene = buildScene(snapshot.document, profile, {
          renderer,
          entityIds: new Set(entityIds.slice(0, limit)),
          relationshipIds,
        });
        svg = modelingSceneSvg(scene);
      }
      return {
        svg,
        omittedNodes: entityIds.length - new Set(scene.nodes.map((node) => node.id)).size,
        omittedEdges: relationshipIds.size - new Set(scene.edges.map((edge) => edge.id)).size,
        renderer,
      };
    } catch {
      // Rendering cannot establish target absence. The graph path below keeps
      // the same target membership, byte limit and one-level embedding policy.
    }
  }
  return {
    ...renderViewSvg(snapshot, profile, target, maxBytes, {}, { embedded: true }),
    renderer: renderer === "graph" ? "graph" : "graph-fallback",
  };
}
/** One level only: target references are cards. No target query refresh or layout writes. */
export function referencedViewPreview(
  snapshot: ModelSnapshot,
  profile: Profile,
  parentViewId: string,
  entity: Entity,
  allowExternal = true,
  renderTarget: ReferencedTargetRenderer = renderReferencedTarget,
): ReferencedViewPreview {
  const address = viewReferenceAddress(entity, snapshot.document.id);
  if (!address) return { state: "unavailable", caption: "Invalid view reference · Inspect source" };
  if (address.modelId !== snapshot.document.id)
    return allowExternal
      ? {
          state: "external",
          caption: "External view · read-only observed preview",
          href:
            "/api/models/" +
            encodeURIComponent(address.modelId) +
            "/view-preview?viewId=" +
            encodeURIComponent(address.viewId) +
            "&refresh=" +
            encodeURIComponent(snapshot.checksum),
        }
      : { state: "external", caption: "External view · Open referenced view" };
  if (address.viewId !== ALL_VIEW_ID && !Object.hasOwn(snapshot.document.views, address.viewId))
    return { state: "unavailable", caption: "Target view unavailable · Open referenced view" };
  if (address.viewId === parentViewId)
    return { state: "cycle", caption: "This view references itself · Open referenced view" };
  try {
    const target = projectView(snapshot.document, profile, address.viewId);
    const rendered = renderTarget(snapshot, profile, target);
    const omitted =
      rendered.omittedNodes || rendered.omittedEdges
        ? ` · ${rendered.omittedNodes} nodes / ${rendered.omittedEdges} links omitted`
        : "";
    return {
      state: "ready",
      href: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(rendered.svg)}`,
      caption:
        (rendered.renderer === "graph-fallback" ? "Graph projection · " : "") +
        "Revision " +
        snapshot.document.revision +
        omitted,
    };
  } catch {
    return { state: "unavailable", caption: "Preview unavailable · Open referenced view" };
  }
}
