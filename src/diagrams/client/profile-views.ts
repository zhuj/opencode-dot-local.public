import {
  type Args,
  DIAMOND_ANCHOR_KIND,
  ELLIPTIC_ANCHOR_KIND,
  type GEdge,
  GEdgeView,
  GGraph,
  GNode,
  type IView,
  moveFeature,
  type Point,
  RectangularPort,
  type RenderingContext,
  resizeFeature,
  selectFeature,
  svg,
} from "@eclipse-glsp/client";
import { inject, injectable, optional } from "inversify";
import type { VNode } from "snabbdom";
import {
  type BpmnAppearance,
  type BpmnCaption,
  type BpmnPrimitive,
  bpmnAppearance,
  bpmnCaptionLines,
  bpmnCaptionText,
} from "../bpmn-appearance.js";
import { containerNodeAppearance } from "../container-node-appearance.js";
import type { MembershipConnector } from "../container-presentation.js";
import type { Bounds, EdgeMarker, NodeShape, NodeType, Properties } from "../contracts.js";
import { type DfdAppearance, dfdAppearance } from "../dfd-appearance.js";
import { edgeDash, markerShape } from "../edge-appearance.js";
import { captionBoxAttributes, type EdgeCaption } from "../edge-labels.js";
import {
  type EmbeddedNodeAppearance,
  embeddedContentPanel,
  embeddedNodeAppearance,
  embeddedNodeClipPrimitives,
} from "../embedded-node-appearance.js";
import { nodeAppearance } from "../node-appearance.js";
import { nodeBodyPrimitives } from "../node-body.js";
import {
  ANNOTATION_BASELINE_STEP,
  NODE_STYLE,
  type NodeAppearance,
  nodeGlyphInk,
  nodeInk,
} from "../node-style.js";
import {
  type PortSide,
  portTabLabel,
  portTabShape,
  portTabTextPosition,
} from "../port-geometry.js";
import { DYNAMIC_VIEW_LABEL, DYNAMIC_VIEW_MARKER } from "../view-kind.js";
import { annotationMarkdown } from "./annotation-markdown.js";
import { containerLinks } from "./container-layers.js";
import {
  type EdgeHandlePosition,
  type EdgeLabelPosition,
  type EdgeLabelSide,
  type EdgeMarkerPosition,
  edgePositionGeometry,
} from "./edge-layout-geometry.js";
import { edgeRouting } from "./edge-router.js";
import { EmbeddedMemoryPreviews } from "./embedded-memory.js";
import { connectionCandidateGeometry, resizeControlGeometry } from "./node-control-geometry.js";
import { slotToggleBounds } from "./slot-toggle.js";

export class WorkspaceNode extends GNode {
  args?: Args;
  override hasFeature(feature: symbol): boolean {
    if (
      this.args?.edgeLabelAnchor === true &&
      [moveFeature, selectFeature, resizeFeature].includes(feature)
    )
      return false;
    return super.hasFeature(feature);
  }
  override get anchorKind(): string | undefined {
    if (this.args?.shape === "diamond") return DIAMOND_ANCHOR_KIND;
    if (this.args?.shape === "ellipse" || this.args?.shape === "junction")
      return ELLIPTIC_ANCHOR_KIND;
    return super.anchorKind;
  }
}

export class WorkspacePort extends RectangularPort {
  args?: Args;
}

function textLines(label: string, limit: number, rows: number): string[] {
  const wrapped = label.split(/\r\n?|\n/).flatMap((line) => {
    const parts: string[] = [];
    let rest = line;
    while (rest.length > limit) {
      const split = rest.lastIndexOf(" ", limit);
      const pivot = split > 0 ? split : limit;
      parts.push(rest.slice(0, pivot));
      rest = rest.slice(pivot).trimStart();
    }
    return [...parts, rest];
  });
  if (wrapped.length <= rows) return wrapped;
  return [...wrapped.slice(0, rows - 1), `${wrapped[rows - 1].slice(0, limit - 1)}…`];
}

function connectionCandidates(width: number, height: number, zoom: number): VNode[] {
  return [
    svg("circle", {
      "class-connection-candidate": true,
      "data-connection-candidate": "center",
      "aria-label": "center connection candidate",
      ...connectionCandidateGeometry(width, height, zoom),
    }),
  ];
}

function resizeHandles(node: WorkspaceNode, zoom: number): VNode[] {
  return resizeControlGeometry(node, zoom).map(({ kind, ...attrs }) =>
    svg("circle", {
      "class-sprotty-resize-handle": true,
      "data-kind": kind,
      "aria-label": `Resize ${kind}`,
      ...attrs,
      "style-r": `${attrs.r}px`,
    }),
  );
}

