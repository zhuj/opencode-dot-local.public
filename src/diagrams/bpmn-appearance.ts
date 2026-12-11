import type { NodeType, Properties } from "./contracts.js";

export interface BpmnTypeIdentity {
  id?: string;
  systemId?: string;
  localTypeId?: string;
}

type GraphicType = BpmnTypeIdentity & Partial<Pick<NodeType, "color" | "fill">>;
type PrimitiveTag =
  | "circle"
  | "ellipse"
  | "line"
  | "path"
  | "polygon"
  | "polyline"
  | "rect"
  | "g"
  | "svg"
  | "defs"
  | "mask"
  | "text";
type Attributes = Record<string, string | number>;

export interface BpmnPrimitive {
  tag: PrimitiveTag;
  part: string;
  outline: boolean;
  attrs: Attributes;
  /** Trusted, generated notation geometry; never arbitrary user SVG. */
  children?: BpmnPrimitive[];
  /** Plain text only; consumers escape it through their normal text API. */
  text?: string;
}

export interface BpmnCaption {
  placement: "outside" | "inside" | "rail" | "note" | "header";
  x: number;
  y: number;
  width: number;
  rows: number;
  fontSize: number;
  anchor: "middle" | "start";
  transform?: string;
}

export interface BpmnAppearance {
  kind: string;
  primitives: BpmnPrimitive[];
  caption: BpmnCaption;
}

const events = new Set([
  "start-event",
  "intermediate-catch-event",
  "intermediate-throw-event",
  "boundary-event",
  "end-event",
]);
const gateways = new Set([
  "exclusive-gateway",
  "inclusive-gateway",
  "parallel-gateway",
  "event-based-gateway",
  "complex-gateway",
]);
const activities = new Set(["task", "sub-process", "call-activity"]);

export function bpmnKind(type: BpmnTypeIdentity): string | undefined {
  if (type.systemId === "bpmn") return type.localTypeId ?? type.id;
}

export function bpmnNodeSize(
  type: BpmnTypeIdentity,
): { width: number; height: number } | undefined {
  const kind = bpmnKind(type);
  if (!kind) return;
  if (events.has(kind)) return { width: 48, height: 48 };
  if (gateways.has(kind)) return { width: 50, height: 50 };
  switch (kind) {
    case "participant":
      return { width: 220, height: 96 };
    case "lane":
      return { width: 192, height: 72 };
    case "process":
    case "group":
      return { width: 204, height: 84 };
    case "data-object":
      return { width: 40, height: 52 };
    case "data-store":
      return { width: 52, height: 52 };
    case "message":
      return { width: 56, height: 38 };
  }
}

function primitive(
  tag: PrimitiveTag,
  part: string,
  attrs: Attributes,
  outline = false,
): BpmnPrimitive {
  return { tag, part, attrs, outline };
}

function markPath(part: string, d: string, fill = "none"): BpmnPrimitive {
  return primitive("path", part, { d, fill });
}

function positionMarker(
  markers: BpmnPrimitive[],
  x: number,
  y: number,
  scale: number,
  color: string,
): BpmnPrimitive[] {
  return markers.map((mark) => ({
    ...mark,
    attrs: {
      fill: "none",
      stroke: color,
      "stroke-width": 1.55,
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
      ...mark.attrs,
      transform: `translate(${x} ${y}) scale(${scale})`,
    },
  }));
}

function envelope(
  part: string,
  filled: string,
  stroke: string,
  foldedStroke: string,
): BpmnPrimitive[] {
  return [
    primitive("rect", `${part}-envelope`, {
      x: -10,
      y: -6.5,
      width: 20,
      height: 13,
      rx: 0.5,
      fill: filled,
      stroke,
    }),
    primitive("path", `${part}-flap`, {
      d: "M -9,-5.5 L 0,1 L 9,-5.5",
      fill: "none",
      stroke: foldedStroke,
    }),
  ];
}

