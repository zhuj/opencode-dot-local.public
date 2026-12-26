import {
  type BpmnAppearance,
  type BpmnCaption,
  type BpmnPrimitive,
  bpmnAppearance,
  bpmnCaptionLines,
  bpmnCaptionText,
} from "../bpmn-appearance.js";
import { effectiveEdgeRouting } from "../connection-preferences.js";
import { containerNodeAppearance } from "../container-node-appearance.js";
import { orderedViewNodes, viewGroupFrames, visibleViewEdges } from "../container-presentation.js";
import type {
  Bounds,
  EdgeType,
  ModelDocument,
  NodeOccurrence,
  NodeType,
  Point,
  PortDefinition,
  Profile,
  Properties,
  ViewProjection,
} from "../contracts.js";
import { type DfdAppearance, dfdAppearance } from "../dfd-appearance.js";
import {
  EDGE_STROKE_WIDTH,
  edgeAppearance,
  edgeDash,
  MARKER_STROKE_WIDTH,
  markerShape,
} from "../edge-appearance.js";
import { edgeLabelBindings, resolveEdgeLabelGeometry } from "../edge-label-geometry.js";
import {
  captionBoxAttributes,
  type EdgeCaption,
  effectiveLabelAppearance,
  presentEdgeCaption,
  routeCaption,
  routeLabelPosition,
} from "../edge-labels.js";
import { nodeSize } from "../glsp/wire.js";
import { nodeAppearance } from "../node-appearance.js";
import { nodeBodyPrimitives } from "../node-body.js";
import { nodeInk } from "../node-style.js";
import {
  nodePortBounds,
  PORT_TAB_FILL,
  PORT_TAB_INK,
  type PortSide,
  type PortTab,
  portOutward,
  portTabShape,
  portTabs,
  portTabTextPosition,
} from "../port-geometry.js";
import { portsForView } from "../port-placement.js";
import { entityCaption, projectView, viewRelationshipCaption } from "../projections.js";
import { structreeAppearance } from "../structree-appearance.js";
import { DYNAMIC_VIEW_LABEL, DYNAMIC_VIEW_MARKER, isDynamicViewReference } from "../view-kind.js";
import { edgeTypeForView, nodeTypeForView, viewRepresentation } from "../view-representation.js";
import { getDisplayOptions } from "./presentation-state.js";
import {
  type PreviewFocus,
  previewNeighborhood,
  wholeViewPreview,
} from "./preview-neighborhood.js";
import { type RouteSegment, routePath, routeSegments, routeTangent } from "./routing.js";
import { isDynamicView } from "./view-presentation.js";
import { viewRoutePort as previewPort, viewRoutePoints } from "./view-route-geometry.js";

const svgNamespace = "http://www.w3.org/2000/svg";
const defaultType: NodeType = { id: "", label: "", shape: "rounded", color: "#64748b" };
type Endpoint = {
  label: string;
  type?: NodeType;
  properties?: Properties;
  instanceId?: string;
  fallbackSystemId?: string;
  reservedRight?: number;
  groupFrame?: boolean;
  populated?: boolean;
};
type Highlight = "object" | "related";
let previewInstance = 0;

function svg<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attributes: Record<string, string | number | undefined>,
  label?: string,
): SVGElementTagNameMap[K] {
  const element = document.createElementNS(svgNamespace, tag);
  for (const [key, value] of Object.entries(attributes)) {
    if (value !== undefined) element.setAttribute(key, String(value));
  }
  if (label !== undefined) element.textContent = label;
  return element;
}

function previewSvg(
  viewBox: string,
  width: number,
  height: number,
  label: string,
  className: string,
): SVGSVGElement {
  const element = svg("svg", {
    viewBox,
    width,
    height,
    role: "img",
    "aria-label": label,
    focusable: "false",
    class: className,
  });
  element.append(svg("title", {}, label));
  return element;
}

function shorten(value: string, limit: number): string {
  const label = value.replace(/\s+/g, " ").trim();
  if (label.length <= limit) return label;
  const prefix = label.slice(0, limit - 1);
  return `${/[\uD800-\uDBFF]$/.test(prefix) ? prefix.slice(0, -1) : prefix}…`;
}

function nodeBody(type: NodeType, width: number, height: number): SVGElement[] {
  return nodeBodyPrimitives(type, width, height).map(({ tag, attributes }) => svg(tag, attributes));
}