function noteShape(
  width: number,
  height: number,
  fill: string,
  color: string,
  selected: boolean,
): VNode[] {
  const primitives = nodeBodyPrimitives(
    {
      id: "annotation",
      label: "Annotation",
      special: "annotation",
      shape: "document",
      fill,
      color,
    },
    width,
    height,
  ).map(
    ({ tag, attributes }, index): BpmnPrimitive => ({
      tag,
      part: index ? "fold" : "body",
      outline: index === 0,
      attrs: Object.fromEntries(
        Object.entries(attributes).filter(
          (entry): entry is [string, string | number] => entry[1] !== undefined,
        ),
      ),
    }),
  );
  return [
    ...selectionRing(primitives, selected),
    ...primitives.map((primitive) => primitiveContent(primitive, "annotation")),
  ];
}

function annotationContent(
  label: string,
  body: string,
  width: number,
  height: number,
  ink: string,
): VNode[] {
  const maxCharacters = Math.max(8, Math.floor((width - 26) / 6.9));
  const labelBodyGap = 14 / 2;
  const hasBody = !!body.trim();
  const heading = hasBody && !!label.trim() && label !== body && height >= 44 + labelBodyGap;
  const headingBaseline = 24;
  const firstBodyBaseline = heading
    ? headingBaseline + ANNOTATION_BASELINE_STEP
    : Math.min(26, height - 5);
  const rows = Math.max(1, Math.floor((height - firstBodyBaseline - 7) / 14) + 1);
  const children =
    !hasBody || heading
      ? [
          svg(
            "text",
            {
              "class-node-caption": true,
              "style-fill": ink,
              x: 13,
              y: heading ? headingBaseline : firstBodyBaseline,
            },
            ...textLines(label, maxCharacters, heading ? 1 : rows).map((line, index) =>
              svg("tspan", { x: 13, dy: index === 0 ? 0 : 14 }, line),
            ),
          ),
        ]
      : [];
  if (hasBody) {
    const top = Math.max(0, firstBodyBaseline - 11);
    children.push(
      annotationMarkdown(
        body,
        `${label || "Annotation"} note`,
        {
          x: 13,
          y: top,
          width: Math.max(0, width - 26),
          height: Math.max(0, height - top - 7),
        },
        ink,
      ),
    );
  }
  return children;
}

function notationProperties(encoded: unknown): Properties {
  if (typeof encoded !== "string") return {};
  try {
    const properties = JSON.parse(encoded);
    return properties && typeof properties === "object" && !Array.isArray(properties)
      ? (properties as Properties)
      : {};
  } catch {
    return {};
  }
}

function primitiveContent(primitive: BpmnPrimitive, notation: string): VNode {
  const { tag, part, outline, attrs, children, text } = primitive;
  return svg(
    tag,
    {
      ...attrs,
      [`data-${notation}-part`]: part,
      "data-node-part": part,
      "class-node-shell": outline,
      "pointer-events":
        attrs["pointer-events"] ?? (outline || part === "swimlane-header" ? undefined : "none"),
      ...(outline
        ? {
            style: {
              fill: String(attrs.fill ?? "none"),
              "--node-shell-stroke": String(attrs.stroke),
              "--node-shell-width": `${attrs["stroke-width"]}px`,
            },
          }
        : {}),
    },
    ...(children?.map((child) => primitiveContent(child, notation)) ?? []),
    ...(text === undefined ? [] : [text]),
  );
}

function selectionRing(primitives: readonly BpmnPrimitive[], selected: boolean): VNode[] {
  const outlines = primitives.filter((primitive) => primitive.outline);
  const rings: VNode[] = selected
    ? outlines.flatMap(({ tag, attrs }) =>
        [
          [NODE_STYLE.selection, 7.5],
          [NODE_STYLE.selectionGap, 4],
        ].map(([stroke, width]) =>
          svg(tag, {
            ...attrs,
            fill: "none",
            stroke,
            "stroke-width": width,
            "stroke-dasharray": "none",
            "class-node-selection-ring": true,
            "class-structree-selection-ring": true,
            "pointer-events": "none",
            "aria-hidden": "true",
          }),
        ),
      )
    : [];
  // Search and connection feedback change independently of the virtual DOM.
  // CSS reveals these external rings; the notation border stays authoritative.
  for (const { tag, attrs } of outlines)
    for (const gap of [false, true])
      rings.push(
        svg(tag, {
          ...attrs,
          fill: "none",
          stroke: gap ? NODE_STYLE.selectionGap : NODE_STYLE.selection,
          "stroke-width": gap ? 4 : 8,
          "stroke-dasharray": "none",
          "class-node-feedback-ring": !gap,
          "class-node-feedback-gap": gap,
          "pointer-events": "none",
          "aria-hidden": "true",
        }),
      );
  return rings;
}