function eventMarker(
  kind: string,
  throwing: boolean,
  color: string,
  background: string,
): BpmnPrimitive[] {
  const fill = throwing ? color : "none";
  switch (kind) {
    case "message":
      return envelope("event", fill, color, throwing ? background : color);
    case "timer":
      return [
        primitive("circle", "event-timer-face", { cx: 0, cy: 0, r: 9.8 }),
        markPath("event-timer-ticks", "M 0,-9.5 V -7 M 9.5,0 H 7 M 0,9.5 V 7 M -9.5,0 H -7"),
        markPath("event-timer-hands", "M 0,-5.2 V 0 L 4.4,2.7"),
      ];
    case "conditional":
      return [
        primitive("rect", "event-conditional-page", {
          x: -7,
          y: -9,
          width: 14,
          height: 18,
          rx: 0.7,
        }),
        markPath("event-conditional-rules", "M -4,-4 H 4 M -4,0 H 4 M -4,4 H 4"),
      ];
    case "error":
      return [markPath("event-error", "M -10,7 L -3,-9 L 3,-1 L 10,-7 L 4,9 L -2,1 Z", fill)];
    case "escalation":
      return [markPath("event-escalation", "M 0,-10 L 9,8 L 0,3 L -9,8 Z", fill)];
    case "signal":
      return [markPath("event-signal", "M 0,-9.5 L 9,7.5 H -9 Z", fill)];
    case "compensation":
      return [
        markPath("event-compensation", "M 0,-7 L -10,0 L 0,7 Z M 10,-7 L 0,0 L 10,7 Z", fill),
      ];
    case "multiple":
      return [markPath("event-multiple", "M 0,-9.5 L 9,-3 L 5.5,8 H -5.5 L -9,-3 Z", fill)];
    case "parallel-multiple":
      return [markPath("event-parallel-multiple", "M -8,0 H 8 M 0,-8 V 8")];
    case "terminate":
      return [primitive("circle", "event-terminate", { cx: 0, cy: 0, r: 9.2, fill: color })];
    default:
      return [];
  }
}

function eventPrimitives(
  kind: string,
  width: number,
  height: number,
  color: string,
  fill: string,
  properties: Properties,
): BpmnPrimitive[] {
  const cx = width / 2;
  const cy = height / 2;
  const secondRing = kind.startsWith("intermediate-") || kind === "boundary-event";
  const gap = Math.min(4.4, Math.min(cx, cy) * 0.26);
  const dashed = kind === "boundary-event" && properties.interrupting === false;
  const ring = (
    part: string,
    offset: number,
    ringFill: string,
    weight: number,
    outline = false,
  ) => {
    const style = {
      cx,
      cy,
      stroke: color,
      "stroke-width": weight,
      fill: ringFill,
      ...(dashed ? { "stroke-dasharray": "3 2" } : {}),
    };
    // Existing resized rectangular bounds keep the same elliptical routing
    // anchor as the outline. Newly placed event bounds are square.
    return cx === cy
      ? primitive("circle", part, { ...style, r: cx - offset }, outline)
      : primitive("ellipse", part, { ...style, rx: cx - offset, ry: cy - offset }, outline);
  };
  const trigger =
    typeof properties.eventKind === "string"
      ? properties.eventKind
      : kind === "boundary-event" || kind === "intermediate-catch-event"
        ? "timer"
        : "none";
  const throwing = kind === "intermediate-throw-event" || kind === "end-event";
  return [
    ring("event-outer-ring", 0, fill, kind === "end-event" ? 3.9 : 1.65, true),
    ...(secondRing ? [ring("event-inner-ring", gap, "none", 1.25)] : []),
    ...positionMarker(
      eventMarker(trigger, throwing, color, fill),
      cx,
      cy,
      Math.min(width, height) / 54,
      color,
    ),
  ];
}

function gatewayMarker(kind: string): BpmnPrimitive[] {
  switch (kind) {
    case "exclusive-gateway":
      return [markPath("gateway-exclusive", "M -6.8,-6.8 L 6.8,6.8 M 6.8,-6.8 L -6.8,6.8")];
    case "inclusive-gateway":
      return [primitive("circle", "gateway-inclusive", { cx: 0, cy: 0, r: 8.3 })];
    case "parallel-gateway":
      return [markPath("gateway-parallel", "M -9,0 H 9 M 0,-9 V 9")];
    case "complex-gateway":
      return [
        markPath(
          "gateway-complex",
          "M -8.7,0 H 8.7 M 0,-8.7 V 8.7 M -6.3,-6.3 L 6.3,6.3 M 6.3,-6.3 L -6.3,6.3",
        ),
      ];
    default:
      return [
        primitive("circle", "gateway-event-outer", { cx: 0, cy: 0, r: 10.4 }),
        primitive("circle", "gateway-event-inner", { cx: 0, cy: 0, r: 8.3 }),
        markPath("gateway-event-pentagon", "M 0,-5.5 L 5.3,-1.7 L 3.4,4.5 H -3.4 L -5.3,-1.7 Z"),
      ];
  }
}