function previewLabel(
  label: string,
  position: Point,
  size: number,
  availableWidth: number,
  fill = "#253953",
): SVGTextElement {
  return svg(
    "text",
    {
      x: position.x,
      y: position.y,
      "text-anchor": "middle",
      "dominant-baseline": "middle",
      "font-size": size,
      "font-family": "Inter, system-ui, sans-serif",
      "font-weight": 650,
      fill,
    },
    shorten(label, Math.max(1, Math.floor(availableWidth / (size * 0.66)))),
  );
}

function notationPrimitives(
  graphic: { primitives: BpmnPrimitive[] },
  compact = false,
  notation = "bpmn",
): SVGElement[] {
  const render = (
    { tag, part, attrs, outline, children, text }: BpmnPrimitive,
    nested = false,
  ): SVGElement => {
    const node = svg(
      tag,
      {
        ...attrs,
        [`data-${notation}-part`]: part,
        "data-node-part": part,
        "data-preview-shell": outline ? "" : undefined,
        ...(compact && !nested && outline && attrs.stroke && attrs.stroke !== "none"
          ? {
              "vector-effect": "non-scaling-stroke",
              "stroke-width": Number(attrs["stroke-width"]) > 2 ? 1.6 : 0.9,
            }
          : {}),
      },
      text,
    );
    if (children) node.append(...children.map((child) => render(child, nested || tag === "svg")));
    return node;
  };
  return graphic.primitives.map((primitive) => render(primitive));
}

function notationCaption(
  bpmn: BpmnAppearance | DfdAppearance,
  label: string,
  properties: Properties,
  type: NodeType,
  notation = "bpmn",
): SVGTextElement | undefined {
  const caption = bpmn.caption;
  const text = bpmnCaptionText(label, properties, caption);
  if (!text) return;
  const element = svg("text", {
    x: caption.x,
    y: caption.y,
    "text-anchor": caption.anchor,
    transform: caption.transform,
    "font-size": caption.fontSize,
    "font-family": "Inter, system-ui, sans-serif",
    "font-weight": 650,
    [`data-${notation}-caption`]: caption.placement,
    fill: nodeInk(
      (caption.placement === "inside" || caption.placement === "rail" ? type.fill : undefined) ??
        "#fff",
    ),
  });
  element.append(
    ...bpmnCaptionLines(text, caption).map((line) =>
      svg("tspan", { x: caption.x, y: line.y }, line.text),
    ),
  );
  return element;
}

function styledCaption(
  label: string,
  caption: BpmnCaption,
  fill: string,
  notation: string,
  part: "title" | "type" | "status",
): SVGTextElement | undefined {
  if (!label || caption.rows < 1) return;
  const text = svg("text", {
    x: caption.x,
    y: caption.y,
    "text-anchor": caption.anchor,
    transform: caption.transform,
    "font-size": caption.fontSize,
    "font-family": "Inter, system-ui, sans-serif",
    "font-weight": part === "title" ? 650 : 500,
    fill,
    [`data-${notation}-caption`]: part,
    "data-node-caption": part,
  });
  text.append(
    ...bpmnCaptionLines(label, caption).map((line) =>
      svg("tspan", { x: caption.x, y: line.y }, line.text),
    ),
  );
  return text;
}