function notationContent(
  graphic: BpmnAppearance | DfdAppearance,
  label: string,
  properties: Properties,
  insideInk?: string,
  notation = "bpmn",
  selected = false,
): VNode[] {
  const nodes = [
    ...selectionRing(graphic.primitives, selected),
    ...graphic.primitives.map((primitive) => primitiveContent(primitive, notation)),
  ];
  const caption = graphic.caption;
  const text = bpmnCaptionText(label, properties, caption);
  if (!text) return nodes;
  const lines = bpmnCaptionLines(text, caption);
  nodes.push(
    svg(
      "text",
      {
        "class-node-caption": true,
        [`data-${notation}-caption`]: caption.placement,
        transform: caption.transform,
        "style-text-anchor": caption.anchor,
        "style-font-size": `${caption.fontSize}px`,
        "style-fill":
          caption.placement === "inside" || caption.placement === "rail"
            ? insideInk
            : NODE_STYLE.ink,
        x: caption.x,
        y: caption.y,
        "aria-hidden": "true",
      },
      ...lines.map((line) => svg("tspan", { x: caption.x, y: line.y }, line.text)),
    ),
  );
  return nodes;
}

function styledNodeContent(graphic: NodeAppearance, label: string, selected: boolean): VNode[] {
  const nodes = [
    ...selectionRing(graphic.primitives, selected),
    ...graphic.primitives.map((primitive) => primitiveContent(primitive, graphic.notation)),
  ];
  const caption = (
    text: string,
    placement: BpmnCaption,
    kind: "title" | "type" | "status",
    ink: string,
  ) => {
    if (!text || placement.rows < 1) return;
    nodes.push(
      svg(
        "text",
        {
          "class-node-caption": kind === "title",
          "class-node-kind": kind === "type",
          "class-node-status-label": kind === "status",
          "class-node-status-detail": kind === "status",
          [`data-${graphic.notation}-caption`]: kind,
          "data-node-caption": kind,
          x: placement.x,
          y: placement.y,
          transform: placement.transform,
          "style-text-anchor": placement.anchor,
          "style-font-size": `${placement.fontSize}px`,
          "style-fill": ink,
          "aria-hidden": "true",
          "pointer-events": "none",
        },
        ...bpmnCaptionLines(text, placement).map((line) =>
          svg("tspan", { x: placement.x, y: line.y }, line.text),
        ),
      ),
    );
  };
  caption(label, graphic.caption, "title", graphic.ink);
  caption(graphic.typeLabel, graphic.typeCaption, "type", graphic.ink);
  if (graphic.status) {
    nodes.push(
      ...graphic.status.primitives.map((primitive) => {
        const node = primitiveContent(primitive, graphic.notation);
        const data = (node.data ??= {});
        data.class = { ...data.class, "node-status-detail": true };
        return node;
      }),
    );
    caption(graphic.status.label, graphic.status.caption, "status", graphic.status.ink);
  }
  return nodes;
}

@injectable()
export class WorkspaceNodeView implements IView {
  @inject(EmbeddedMemoryPreviews)
  @optional()
  private readonly memoryPreviews?: EmbeddedMemoryPreviews;