function taskKindMarker(kind: unknown, color: string, fill: string): BpmnPrimitive[] {
  switch (kind) {
    case "send":
      return envelope("task-send", color, color, fill);
    case "receive":
      return envelope("task-receive", "none", color, color);
    case "user":
      return [
        primitive("circle", "task-user-head", { cx: 0, cy: -4.8, r: 4 }),
        markPath("task-user-body", "M -8,8 V 5 C -8,-.5 8,-.5 8,5 V 8 Z M -3.8,8 V 4 M 3.8,8 V 4"),
      ];
    case "manual":
      return [
        markPath(
          "task-manual",
          "M -7,8 L -10,0 Q -10,-2 -8,-2 L -5,1 V -7 Q -3,-10 -2,-7 V -2 V -8 Q 0,-10 1,-8 V -2 V -7 Q 3,-9 4,-7 V -1 Q 6,-5 7,-2 V 2 L 4,8 Z",
        ),
      ];
    case "service":
      return [
        markPath(
          "task-service-gear",
          "M -2,-7 V -9 H 2 V -7 L 4,-6 L 6,-7 L 8,-4 L 6,-2 V 1 L 8,3 L 6,6 L 4,5 L 2,6 V 8 H -2 V 6 L -4,5 L -6,6 L -8,3 L -6,1 V -2 L -8,-4 L -6,-7 L -4,-6 Z",
        ),
        primitive("circle", "task-service-center", { cx: 0, cy: -0.4, r: 2.6 }),
      ];
    case "script":
      return [
        markPath(
          "task-script",
          "M -8,-6 Q -11,-6 -11,-9 H 7 Q 10,-9 10,-5 H 6 V 6 Q 6,9 3,9 H -7 Q -10,9 -10,6 H -8 Z M -4,-3 H 2 M -4,1 H 2 M -4,5 H 2",
        ),
      ];
    case "business-rule":
      return [
        primitive("rect", "task-business-rule-table", { x: -9, y: -7, width: 18, height: 14 }),
        markPath("task-business-rule-cells", "M -9,-2 H 9 M -9,2.5 H 9 M -2,-2 V 7 M 3,-2 V 7"),
      ];
    default:
      return [];
  }
}

function loopMarker(kind: unknown): BpmnPrimitive[] {
  switch (kind) {
    case "standard":
      return [markPath("activity-loop", "M 6,1 A 6,6 0 1 0 1,6 M 3,-1 L 6,2 L 9,-1")];
    case "multi-instance-parallel":
      return [markPath("activity-multi-instance-parallel", "M -4,-6 V 6 M 0,-6 V 6 M 4,-6 V 6")];
    case "multi-instance-sequential":
      return [markPath("activity-multi-instance-sequential", "M -6,-4 H 6 M -6,0 H 6 M -6,4 H 6")];
    default:
      return [];
  }
}