function renderNode(
  bounds: Bounds,
  {
    label,
    type = defaultType,
    properties = {},
    instanceId,
    fallbackSystemId,
    reservedRight,
    groupFrame,
    populated,
  }: Endpoint,
  highlight?: Highlight,
): SVGGElement {
  if (!type.systemId && fallbackSystemId)
    type = { ...type, systemId: fallbackSystemId, localTypeId: type.localTypeId ?? type.id };
  const { x, y, width, height } = bounds;
  const bpmn = bpmnAppearance(type, width, height, properties);
  const dfd = dfdAppearance(type, width, height);
  const notation = bpmn ?? dfd;
  const appearanceOptions = {
    instanceId: instanceId ?? `preview:${++previewInstance}`,
    fallbackSystemId,
    reservedRight,
  };
  const graphic =
    (groupFrame
      ? containerNodeAppearance(type, width, height, properties, {
          ...appearanceOptions,
          populated,
          title: label,
        })?.graphic
      : undefined) ??
    (!notation ? nodeAppearance(type, width, height, properties, appearanceOptions) : undefined);
  const shape = graphic?.shape ?? (type.special === "view" ? "rounded" : type.shape);
  const group = svg("g", {
    transform: `translate(${x} ${y})`,
    "data-shape": shape,
    "data-highlight": highlight,
    "data-group-frame": groupFrame ? "true" : undefined,
    "data-bpmn-type": bpmn?.kind,
    "data-dfd-type": dfd?.kind,
    "data-node-notation": graphic?.notation ?? (bpmn ? "bpmn" : dfd ? "dfd" : undefined),
    "data-node-family": graphic?.family,
    "data-safe-type": graphic?.notation === "safe" ? graphic.kind : undefined,
    "data-archimate-type": graphic?.notation === "archimate" ? graphic.kind : undefined,
    "data-structree-type": graphic?.notation === "structree" ? graphic.kind : undefined,
    "data-structree-family": graphic?.notation === "structree" ? graphic.family : undefined,
  });
  const appearance = graphic ?? notation;
  if (highlight && appearance)
    group.append(
      ...appearance.primitives
        .filter((primitive) => primitive.outline)
        .map(({ tag, attrs }) =>
          svg(tag, {
            ...attrs,
            fill: "none",
            stroke: highlight === "object" ? "#f6bd70" : "#b3cff1",
            "stroke-width": highlight === "object" ? 5 : 4,
            "stroke-dasharray": "none",
            "vector-effect": "non-scaling-stroke",
            "pointer-events": "none",
            "data-node-highlight": highlight,
            ...(graphic?.notation === "structree" ? { "data-structree-highlight": highlight } : {}),
          }),
        ),
    );
  if (graphic) {
    group.append(
      svg("title", {}, `${label}. ${graphic.typeLabel}`),
      ...notationPrimitives(graphic, false, graphic.notation),
    );
    const title = styledCaption(label, graphic.caption, graphic.ink, graphic.notation, "title");
    const typeLabel = styledCaption(
      graphic.typeLabel,
      graphic.typeCaption,
      graphic.ink,
      graphic.notation,
      "type",
    );
    if (title) group.append(title);
    if (typeLabel) group.append(typeLabel);
    if (graphic.status) {
      group.append(
        ...notationPrimitives({ primitives: graphic.status.primitives }, false, graphic.notation),
      );
      const status = styledCaption(
        graphic.status.label,
        graphic.status.caption,
        graphic.status.ink,
        graphic.notation,
        "status",
      );
      if (status) group.append(status);
    }
    return group;
  }
  if (notation) {
    group.append(
      svg("title", {}, label),
      ...notationPrimitives(notation, false, dfd ? "dfd" : "bpmn"),
    );
    const caption = notationCaption(notation, label, properties, type, dfd ? "dfd" : "bpmn");
    if (caption) group.append(caption);
    return group;
  }
  group.append(svg("title", {}, label), ...nodeBody(type, width, height));
  if (label)
    group.append(
      previewLabel(
        label,
        { x: width / 2, y: height / 2 },
        Math.min(12, height * 0.34),
        Math.max(1, width - 26),
        nodeInk(type.fill ?? "#fff6d8"),
      ),
    );
  return group;
}