  render(node: Readonly<WorkspaceNode>, context: RenderingContext): VNode {
    const { width, height } = node.bounds;
    const zoom = node.root instanceof GGraph ? node.root.zoom || 1 : 1;
    const args = node.args ?? {};
    if (args.edgeLabelAnchor === true)
      return svg(
        "g",
        {
          "class-edge-label-node": true,
          "data-node-id": node.id,
          "data-occurrence-id": args.occurrenceId ?? "",
          "data-entity-id": args.entityId ?? "",
          "data-edge-label-anchor": args.edgeOccurrenceId ?? "",
          "pointer-events": "none",
          "aria-hidden": "true",
        },
        ...connectionCandidates(width, height, zoom),
      );
    const populated = args.groupFrame === true && containerLinks(args.groupFrameMembers).length > 0;
    const label = String((populated ? args.frameTitle : undefined) ?? args.label ?? "");
    const color = String(args.color ?? NODE_STYLE.color);
    const fill = typeof args.fill === "string" && args.fill ? args.fill : undefined;
    const shape = String(args.shape ?? "rounded") as NodeShape;
    const annotation = args.special === "annotation";
    const viewReference = args.special === "view";
    const embeddedMemory = args.embeddedKind === "memory" && args.embedded === true;
    const embeddedContent =
      (embeddedMemory || args.embeddedKind === "content") && args.embedded === true;
    const embedded = (viewReference || embeddedContent) && args.embedded === true;
    const hasNamedSlots = args.hasNamedSlots === true;
    const hasSlots = args.representation === "structree" && hasNamedSlots;
    const slotsExpanded = args.representation === "structree" && args.slotDisplay === "expanded";
    const dynamicView = viewReference && args.dynamicView === true;
    const reservedControls = (hasSlots ? 24 : 0) + (dynamicView ? 16 : 0);
    const annotationText = annotation ? String(args.annotationText ?? "") : "";
    const viewHint = viewReference
      ? String(args.referencedViewName ? `Opens ${args.referencedViewName}` : "View unavailable")
      : "";
    const captionInk = nodeInk(fill ?? "#fff");
    const properties = notationProperties(args.notationProperties ?? args.bpmnProperties);
    const bpmn = bpmnAppearance(
      {
        systemId: String(args.systemId ?? ""),
        localTypeId: String(args.localTypeId ?? ""),
        color,
        fill,
      },
      width,
      height,
      properties,
    );
    const dfd = dfdAppearance(
      {
        systemId: String(args.systemId ?? ""),
        localTypeId: String(args.localTypeId ?? ""),
        color,
        fill,
      },
      width,
      height,
    );
    const notation = bpmn ?? dfd;
    const status = typeof args.status === "string" ? args.status.trim() : "";
    const graphicType: NodeType = {
      id: String(args.localTypeId ?? ""),
      label: viewReference ? viewHint : String(args.typeLabel ?? ""),
      shape,
      color,
      fill,
      systemId: String(args.systemId ?? ""),
      localTypeId: String(args.localTypeId ?? ""),
      sourceKind: args.sourceKind === "dot-local" ? "dot-local" : undefined,
      icon: typeof args.icon === "string" && args.icon ? args.icon : undefined,
      junction: args.junction === "and" || args.junction === "or" ? args.junction : undefined,
      special: annotation ? "annotation" : viewReference ? "view" : undefined,
    };
    const appearanceOptions = {
      reservedRight: reservedControls,
      status,
      instanceId: `canvas:${node.root.id}:${node.id}`,
    };
    const embedAppearance = embedded
      ? embeddedNodeAppearance(graphicType, width, height, properties, appearanceOptions)
      : undefined;
    const groupAppearance =
      args.groupFrame === true
        ? containerNodeAppearance(graphicType, width, height, properties, {
            ...appearanceOptions,
            populated,
            title: label,
          })
        : undefined;
    if (embedAppearance && groupAppearance) {
      embedAppearance.graphic = groupAppearance.graphic;
      const bottom = embedAppearance.content.y + embedAppearance.content.height;
      embedAppearance.content.y = Math.max(embedAppearance.content.y, groupAppearance.content.y);
      embedAppearance.content.height = Math.max(0, bottom - embedAppearance.content.y);
    }
    if (
      embedAppearance &&
      typeof args.embeddedMemberBottom === "number" &&
      args.embeddedMemberBottom > 0
    ) {
      const bottom = embedAppearance.content.y + embedAppearance.content.height;
      embedAppearance.content.y = Math.max(
        embedAppearance.content.y,
        args.embeddedMemberBottom + 12,
      );
      embedAppearance.content.height = Math.max(0, bottom - embedAppearance.content.y);
    }
    const graphic =
      embedAppearance?.graphic ??
      groupAppearance?.graphic ??
      (!notation
        ? nodeAppearance(graphicType, width, height, properties, appearanceOptions)
        : undefined);
    const embedClipId = `embedded-node-${Array.from(appearanceOptions.instanceId)
      .map((character) => character.codePointAt(0)!.toString(16))
      .join("-")}`;
    const accent = nodeGlyphInk(color, fill ?? NODE_STYLE.fill);
    const notationLabel = bpmn && bpmnCaptionText(label, properties, bpmn.caption);
    const accessibleLabel = viewReference
      ? `${label}. ${viewHint}${dynamicView ? `. ${DYNAMIC_VIEW_LABEL}` : ""}`
      : annotation && annotationText
        ? `${label}\n${annotationText}`
        : graphic
          ? `${label}. ${graphic.typeLabel}${status ? `. Status: ${graphic.status?.label ?? status}` : ""}`
          : notationLabel && notationLabel !== label
            ? `${label}\n${notationLabel}`
            : label;
    const slotToggle = slotToggleBounds(width, height, viewReference ? "rounded" : shape);
    // ViewUI owns object hover information; native titles would overlap its dialog.
    const rendered = svg(
      "g",
      {
        "class-workspace-node": true,
        "class-selected": node.selected,
        "class-mouseover": node.hoverFeedback,
        "data-label": label,
        "data-shape": shape,
        "data-junction": args.junction ?? "",
        "data-group": args.group ?? "",
        "data-group-frame": args.groupFrame === true ? "true" : undefined,
        "data-node-id": node.id,
        "data-occurrence-id": args.occurrenceId ?? "",
        "data-entity-id": args.entityId ?? "",
        "data-system-id": args.systemId ?? "",
        "data-special": args.special ?? "",
        "data-view-id": args.viewId ?? "",
        "data-view-model-id": args.referencedModelId ?? "",
        "data-representation": args.representation ?? "presentation",
        "data-semantic-system-id": args.semanticSystemId ?? args.systemId ?? "",
        "data-presentation-mode": args.presentationMode ?? "subsystem",
        "data-embedded-kind": embeddedMemory
          ? "memory"
          : embeddedContent
            ? "content"
            : embedded
              ? "view"
              : undefined,
        "data-slot-display": hasNamedSlots ? (slotsExpanded ? "expanded" : "collapsed") : undefined,
        "data-sync-state": args.syncState ?? "",
        "data-sync-count": args.syncMutations ?? 0,
        "data-bpmn-type": bpmn?.kind,
        "data-dfd-type": dfd?.kind,
        "data-node-notation":
          graphic?.notation ??
          (bpmn ? "bpmn" : dfd ? "dfd" : annotation ? "annotation" : undefined),
        "data-node-family": graphic?.family,
        "data-safe-type": graphic?.notation === "safe" ? graphic.kind : undefined,
        "data-archimate-type": graphic?.notation === "archimate" ? graphic.kind : undefined,
        "data-structree-type": graphic?.notation === "structree" ? graphic.kind : undefined,
        "data-structree-family": graphic?.notation === "structree" ? graphic.family : undefined,
        "aria-label": `${accessibleLabel}${embeddedContent ? ". Embedded read-only content." : embedded ? ". Embedded read-only preview. Ctrl or Command click opens its target." : ""}${args.syncState ? ` · ${syncLabel(args)}` : ""}`,
        role: "graphics-symbol",
      },
      ...(embeddedContent && embedAppearance
        ? embeddedMemoryContent(
            args,
            label,
            embedAppearance,
            node.selected,
            embedClipId,
            this.memoryPreviews,
          )
        : embedded && embedAppearance
          ? embeddedReferenceContent(args, label, embedAppearance, node.selected, embedClipId)
          : graphic
            ? styledNodeContent(graphic, label, node.selected)
            : notation
              ? notationContent(
                  notation,
                  label,
                  properties,
                  captionInk,
                  dfd ? "dfd" : "bpmn",
                  node.selected,
                )
              : noteShape(width, height, fill ?? "#fff6d8", color, node.selected)),
      !embedded &&
        !groupAppearance &&
        !notation &&
        annotation &&
        svg("g", {}, ...annotationContent(label, annotationText, width, height, captionInk)),
      ...membershipContent(args),
      dynamicView &&
        svg(
          "g",
          {
            "class-dynamic-view-marker": true,
            "data-dynamic-view": "true",
            role: "img",
            "aria-label": DYNAMIC_VIEW_LABEL,
          },
          svg(
            "text",
            {
              x: width - (hasSlots ? 31 : 9),
              y: 16,
              "text-anchor": "middle",
              "font-size": 18,
              "font-weight": 700,
              fill: accent,
            },
            DYNAMIC_VIEW_MARKER,
          ),
        ),
      args.syncState &&
        svg("circle", { class: { "sync-indicator": true }, cx: width - 5, cy: 5, r: 4 }),
      ...connectionCandidates(width, height, zoom),
      ...(!embedded && slotsExpanded ? context.renderChildren(node) : []),
      hasSlots &&
        svg(
          "g",
          {
            "class-slot-toggle": true,
            transform: `translate(${slotToggle.x} ${slotToggle.y})`,
            "data-slot-toggle": args.occurrenceId ?? "",
            role: "button",
            tabindex: 0,
            "aria-expanded": String(slotsExpanded),
            "aria-label": `${slotsExpanded ? "Collapse" : "Expand"} slots for ${label}`,
          },
          svg("title", null, `${slotsExpanded ? "Collapse" : "Expand"} slots`),
          svg("rect", {
            "class-slot-toggle-shell": true,
            width: slotToggle.size,
            height: slotToggle.size,
            rx: 3,
          }),
          svg("path", {
            "class-slot-toggle-symbol": true,
            d: `M ${slotToggle.size * 0.25} ${slotToggle.size / 2} H ${slotToggle.size * 0.75}${slotsExpanded ? "" : ` M ${slotToggle.size / 2} ${slotToggle.size * 0.25} V ${slotToggle.size * 0.75}`}`,
          }),
        ),
      ...(args.container === true
        ? [
            svg("rect", {
              "data-container-handle": "true",
              x: groupAppearance?.header.x ?? 0,
              y: groupAppearance?.header.y ?? 0,
              width:
                groupAppearance?.header.width ??
                (bpmn?.kind === "participant" || bpmn?.kind === "lane"
                  ? Math.min(24, width / 5)
                  : width),
              height:
                groupAppearance?.header.height ??
                (bpmn?.kind === "participant" || bpmn?.kind === "lane"
                  ? height
                  : Math.min(26, height)),
              fill: "transparent",
              "pointer-events": "all",
              "aria-label": "Move container with visible members; Alt drag moves frame only",
            }),
          ]
        : []),
      ...resizeHandles(node, zoom),
    );
    return rendered;
  }
}