function activityPrimitives(
  kind: string,
  width: number,
  height: number,
  color: string,
  fill: string,
  properties: Properties,
): BpmnPrimitive[] {
  const markerScale = Math.min(1, Math.min(width, height) / 45);
  const collapsed = kind === "sub-process" || kind === "call-activity";
  const loop = loopMarker(properties.loopKind);
  const bottom = height - 9 * markerScale;
  const plusX = width / 2 - (loop.length ? 8 * markerScale : 0);
  return [
    primitive(
      "rect",
      "activity-outline",
      {
        x: 0,
        y: 0,
        width,
        height,
        rx: Math.min(9, height / 4, width / 7),
        stroke: color,
        fill,
        "stroke-width": kind === "call-activity" ? 3.5 : 1.65,
      },
      true,
    ),
    ...(kind === "task"
      ? positionMarker(
          taskKindMarker(properties.taskKind, color, fill),
          12 * markerScale,
          12 * markerScale,
          0.65 * markerScale,
          color,
        )
      : positionMarker(
          [
            primitive("rect", "activity-collapsed-box", {
              x: -6,
              y: -6,
              width: 12,
              height: 12,
              rx: 0.4,
            }),
            markPath("activity-collapsed-plus", "M -3.8,0 H 3.8 M 0,-3.8 V 3.8"),
          ],
          plusX,
          bottom,
          0.8 * markerScale,
          color,
        )),
    ...positionMarker(
      loop,
      width / 2 + (collapsed ? 8 * markerScale : 0),
      bottom,
      0.9 * markerScale,
      color,
    ),
  ];
}

function outsideCaption(width: number, height: number): BpmnCaption {
  return {
    placement: "outside",
    x: width / 2,
    y: height + 15,
    width: Math.max(104, Math.min(150, width * 1.8)),
    rows: 1,
    fontSize: 12,
    anchor: "middle",
  };
}

function insideCaption(width: number, height: number): BpmnCaption {
  return {
    placement: "inside",
    x: width / 2,
    y: height / 2 + 3,
    width: Math.max(1, width - 22),
    rows: height >= 49 ? 2 : 1,
    fontSize: Math.min(12, height * 0.36),
    anchor: "middle",
  };
}

/** SVG geometry is shared by the GLSP canvas, palette and usage previews. */
export function bpmnAppearance(
  type: GraphicType,
  width: number,
  height: number,
  properties: Properties = {},
): BpmnAppearance | undefined {
  const kind = bpmnKind(type);
  if (!kind) return;
  const color = type.color ?? "#334f65";
  const fill = type.fill ?? "#fff";
  const shell = { stroke: color, fill, "stroke-width": 1.55 };
  const outline = (tag: PrimitiveTag, part: string, attrs: Attributes) =>
    primitive(tag, part, { ...shell, ...attrs }, true);
  const details = (tag: PrimitiveTag, part: string, attrs: Attributes) =>
    primitive(tag, part, {
      stroke: color,
      fill: "none",
      "stroke-width": 1.35,
      ...attrs,
    });
  const exterior = (primitives: BpmnPrimitive[]): BpmnAppearance => ({
    kind,
    primitives,
    caption: outsideCaption(width, height),
  });
  if (events.has(kind))
    return exterior(eventPrimitives(kind, width, height, color, fill, properties));
  if (gateways.has(kind))
    return exterior([
      outline("polygon", "gateway-diamond", {
        points: `${width / 2},0 ${width},${height / 2} ${width / 2},${height} 0,${height / 2}`,
      }),
      ...positionMarker(
        gatewayMarker(kind),
        width / 2,
        height / 2,
        Math.min(width, height) / 52,
        color,
      ),
    ]);
  if (activities.has(kind))
    return {
      kind,
      caption: insideCaption(width, height),
      primitives: activityPrimitives(kind, width, height, color, fill, properties),
    };
  if (kind === "participant" || kind === "lane") {
    const rail = Math.min(24, width / 5);
    const x = rail / 2;
    const y = height / 2;
    return {
      kind,
      primitives: [
        outline("rect", "swimlane-outline", {
          x: 0,
          y: 0,
          width,
          height,
          fill: "none",
          "pointer-events": "stroke",
        }),
        details("rect", "swimlane-header", {
          x: 0,
          y: 0,
          width: rail,
          height,
          fill,
          stroke: "none",
        }),
        details("line", "swimlane-divider", { x1: rail, y1: 0, x2: rail, y2: height }),
      ],
      caption: {
        placement: "rail",
        x,
        y: y + 3.5,
        width: height - 9,
        rows: 1,
        anchor: "middle",
        fontSize: Math.min(11, rail * 0.55),
        transform: `rotate(-90 ${x} ${y})`,
      },
    };
  }
  if (kind === "group" || kind === "process")
    return {
      kind,
      primitives: [
        outline("rect", "group-outline", {
          x: 0,
          y: 0,
          width,
          height,
          rx: kind === "group" ? 7 : 2,
          fill: "none",
          "stroke-dasharray": "5 3",
          "pointer-events": "stroke",
        }),
      ],
      caption: {
        placement: "header",
        x: 9,
        y: 15,
        width: width - 18,
        rows: 1,
        fontSize: 11,
        anchor: "start",
      },
    };
  if (kind === "data-object") {
    const fold = Math.min(11, width / 3, height / 4);
    const bars =
      properties.collection === true
        ? details("path", "data-collection", {
            d: [-1, 0, 1]
              .map(
                (index) => `M ${width / 2 + index * fold * 0.31},${height - fold} v ${fold * 0.62}`,
              )
              .join(" "),
          })
        : undefined;
    return exterior([
      outline("path", "data-page", {
        d: `M 0,0 H ${width - fold} L ${width},${fold} V ${height} H 0 Z`,
      }),
      details("path", "data-page-fold", { d: `M ${width - fold},0 V ${fold} H ${width}` }),
      ...(bars ? [bars] : []),
    ]);
  }
  if (kind === "data-store") {
    const cap = Math.min(8, height / 6);
    const arc = `A ${width / 2},${cap}`;
    return exterior([
      outline("path", "data-store-body", {
        d: `M 0,${cap} ${arc} 0 0 1 ${width},${cap} V ${height - cap} ${arc} 0 0 1 0,${height - cap} Z`,
      }),
      details("path", "data-store-rims", {
        d: [0, 1, 2]
          .map(
            (index) =>
              `M 0,${cap + index * cap * 0.7} ${arc} 0 0 0 ${width},${cap + index * cap * 0.7}`,
          )
          .join(" "),
      }),
    ]);
  }
  if (kind === "message")
    return exterior([
      outline("rect", "message-envelope", { x: 0, y: 0, width, height, rx: 1 }),
      details("path", "message-flap", { d: `M 0,0 L ${width / 2},${height * 0.52} L ${width},0` }),
    ]);
  if (kind === "text-annotation") {
    const arm = Math.min(11, width / 5);
    return {
      kind,
      primitives: [
        primitive("rect", "annotation-hit-area", {
          x: 0,
          y: 0,
          width,
          height,
          fill: "transparent",
          "pointer-events": "all",
        }),
        outline("path", "annotation-bracket", {
          d: `M ${arm},0 H 0 V ${height} H ${arm}`,
          fill: "none",
        }),
      ],
      caption: {
        placement: "note",
        x: arm + 6,
        y: 15,
        width: Math.max(1, width - arm - 8),
        rows: Math.max(1, Math.min(5, Math.floor((height - 6) / 14))),
        fontSize: 11,
        anchor: "start",
      },
    };
  }
}