export function renderPreviewEdge(
  segments: RouteSegment[],
  type: EdgeType,
  properties: Properties = {},
  highlight?: Highlight,
  label?: string,
  ports?: { source?: PortSide; target?: PortSide },
  placement?: EdgeCaption,
  showCaption = false,
): SVGGElement {
  const { color, lineStyle, sourceMarker, targetMarker, directedAssociation } = edgeAppearance(
    type,
    properties,
  );
  const group = svg("g", { "data-line-style": lineStyle, "data-highlight": highlight });
  const first = segments[0];
  const last = segments.at(-1);
  if (!first || !last) return group;
  const stroke = { stroke: color, "stroke-linecap": "round", "stroke-linejoin": "round" };
  const d = routePath(segments);
  if (label) group.append(svg("title", {}, label));
  if (highlight)
    group.append(
      svg("path", {
        d,
        fill: "none",
        "data-preview-halo": "",
        "vector-effect": "non-scaling-stroke",
      }),
    );
  group.append(
    svg("path", {
      d,
      fill: "none",
      ...stroke,
      "stroke-width": EDGE_STROKE_WIDTH,
      "stroke-dasharray": edgeDash(lineStyle),
    }),
  );
  const start = routeTangent(first, 0);
  const sourceNormal = ports?.source ? portOutward(ports.source) : start;
  const targetNormal = ports?.target ? portOutward(ports.target) : undefined;
  const markers = [
    [sourceMarker, first.start, { x: -sourceNormal.x, y: -sourceNormal.y }, false],
    [
      targetMarker,
      last.end,
      targetNormal ? { x: -targetNormal.x, y: -targetNormal.y } : routeTangent(last, 1),
      directedAssociation,
    ],
  ] as const;
  for (const [marker, tip, direction, halfArrow] of markers) {
    const geometry = markerShape(marker, color, tip, direction, halfArrow);
    if (!geometry) continue;
    const mark = svg("g", {
      ...stroke,
      transform: geometry.transform,
      "stroke-width": MARKER_STROKE_WIDTH,
      "data-marker": marker,
    });
    mark.append(svg(geometry.tag, geometry.attributes));
    group.append(mark);
  }
  if (label && (highlight === "object" || showCaption)) {
    const fallback = routeLabelPosition(
      label,
      segments[Math.floor(segments.length / 2)],
      0.5,
      true,
    );
    const position = placement ?? (fallback && presentEdgeCaption(fallback));
    if (position) {
      const caption = svg("text", {
        x: position.x,
        y: position.y,
        "text-anchor": "middle",
        "font-size": 11,
        "font-family": "Inter, system-ui, sans-serif",
        fill: "#334b66",
        class: "view-preview-edge-label",
        "data-preview-edge-label": "",
      });
      for (const [index, line] of position.lines.entries())
        caption.append(svg("tspan", { x: position.x, y: position.y + index * 14 }, line));
      if (position.box || position.transform) {
        const label = svg("g", { transform: position.transform });
        if (position.box) label.append(svg("rect", captionBoxAttributes(position.box, color)));
        label.append(caption);
        group.append(label);
      } else group.append(caption);
    }
  }
  return group;
}

export function nodePreview(type: NodeType, fallbackSystemId?: string): SVGSVGElement {
  if (!type.systemId && fallbackSystemId)
    type = { ...type, systemId: fallbackSystemId, localTypeId: type.localTypeId ?? type.id };
  const base = nodeSize(type.shape, type);
  const bpmn = bpmnAppearance(type, base.width, base.height);
  const outsideLabel = bpmn?.caption.placement === "outside" ? 20 : 0;
  const scale = Math.min(1, 174 / base.width, (70 - outsideLabel) / base.height);
  const width = base.width * scale;
  const height = base.height * scale;
  const preview = previewSvg(
    "0 0 196 82",
    196,
    82,
    `${type.label} node preview`,
    "diagram-node-preview",
  );
  preview.append(
    renderNode(
      { x: (196 - width) / 2, y: (82 - height - outsideLabel) / 2, width, height },
      { label: type.label, type, fallbackSystemId },
    ),
  );
  return preview;
}

/** Small glyph used in the palette row itself. */
export function bpmnPaletteGlyph(
  type: NodeType,
  fallbackSystemId?: string,
): SVGSVGElement | undefined {
  if (!type.systemId && fallbackSystemId)
    type = { ...type, systemId: fallbackSystemId, localTypeId: type.localTypeId ?? type.id };
  const { width, height } = nodeSize(type.shape, type);
  const bpmn = bpmnAppearance(type, width, height);
  if (!bpmn) return;
  const icon = svg("svg", {
    viewBox: `-4 -4 ${width + 8} ${height + 8}`,
    width: 22,
    height: 20,
    class: "palette-mark bpmn-palette-glyph",
    "aria-hidden": "true",
    focusable: "false",
    "data-bpmn-type": bpmn.kind,
  });
  icon.append(...notationPrimitives(bpmn, true));
  return icon;
}

export function dfdPaletteGlyph(
  type: NodeType,
  fallbackSystemId?: string,
): SVGSVGElement | undefined {
  if (!type.systemId && fallbackSystemId)
    type = { ...type, systemId: fallbackSystemId, localTypeId: type.localTypeId ?? type.id };
  const { width, height } = nodeSize(type.shape, type);
  const dfd = dfdAppearance(type, width, height);
  if (!dfd) return;
  const icon = svg("svg", {
    viewBox: `-4 -4 ${width + 8} ${height + 8}`,
    width: 22,
    height: 20,
    class: "palette-mark dfd-palette-glyph",
    "aria-hidden": "true",
    focusable: "false",
    "data-dfd-type": dfd.kind,
  });
  icon.append(...notationPrimitives(dfd, true, "dfd"));
  return icon;
}