function embeddedFrame(
  label: string,
  appearance: EmbeddedNodeAppearance,
  selected: boolean,
  clipId: string,
): VNode[] {
  return [
    ...styledNodeContent(appearance.graphic, label, selected),
    svg(
      "defs",
      {},
      svg(
        "clipPath",
        { id: clipId, clipPathUnits: "userSpaceOnUse" },
        ...embeddedNodeClipPrimitives(appearance.graphic).map((primitive) =>
          primitiveContent(primitive, appearance.graphic.notation),
        ),
      ),
    ),
  ];
}

function embeddedFooter(appearance: EmbeddedNodeAppearance, text: string): VNode {
  const { footer, graphic } = appearance;
  return svg(
    "text",
    {
      x: footer.x,
      y: footer.y,
      "style-font-size": `${footer.fontSize}px`,
      "style-text-anchor": footer.anchor,
      "style-fill": graphic.ink,
      "pointer-events": "none",
      "data-embed-footer": "true",
    },
    ...bpmnCaptionLines(text, footer).map((line) =>
      svg("tspan", { x: footer.x, y: line.y }, line.text),
    ),
  );
}

function embeddedPanel(content: Bounds, clipId: string): VNode[] {
  const panel = embeddedContentPanel(content);
  return [
    svg(
      "defs",
      {},
      svg("clipPath", { id: clipId, clipPathUnits: "userSpaceOnUse" }, svg("rect", panel.bounds)),
    ),
    svg("rect", {
      ...panel.bounds,
      fill: panel.fill,
      stroke: "none",
      "class-embedded-content-panel": true,
      "data-embed-panel": "true",
      "pointer-events": "none",
    }),
  ];
}