export function bpmnCaptionText(
  label: string,
  properties: Properties,
  caption: BpmnCaption,
): string {
  return caption.placement === "note" &&
    typeof properties.text === "string" &&
    properties.text.trim()
    ? properties.text
    : label;
}

export function bpmnCaptionLines(
  text: string,
  caption: BpmnCaption,
): { text: string; y: number }[] {
  const limit = Math.max(2, Math.floor(caption.width / (caption.fontSize * 0.59)));
  const lines: string[] = [];
  paragraphs: for (const line of text.split(/\r\n?|\n/)) {
    let remaining = Array.from(line.trim());
    while (remaining.length > limit) {
      const split = remaining.slice(0, limit + 1).lastIndexOf(" ");
      const head = split > 0 ? split : limit;
      lines.push(remaining.slice(0, head).join(""));
      if (lines.length > caption.rows) break paragraphs;
      remaining = Array.from(remaining.slice(head).join("").trimStart());
    }
    lines.push(remaining.join(""));
    if (lines.length > caption.rows) break;
  }
  const visible = lines.slice(0, caption.rows);
  if (lines.length > visible.length) {
    visible[visible.length - 1] = `${Array.from(visible.at(-1)!)
      .slice(0, limit - 1)
      .join("")}…`;
  }
  const step = caption.fontSize + 2;
  const top = caption.y - (caption.placement === "inside" ? ((visible.length - 1) * step) / 2 : 0);
  return visible.map((text, index) => ({ text, y: top + index * step }));
}