/** Every palette uses the same shell and symbol as its canvas node. */
export function nodePaletteGlyph(
  type: NodeType,
  fallbackSystemId?: string,
): SVGSVGElement | undefined {
  const appearance = nodeAppearance(
    type,
    40,
    28,
    {},
    { compact: true, fallbackSystemId, instanceId: `palette:${++previewInstance}:${type.id}` },
  );
  if (!appearance) return;
  const icon = svg("svg", {
    viewBox: "-2 -2 44 32",
    width: 22,
    height: 20,
    class: `palette-mark node-palette-glyph${appearance.notation === "structree" ? " structree-palette-glyph" : ""}`,
    "aria-hidden": "true",
    focusable: "false",
    "data-node-notation": appearance.notation,
    "data-node-family": appearance.family,
    [`data-${appearance.notation}-type`]: appearance.kind,
    ...(appearance.notation === "structree" ? { "data-structree-family": appearance.family } : {}),
  });
  icon.append(...notationPrimitives(appearance, true, appearance.notation));
  return icon;
}

export function structreePaletteGlyph(type: NodeType): SVGSVGElement | undefined {
  return structreeAppearance(type, 40, 28, { compact: true }) ? nodePaletteGlyph(type) : undefined;
}

export function relationshipPreview(
  type: EdgeType,
  source: Endpoint,
  target: Endpoint,
  properties?: Properties,
): SVGSVGElement {
  const preview = previewSvg(
    "0 0 328 92",
    328,
    92,
    `${type.label} between ${source.label} and ${target.label}`,
    "diagram-relationship-preview",
  );
  const endpointBounds = (x: number, endpoint: Endpoint): Bounds => {
    if (endpoint.type?.shape === "junction") return { x: x + 41, y: 23, width: 26, height: 26 };
    if (endpoint.type) {
      const base = nodeSize(endpoint.type.shape, endpoint.type);
      if (
        bpmnAppearance(endpoint.type, base.width, base.height) ||
        dfdAppearance(endpoint.type, base.width, base.height) ||
        structreeAppearance(endpoint.type, base.width, base.height)
      ) {
        const scale = Math.min(1, 108 / base.width, 48 / base.height);
        const width = base.width * scale;
        const height = base.height * scale;
        return { x: x + (108 - width) / 2, y: 36 - height / 2, width, height };
      }
    }
    return { x, y: 12, width: 108, height: 48 };
  };
  const from = endpointBounds(9, source);
  const to = endpointBounds(211, target);
  preview.append(
    renderPreviewEdge(
      routeSegments(
        [
          { x: from.x + from.width, y: 36 },
          { x: to.x, y: 36 },
        ],
        false,
      ),
      type,
      properties,
    ),
  );
  for (const [bounds, endpoint] of [
    [from, source],
    [to, target],
  ] as const) {
    const { text: _annotationText, ...endpointProperties } = endpoint.properties ?? {};
    const node = renderNode(bounds, { ...endpoint, label: "", properties: endpointProperties });
    node.querySelector("title")?.remove();
    preview.append(
      node,
      previewLabel(endpoint.label, { x: bounds.x + bounds.width / 2, y: 75 }, 11, 144),
    );
  }
  return preview;
}

function renderPreviewPort(tab: PortTab, port: PortDefinition): SVGGElement {
  const group = svg("g", {
    transform: `translate(${tab.x},${tab.y})`,
    "data-preview-port": port.id,
  });
  group.append(
    svg(
      "title",
      {},
      [port.label, port.property ? `Property: ${port.property}` : "", port.direction]
        .filter(Boolean)
        .join("\n"),
    ),
  );
  if (tab.leader)
    group.append(
      svg("polyline", {
        points: tab.leader.map((point) => `${point.x},${point.y}`).join(" "),
        fill: "none",
        stroke: "#52725b",
        "stroke-width": 1,
      }),
    );
  group.append(
    svg("polygon", {
      points: portTabShape(tab.side, tab.width, tab.height),
      fill: PORT_TAB_FILL,
      stroke: "#52725b",
      "stroke-width": 1.1,
      "stroke-linejoin": "round",
    }),
  );
  const position = portTabTextPosition(tab.side, tab.width, tab.height);
  group.append(
    svg(
      "text",
      {
        x: position.x,
        y: position.y,
        "text-anchor": "middle",
        "dominant-baseline": "central",
        fill: PORT_TAB_INK,
        "font-family": "Inter, system-ui, sans-serif",
        "font-size": 11,
        "font-weight": 500,
      },
      tab.label,
    ),
  );
  return group;
}