function embeddedMemoryContent(
  args: Args,
  label: string,
  appearance: EmbeddedNodeAppearance,
  selected: boolean,
  clipId: string,
  previews: EmbeddedMemoryPreviews | undefined,
): VNode[] {
  const { content, graphic } = appearance;
  const panel = args.embeddedKind === "memory",
    panelClipId = `${clipId}-content`;
  const ink = panel
    ? `var(--canvas-foreground, ${embeddedContentPanel(content).ink})`
    : graphic.ink;
  return [
    ...embeddedFrame(label, appearance, selected, clipId),
    svg(
      "g",
      { "clip-path": `url(#${clipId})` },
      ...(panel ? embeddedPanel(content, panelClipId) : []),
      svg(
        "g",
        panel ? { "clip-path": `url(#${panelClipId})` } : {},
        ...(previews
          ? [
              previews.render(
                String(args.entityId ?? ""),
                String(args.contentVersion ?? args.sourceChecksum ?? ""),
                label,
                content,
                ink,
                String(args.embeddedKind ?? "content"),
              ),
            ]
          : [
              svg(
                "text",
                {
                  x: content.x + 10,
                  y: content.y + 20,
                  "style-font-size": "11px",
                  "style-text-anchor": "start",
                  "style-fill": ink,
                  "pointer-events": "none",
                },
                "Embedded content unavailable",
              ),
            ]),
      ),
      embeddedFooter(appearance, "Read-only · Resize to reveal more"),
    ),
  ];
}

function membershipContent(args: Args): VNode[] {
  if (args.showMembership !== true || typeof args.membershipGeometry !== "string") return [];
  try {
    const connectors = JSON.parse(args.membershipGeometry) as MembershipConnector[];
    return connectors.map((connector) =>
      svg(
        "g",
        {
          "data-membership-projection": connector.memberId,
          "pointer-events": "none",
          "aria-hidden": "true",
        },
        svg("path", {
          d: connector.path,
          fill: "none",
          stroke: "#697d93",
          "stroke-width": 1.3,
          "stroke-dasharray": "5 4",
        }),
        svg("path", { d: connector.arrow, fill: "none", stroke: "#697d93", "stroke-width": 1.5 }),
      ),
    );
  } catch {
    return [];
  }
}

