import type { GEdge } from "@eclipse-glsp/client";
import type { EdgeMarker } from "../contracts.js";
import { edgeDash, markerShape } from "../edge-appearance.js";
import { captionBoxAttributes, type EdgeCaption } from "../edge-labels.js";
import type {
  EdgeHandleKey,
  EdgeHandlePosition,
  EdgeLabelSide,
  EdgePositionGeometry,
} from "./edge-layout-geometry.js";

const svg = <K extends keyof SVGElementTagNameMap>(
  name: K,
  attributes: Record<string, string | number | undefined> = {},
) => {
  const element = document.createElementNS("http://www.w3.org/2000/svg", name);
  for (const [key, value] of Object.entries(attributes))
    if (value !== undefined) element.setAttribute(key, String(value));
  return element;
};

/** An inert copy of the complete edge, using the canvas's geometry and appearance. */
export class EdgeDragPreview {
  readonly element: SVGGElement;
  private readonly route: SVGPathElement;
  private readonly markers = new Map<"source" | "target", SVGGElement>();
  private readonly labels = new Map<EdgeLabelSide, SVGTextElement>();
  private readonly handles = new Map<EdgeHandleKey, SVGCircleElement | SVGRectElement>();
  private handleLayer?: SVGGElement;
  private captionGroup?: SVGGElement;
  private captionBox?: SVGRectElement;
  private readonly captionStroke: string;
  private readonly fixedStroke: boolean;

  constructor(
    edge: GEdge,
    private readonly kind: "edge" | "bend" = "edge",
  ) {
    const args = edge.args ?? {},
      stroke = String(args.color ?? "#8298ae");
    this.captionStroke = stroke;
    this.fixedStroke = !!args.universalKind;
    this.element = svg("g", {
      class: `link-line${edge.selected ? " link-selected" : ""}`,
      "data-gesture-edge-id": edge.id,
      "data-sync-state": String(args.syncState ?? ""),
    });
    this.route = svg("path", { class: "link-route", stroke });
    const dash = edgeDash(args.lineStyle);
    if (dash) this.route.setAttribute("stroke-dasharray", dash);
    if (args.universalKind) this.route.style.stroke = stroke;
    this.element.append(this.route);
    for (const side of ["source", "target"] as const) {
      const marker = String(
        args[`${side}Marker`] ?? (side === "source" ? "none" : "open-arrow"),
      ) as EdgeMarker;
      const shape = markerShape(
        marker,
        stroke,
        { x: 0, y: 0 },
        { x: 1, y: 0 },
        side === "target" && args.directedAssociation === true,
      );
      if (!shape) continue;
      const element = svg("g", {
        class: "route-marker",
        "data-marker": marker,
        "data-marker-side": side,
        stroke,
      });
      element.append(svg(shape.tag, shape.attributes));
      this.markers.set(side, element);
      this.element.append(element);
    }
  }

  update(geometry: EdgePositionGeometry, movingIndex?: number): void {
    this.route.setAttribute("d", geometry.path);
    for (const [side, element] of this.markers) {
      const position = geometry[`${side}Marker`];
      element.setAttribute("visibility", position ? "visible" : "hidden");
      if (position) element.setAttribute("transform", position.transform);
    }
    for (const side of ["source", "target", "influence", "caption"] as const) {
      const position = geometry.labels[side];
      let label = this.labels.get(side);
      if (side === "caption") this.updateCaptionGroup(geometry.caption);
      if (!position) {
        label?.setAttribute("visibility", "hidden");
        continue;
      }
      if (!label) {
        label = svg("text", {
          class: `route-label${side === "caption" ? " edge-caption" : ""}`,
          "data-route-label": side,
          "text-anchor": "middle",
          ...(side === "caption" ? { "data-edge-label": "" } : {}),
        });
        for (const line of position.lines) {
          const span = svg("tspan");
          span.textContent = line;
          label.append(span);
        }
        this.labels.set(side, label);
        (side === "caption" && this.captionGroup ? this.captionGroup : this.element).append(label);
      }
      label.setAttribute("visibility", "visible");
      if (side === "caption") {
        label.toggleAttribute("data-edge-label", !this.captionGroup);
        if (!this.captionGroup) label.setAttribute("transform", geometry.caption?.transform ?? "");
      }
      label.setAttribute("x", String(position.x));
      label.setAttribute("y", String(position.y));
      Array.from(label.children).forEach((span, index) => {
        span.setAttribute("x", String(position.x));
        span.setAttribute("y", String(position.y + index * 14));
      });
    }
    if (this.kind === "bend") this.updateHandles(geometry.handles, movingIndex);
  }

  private updateCaptionGroup(caption?: EdgeCaption): void {
    if (!caption?.box) {
      this.captionGroup?.setAttribute("visibility", "hidden");
      if (caption && this.captionGroup) {
        const label = this.labels.get("caption");
        if (label) {
          this.element.append(label);
          label.setAttribute("data-edge-label", "");
        }
        this.captionGroup.remove();
        this.captionGroup = undefined;
        this.captionBox = undefined;
      }
      return;
    }
    if (!this.captionGroup) {
      this.captionGroup = svg("g", { "data-edge-label": "", class: "edge-caption-group" });
      this.captionBox = svg("rect");
      this.captionGroup.append(this.captionBox);
      if (this.fixedStroke) this.captionBox.style.stroke = this.captionStroke;
      const label = this.labels.get("caption");
      if (label) {
        label.removeAttribute("transform");
        this.captionGroup.append(label);
      }
      this.element.append(this.captionGroup);
    }
    this.captionGroup.setAttribute("visibility", "visible");
    this.captionGroup.setAttribute("transform", caption.transform ?? "");
    const box = this.captionBox;
    if (box)
      for (const [key, value] of Object.entries(
        captionBoxAttributes(caption.box, this.captionStroke),
      ))
        box.setAttribute(key, String(value));
  }

  private updateHandles(positions: readonly EdgeHandlePosition[], movingIndex?: number): void {
    const layer = (this.handleLayer ??= svg("g", {
      class: "gesture-edge-handles",
      "aria-hidden": "true",
      "pointer-events": "none",
    }));
    if (layer.parentNode !== this.element) this.element.append(layer);
    const movingKey: EdgeHandleKey | undefined =
      movingIndex === undefined ? undefined : `bend:${movingIndex}`;
    for (const { key, attrs } of positions) {
      let handle = this.handles.get(key);
      if (!handle) {
        handle =
          key === "source" || key === "target"
            ? svg("rect", { class: "gesture-edge-endpoint" })
            : svg("circle", { class: "gesture-edge-bend" });
        layer.append(handle);
        this.handles.set(key, handle);
      }
      for (const [name, value] of Object.entries(attrs)) handle.setAttribute(name, String(value));
      handle.toggleAttribute("data-gesture-bend-active", key === movingKey);
    }
    const movingHandle = movingKey ? this.handles.get(movingKey) : undefined;
    if (movingHandle && movingHandle !== layer.lastElementChild) layer.append(movingHandle);
    if (this.handles.size === positions.length) return;
    const liveKeys = new Set(positions.map(({ key }) => key));
    for (const [key, handle] of this.handles) {
      if (liveKeys.has(key)) continue;
      handle.remove();
      this.handles.delete(key);
    }
  }
}