export function viewPreview(
  model: ModelDocument,
  profile: Profile,
  target: string | ViewProjection,
  focus?: PreviewFocus,
  limits?: { nodeLimit?: number; edgeLimit?: number },
  filtered = false,
  options: { showConnectionCaptions?: boolean } = {},
): HTMLElement {
  const view = typeof target === "string" ? projectView(model, profile, target) : target;
  const viewId = view.id;
  const display = getDisplayOptions(model.id);
  const frames = viewGroupFrames(model, profile, view, display);
  const ports = portsForView(model, profile, view, display);
  const thumbnail = document.createElement("span");
  thumbnail.className = "view-preview";
  thumbnail.dataset.viewId = viewId;
  thumbnail.dataset.representation = viewRepresentation(display);
  const visibleEdges = visibleViewEdges(model, profile, view, frames);
  const { nodes, edges, nodeCount, edgeCount } = focus
    ? previewNeighborhood(view, focus, visibleEdges)
    : wholeViewPreview(view, limits, visibleEdges);
  if (nodes.length === 0) {
    thumbnail.textContent = focus
      ? filtered
        ? "Object not shown in this view"
        : "Object hidden by view type"
      : "No visible objects in this view";
    thumbnail.classList.add("view-preview-empty");
    return thumbnail;
  }
  const nodeTypes = new Map(profile.nodeTypes.map((type) => [type.id, type]));
  const edgeTypes = new Map(profile.edgeTypes.map((type) => [type.id, type]));
  const nodeTypeFor = (node: NodeOccurrence) => {
    const entity = model.entities[node.entityId],
      type = nodeTypes.get(entity?.type);
    return type && nodeTypeForView(type, display, entity);
  };
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  const include = ({ x, y }: Point) => {
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  };
  const labelBindings = edgeLabelBindings(model, view);
  const labelGeometry = nodes.some((node) => labelBindings.has(node.id))
    ? resolveEdgeLabelGeometry(model, profile, view, display)
    : undefined;
  for (const node of nodes) {
    if (labelBindings.has(node.id)) continue;
    const bounds = nodePortBounds(node, ports.get(node.id));
    include(bounds);
    include({ x: bounds.x + bounds.width, y: bounds.y + bounds.height });
    const type = nodeTypeFor(node);
    const caption =
      !frames.has(node.id) && type
        ? bpmnAppearance(type, node.width, node.height)?.caption
        : undefined;
    if (caption?.placement === "outside") {
      include({ x: node.x + caption.x - caption.width / 2, y: node.y + caption.y });
      include({ x: node.x + caption.x + caption.width / 2, y: node.y + caption.y + 2 });
    }
  }
  const edgeLayer = svg("g", {});
  for (const edge of edges) {
    const source = view.nodes[edge.sourceOccurrenceId];
    const target = view.nodes[edge.targetOccurrenceId];
    const relation = model.relationships[edge.relationshipId];
    const sourceType = edgeTypes.get(relation.type);
    if (!sourceType) continue;
    const type = edgeTypeForView(sourceType, display, relation);
    const routing = effectiveEdgeRouting(edge, view.layout);
    const attached = labelBindings.has(source.id) || labelBindings.has(target.id);
    const points =
      (attached ? labelGeometry?.routes.get(edge.id) : undefined) ??
      viewRoutePoints(
        model,
        edge,
        source,
        target,
        ports,
        nodeTypeFor(source),
        nodeTypeFor(target),
        view.layout,
        frames,
      );
    const segments = routeSegments(points, routing);
    for (const segment of segments) {
      include(segment.start);
      include(segment.end);
      if (segment.firstControl) include(segment.firstControl);
      if (segment.secondControl) include(segment.secondControl);
    }
    const highlight = focus?.kind === "edge" ? "object" : focus ? "related" : undefined;
    const captionMode = edge.labelAppearance?.mode ?? view.layout?.caption;
    const caption = viewRelationshipCaption(relation, type, profile.id, captionMode);
    const showCaption = options.showConnectionCaptions === true || captionMode !== undefined;
    const placement = routeCaption(
      caption,
      points,
      {
        routing,
        placement: edge.labelPlacement,
        appearance: effectiveLabelAppearance(edge.labelAppearance, view.layout),
      },
      segments,
    );
    if (placement && (showCaption || highlight === "object")) {
      const { x, y, width, height } = placement.bounds;
      include({ x, y });
      include({ x: x + width, y: y + height });
    }
    const group = renderPreviewEdge(
      segments,
      type,
      relation.properties,
      highlight,
      caption,
      {
        source: previewPort(ports, source, relation.sourcePortId)?.side,
        target: previewPort(ports, target, relation.targetPortId)?.side,
      },
      placement,
      showCaption,
    );
    group.setAttribute("data-preview-relationship", relation.id);
    group.setAttribute("data-preview-routing", routing);
    edgeLayer.append(group);
  }
  const padding = 16;
  const bounds = [
    minX - padding,
    minY - padding,
    maxX - minX + 2 * padding,
    maxY - minY + 2 * padding,
  ].join(" ");
  const label = focus ? `${view.name} object neighborhood preview` : `${view.name} diagram preview`;
  const picture = previewSvg(bounds, 300, 108, label, "view-preview-diagram");
  const frameLayer = svg("g", {}),
    nodeLayer = svg("g", {}),
    visibleIds = new Set(nodes.map((node) => node.id));
  for (const node of orderedViewNodes(model, profile, view, frames).filter(
    (node) => visibleIds.has(node.id) && !labelBindings.has(node.id),
  )) {
    const entity = model.entities[node.entityId];
    const type = nodeTypeFor(node);
    const highlight =
      focus?.kind === "node" && node.entityId === focus.objectId
        ? "object"
        : focus
          ? "related"
          : undefined;
    const dynamicView = isDynamicViewReference(model, entity, type);
    const group = renderNode(
      node,
      {
        label: entityCaption(entity, type, model),
        type,
        properties: entity.properties,
        instanceId: `view-preview:${++previewInstance}:${view.id}:${node.id}`,
        fallbackSystemId: profile.id,
        reservedRight: dynamicView ? 16 : 0,
        groupFrame: frames.has(node.id),
        populated: !!frames.get(node.id)?.effectiveMembers.length,
      },
      highlight,
    );
    group.setAttribute("data-preview-entity", entity.id);
    group.setAttribute("data-system-id", type?.systemId ?? "");
    if (dynamicView) {
      const marker = svg("g", {
        class: "dynamic-view-marker",
        "data-dynamic-view": "true",
        role: "img",
        "aria-label": DYNAMIC_VIEW_LABEL,
      });
      marker.append(
        svg("title", {}, DYNAMIC_VIEW_LABEL),
        svg(
          "text",
          {
            x: node.width - 9,
            y: 16,
            "text-anchor": "middle",
            "font-size": 18,
            "font-weight": 700,
            fill: "#315b8c",
          },
          DYNAMIC_VIEW_MARKER,
        ),
      );
      group.append(marker);
    }
    const placed = ports.get(node.id) ?? [];
    const portById = new Map(placed.map((port) => [port.id, port]));
    for (const tab of portTabs(placed, node))
      group.append(renderPreviewPort(tab, portById.get(tab.id)!));
    (frames.has(node.id) ? frameLayer : nodeLayer).append(group);
  }
  picture.append(frameLayer, edgeLayer, nodeLayer);
  thumbnail.append(picture);
  if (nodes.length < nodeCount || edges.length < edgeCount) {
    const summary = document.createElement("small");
    summary.className = "view-preview-limit";
    summary.textContent =
      filtered || isDynamicView(model, viewId)
        ? focus
          ? "Partial neighborhood preview. Open the view to explore related objects."
          : "Partial preview. Open the view to explore its objects and relationships."
        : `Preview shows ${nodes.length} of ${nodeCount} objects and ${edges.length} of ${edgeCount} relationships.`;
    thumbnail.append(summary);
  }
  return thumbnail;
}