/** An SVG image is an isolated read-only scene: no inner model IDs, ports or mutation handlers. */
function embeddedReferenceContent(
  args: Args,
  label: string,
  appearance: EmbeddedNodeAppearance,
  selected: boolean,
  clipId: string,
): VNode[] {
  const panel = embeddedContentPanel(appearance.content),
    { content } = panel,
    panelClipId = `${clipId}-content`;
  const ink = `var(--canvas-foreground, ${panel.ink})`;
  const caption = String(args.embedCaption ?? "Target preview unavailable");
  return [
    ...embeddedFrame(label, appearance, selected, clipId),
    svg(
      "g",
      { "clip-path": `url(#${clipId})` },
      ...embeddedPanel(appearance.content, panelClipId),
      svg(
        "g",
        { "clip-path": `url(#${panelClipId})` },
        svg(
          "text",
          {
            x: content.x,
            y: content.y + 10,
            "style-font-size": "9px",
            "style-text-anchor": "start",
            "style-fill": ink,
            "pointer-events": "none",
          },
          textLines(caption, Math.max(8, Math.floor(content.width / 5)), 1)[0],
        ),
        ...(args.embedHref
          ? [
              svg("image", {
                x: content.x,
                y: content.y + 16,
                width: content.width,
                height: Math.max(0, content.height - 16),
                href: String(args.embedHref),
                preserveAspectRatio: "xMidYMid meet",
                "pointer-events": "none",
                "aria-label": "Read-only target view preview",
              }),
            ]
          : []),
      ),
      embeddedFooter(appearance, "Read-only · Ctrl/Cmd+click to open"),
    ),
  ];
}

@injectable()
export class WorkspacePortView implements IView {
  render(port: Readonly<WorkspacePort>): VNode | undefined {
    const owner = port.parent;
    if (
      !(owner instanceof WorkspaceNode) ||
      owner.args?.representation !== "structree" ||
      owner.args?.slotDisplay !== "expanded"
    )
      return;
    const args = port.args ?? {};
    const label = String(args.label ?? "");
    const property = String(args.property ?? "");
    const side = args.side as PortSide;
    const { width, height } = port.size;
    const { x, y } = portTabTextPosition(side, width, height);
    const points = portTabShape(side, width, height);
    const leader =
      typeof args.tabLeader === "string" ? (JSON.parse(args.tabLeader) as Point[]) : [];
    const direction =
      args.direction === "in"
        ? "Incoming relationships"
        : args.direction === "out"
          ? "Outgoing relationships"
          : "Incoming and outgoing relationships";
    const details = [
      label,
      property ? `Property: ${property}` : undefined,
      direction,
      args.crowded
        ? "Overflow slots stay compact and readable; leaders connect them to the node border."
        : undefined,
    ]
      .filter(Boolean)
      .join("\n");
    return svg(
      "g",
      {
        "class-workspace-port": true,
        "class-selected": port.selected,
        "data-port-id": args.portId ?? "",
        "data-port-key": port.id,
        "data-port-property": property,
        "data-port-direction": args.direction ?? "",
        "data-port-side": side,
        "data-port-crowded": args.crowded === true ? "true" : "false",
        "aria-label": `${label} ${args.direction ?? ""} slot`,
        role: "graphics-symbol",
      },
      svg("title", null, details),
      leader.length > 0 &&
        svg("polyline", {
          "class-port-leader": true,
          points: leader.map((point) => `${point.x},${point.y}`).join(" "),
        }),
      svg("polygon", { "class-port-shell": true, points }),
      svg("polygon", { "class-port-hit": true, points }),
      svg("text", { "class-port-label": true, x, y }, portTabLabel(label)),
    );
  }
}

function renderMarker(
  marker: EdgeMarker,
  color: string,
  position: EdgeMarkerPosition | undefined,
  side: "source" | "target",
  halfArrow = false,
): VNode | undefined {
  if (!position) return undefined;
  const shape = markerShape(marker, color, { x: 0, y: 0 }, { x: 1, y: 0 }, halfArrow);
  if (!shape) return undefined;
  return svg(
    "g",
    {
      "class-route-marker": true,
      "data-marker": marker,
      "data-marker-side": side,
      transform: position.transform,
      stroke: color,
    },
    svg(shape.tag, shape.attributes),
  );
}

function routeLabel(
  position: EdgeLabelPosition | undefined,
  side: EdgeLabelSide,
  hasBox = false,
): VNode | undefined {
  if (!position) return undefined;
  const { x, y, lines } = position;
  const caption = side === "caption";
  return svg(
    "text",
    {
      "class-route-label": true,
      "class-edge-caption": caption,
      ...(caption && !hasBox ? { "data-edge-label": "" } : {}),
      "data-route-label": side,
      x,
      y,
      "style-text-anchor": "middle",
    },
    ...lines.map((line, index) => svg("tspan", { x, y: y + index * 14 }, line)),
  );
}

function edgeCaption(
  position: EdgeCaption | undefined,
  color: string,
  endpoint?: string,
  fixedColor = false,
): VNode | undefined {
  if (!position) return;
  const hit = {
    "data-edge-label": "",
    ...(endpoint ? { "data-edge-label-endpoint": endpoint } : {}),
    ...(position.transform ? { transform: position.transform } : {}),
  };
  const text = routeLabel(position, "caption", !!position.box);
  if (!text?.data) return;
  if (!position.box) {
    Object.assign((text.data.attrs ??= {}), hit);
    return text;
  }
  return svg(
    "g",
    { ...hit, "class-edge-caption-group": true },
    svg("rect", {
      ...captionBoxAttributes(position.box, color),
      ...(fixedColor ? { "style-stroke": color } : {}),
    }),
    text,
  );
}

function edgeHandles(handles: readonly EdgeHandlePosition[]): VNode[] {
  return handles.map(({ key, attrs }) => {
    if (key === "source" || key === "target")
      return svg("rect", {
        "class-canvas-endpoint": true,
        "data-endpoint": key,
        "aria-label": `Reconnect ${key}`,
        ...attrs,
      });
    const index = Number(key.slice(5));
    return svg("circle", {
      "class-canvas-bend": true,
      "data-bend-index": index,
      "aria-label": `Bend ${index + 1}`,
      ...attrs,
    });
  });
}

@injectable()
export class WorkspaceEdgeView extends GEdgeView {
  protected override renderLine(edge: GEdge, points: Point[]): VNode {
    const args = edge.args ?? {};
    const stroke = String(args.color ?? "#8298ae");
    const routing = edgeRouting(edge);
    const geometry = edgePositionGeometry(edge, points);
    const style = args.lineStyle;
    const dash = edgeDash(style);
    const sourceMarker = String(args.sourceMarker ?? "none") as EdgeMarker;
    const targetMarker = String(args.targetMarker ?? "open-arrow") as EdgeMarker;
    return svg(
      "g",
      {
        "class-link-line": true,
        "class-link-selected": edge.selected,
        "data-label": String(args.label ?? ""),
        "data-edge-id": edge.id,
        "data-occurrence-id": args.occurrenceId ?? "",
        "data-relationship-id": args.relationshipId ?? "",
        "data-source-id": edge.sourceId,
        "data-target-id": edge.targetId,
        "data-routing": routing,
        "data-line-style": style ?? "solid",
        "data-system-id": args.systemId ?? "",
        "data-universal-kind": args.universalKind ?? "",
        "data-representation": args.representation ?? "presentation",
        "data-semantic-system-id": args.semanticSystemId ?? args.systemId ?? "",
        "data-presentation-mode": args.presentationMode ?? "subsystem",
        "data-sync-state": args.syncState ?? "",
        "data-sync-count": args.syncMutations ?? 0,
        "aria-label": `${String(args.label ?? "Relationship")}${args.syncState ? ` · ${syncLabel(args)}` : ""}`,
      },
      svg("path", {
        d: geometry.path,
        class: { "link-route": true },
        stroke,
        "stroke-dasharray": dash,
        ...(args.universalKind ? { "style-stroke": stroke } : {}),
      }),
      renderMarker(sourceMarker, stroke, geometry.sourceMarker, "source"),
      renderMarker(
        targetMarker,
        stroke,
        geometry.targetMarker,
        "target",
        args.directedAssociation === true,
      ),
      routeLabel(geometry.labels.source, "source"),
      routeLabel(geometry.labels.target, "target"),
      routeLabel(geometry.labels.influence, "influence"),
      svg("path", { d: geometry.path, class: { "link-hit": true } }),
      edgeCaption(
        geometry.caption,
        stroke,
        typeof args.edgeLabelEndpoint === "string" ? args.edgeLabelEndpoint : undefined,
        !!args.universalKind,
      ),
      ...(typeof args.edgeLabelEndpoint === "string"
        ? [
            svg("circle", {
              "class-connection-candidate": true,
              "data-edge-label-connect": "",
              "data-edge-label-endpoint": args.edgeLabelEndpoint,
              "aria-label": "Connect to this relationship label",
              ...geometry.labelJoin,
            }),
          ]
        : []),
      ...edgeHandles(geometry.handles),
    );
  }
}

function syncLabel(args: Args): string {
  return args.syncState === "queued" || args.syncState === "sending"
    ? "Waiting for sync"
    : typeof args.syncMessage === "string" && args.syncMessage
      ? args.syncMessage
      : args.syncState === "uncertain"
        ? "Save not confirmed"
        : "Change needs attention";
}
