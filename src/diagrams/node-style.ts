import { type BpmnCaption, type BpmnPrimitive, bpmnCaptionLines } from "./bpmn-appearance.js";
import type { NodeShape, NodeType } from "./contracts.js";

/** Shared visual finish. Notation-specific geometry and meaning remain authoritative. */
export const NODE_STYLE = Object.freeze({
  ink: "#172B4D",
  lightInk: "#F8FAFC",
  fill: "#E8EDF4",
  color: "#52657C",
  outlineWidth: 1.65,
  detailWidth: 1.5,
  titleSize: 12,
  typeSize: 10,
  selection: "#2765D5",
  selectionGap: "#F7FAFF",
});

export const ANNOTATION_BASELINE_STEP = 21;

/** Use the rendered row count, not the maximum number of rows allowed. */
export function packedTitleRows(
  text: string,
  width: number,
  fontSize: number,
  rows: number,
): number {
  return bpmnCaptionLines(text, caption(0, 0, width, rows, fontSize, "start")).length;
}

export function packedCaptionGap(minimum: number, typeFont: number, availableGap: number): number {
  return Math.max(minimum, Math.min(availableGap, ANNOTATION_BASELINE_STEP - typeFont));
}

/** Shared, restrained families for the application's own (non-standard) notations. */
export const NODE_FAMILIES = Object.freeze({
  scope: Object.freeze({ fill: "#E8EDF4", color: "#52657C" }),
  direction: Object.freeze({ fill: "#FFF0CB", color: "#947016" }),
  work: Object.freeze({ fill: "#E4EEFC", color: "#466DAB" }),
  systems: Object.freeze({ fill: "#DEF1EF", color: "#357C77" }),
  coordination: Object.freeze({ fill: "#F0E7F8", color: "#79529A" }),
  discovery: Object.freeze({ fill: "#FBE8DC", color: "#A15E37" }),
  assurance: Object.freeze({ fill: "#E5F0DF", color: "#557942" }),
});

export interface NodeAppearanceOptions {
  reservedRight?: number;
  reservedBottom?: number;
  /** Keep captions and their glyph in an upper band while retaining the full shell. */
  headerHeight?: number;
  /** Pack the upper captions around their text instead of centering in the full band. */
  tightHeader?: boolean;
  title?: string;
  compact?: boolean;
  /** Stable occurrence/palette identity, used to namespace native SVG masks. */
  instanceId?: string;
  fallbackSystemId?: string;
  /** Only an authored value may be supplied here. */
  status?: string;
}

export interface NodeStatusAppearance {
  label: string;
  caption: BpmnCaption;
  primitives: BpmnPrimitive[];
  ink: string;
}

export interface NodeAppearance {
  notation: "general" | "structree" | "safe" | "archimate" | "bpmn" | "dfd" | "annotation";
  kind: string;
  family?: string;
  shape: NodeShape;
  primitives: BpmnPrimitive[];
  caption: BpmnCaption;
  typeCaption: BpmnCaption;
  typeLabel: string;
  ink: string;
  status?: NodeStatusAppearance;
}

export interface NodeGlyphPosition {
  x: number;
  y: number;
  size: number;
  color: string;
  instanceId?: string;
}
export interface NodeStyleIdentity {
  id?: string;
  systemId?: string;
  systemVersion?: string;
  localTypeId?: string;
  sourceKind?: "dot-local";
}

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const finite = (value: number | undefined) =>
  value !== undefined && Number.isFinite(value) ? value : 0;

function rgba(color: string): [number, number, number, number] | undefined {
  const value = color.trim().toLowerCase();
  const hex = /^#([\da-f]{3}|[\da-f]{4}|[\da-f]{6}|[\da-f]{8})$/i.exec(value)?.[1];
  if (hex) {
    const text =
      hex.length < 5 ? Array.from(hex, (character) => character.repeat(2)).join("") : hex;
    return [0, 2, 4, 6].map((offset) =>
      offset === 6 && text.length === 6
        ? 1
        : Number.parseInt(text.slice(offset, offset + 2), 16) / (offset === 6 ? 255 : 1),
    ) as [number, number, number, number];
  }
  const match =
    /^rgba?\(\s*([\d.]+)(%)?[,\s]+([\d.]+)(%)?[,\s]+([\d.]+)(%)?(?:\s*[,/]\s*([\d.]+)(%)?)?\s*\)$/i.exec(
      value,
    );
  if (match)
    return [
      Number(match[1]) * (match[2] ? 2.55 : 1),
      Number(match[3]) * (match[4] ? 2.55 : 1),
      Number(match[5]) * (match[6] ? 2.55 : 1),
      match[7] === undefined ? 1 : Number(match[7]) / (match[8] ? 100 : 1),
    ];
  if (value === "transparent") return [0, 0, 0, 0];
  if (value === "black") return [0, 0, 0, 1];
  if (value === "white") return [255, 255, 255, 1];
  return;
}

export function nodeLuminance(color: string): number | undefined {
  const channels = rgba(color);
  if (!channels) return;
  const alpha = clamp(channels[3], 0, 1);
  return channels.slice(0, 3).reduce((total, value, index) => {
    const channel = clamp(value / 255, 0, 1) * alpha + 1 - alpha;
    const linear = channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    return total + linear * [0.2126, 0.7152, 0.0722][index]!;
  }, 0);
}

const contrast = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

export function nodeInk(fill: string): string {
  const surface = nodeLuminance(fill);
  if (surface === undefined) return NODE_STYLE.ink;
  const dark = contrast(surface, nodeLuminance(NODE_STYLE.ink)!),
    light = contrast(surface, nodeLuminance(NODE_STYLE.lightInk)!);
  if (Math.max(dark, light) >= 4.5) return light > dark ? NODE_STYLE.lightInk : NODE_STYLE.ink;
  // Midtone custom surfaces can defeat both brand inks. Neutral black/white
  // provides readable normal-sized labels without changing the authored fill.
  return contrast(surface, 1) > contrast(surface, 0) ? "#FFFFFF" : "#000000";
}

export function nodeGlyphInk(color: string, fill: string): string {
  const surface = nodeLuminance(fill),
    ink = nodeLuminance(color);
  return surface === undefined || ink === undefined || contrast(surface, ink) < 3
    ? nodeInk(fill)
    : color;
}

/** Only a missing fill is tinted. Explicit white, transparent and dark fills survive. */
export function nodeTint(color: string): string {
  const channels = rgba(color);
  if (!channels) return NODE_STYLE.fill;
  return (
    "#" +
    channels
      .slice(0, 3)
      .map((value) =>
        Math.round(255 * 0.9 + clamp(value, 0, 255) * 0.1)
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")
      .toUpperCase()
  );
}

export function nodeColors(
  type: Partial<Pick<NodeType, "color" | "fill">>,
  defaults?: { color: string; fill: string },
): { color: string; fill: string; ink: string; glyphInk: string } {
  const color = type.color ?? defaults?.color ?? NODE_STYLE.color;
  const fill = type.fill ?? defaults?.fill ?? nodeTint(color);
  return { color, fill, ink: nodeInk(fill), glyphInk: nodeGlyphInk(color, fill) };
}

export const octagonCut = (width: number, height: number): number =>
  Math.min(12, width * 0.1, height * 0.2);

function caption(
  x: number,
  y: number,
  width: number,
  rows: number,
  fontSize: number,
  anchor: BpmnCaption["anchor"],
): BpmnCaption {
  return { placement: "header", x, y, width: Math.max(0.1, width), rows, fontSize, anchor };
}

function labelRows(text: string, width: number, fontSize: number): number {
  const limit = Math.max(2, Math.floor(width / (fontSize * 0.59)));
  let remaining = Array.from(text),
    rows = 1;
  while (remaining.length > limit) {
    const space = remaining.slice(0, limit + 1).lastIndexOf(" ");
    remaining = Array.from(
      remaining
        .slice(space > 0 ? space : limit)
        .join("")
        .trimStart(),
    );
    rows += 1;
  }
  return rows;
}

/** One caption/status layout for general and domain-specific decorated nodes. */
export function nodeContentLayout(
  type: { shape: NodeShape; typeLabel: string; fill: string; color: string },
  width: number,
  height: number,
  options: NodeAppearanceOptions = {},
  glyphPosition: "leading" | "top-right" | "none" = "leading",
): Pick<NodeAppearance, "caption" | "typeCaption" | "typeLabel" | "ink" | "status"> & {
  glyph: NodeGlyphPosition;
} {
  const ink = nodeInk(type.fill),
    centered = type.shape === "diamond" || type.shape === "ellipse";
  const above = type.shape === "diamond";
  const compact = options.compact || width < 44 || height < 26;
  const glyphInk = nodeGlyphInk(type.color, type.fill);
  if (compact)
    return {
      ink,
      typeLabel: type.typeLabel,
      caption: caption(width / 2, height / 2, width - 4, 0, 10, "middle"),
      typeCaption: caption(width / 2, height / 2, width - 4, 0, 9, "middle"),
      glyph: {
        x: width / 2,
        y: type.shape === "group" ? height * 0.58 : height / 2,
        size: glyphPosition === "none" ? 0 : Math.min(18, width * 0.5, height * 0.6),
        color: glyphInk,
        instanceId: options.instanceId,
      },
    };
  const pad = Math.min(9, width * 0.07),
    cut = Math.min(16, width * 0.08, height * 0.24);
  const angled =
    type.shape === "hexagon" || type.shape === "parallelogram" || type.shape === "event";
  const left = centered
    ? width * (type.shape === "diamond" ? 0.24 : 0.14)
    : angled
      ? cut + pad * 0.5
      : type.shape === "component"
        ? 14
        : pad;
  const right = centered ? left : angled ? cut + pad * 0.5 : pad;
  const top = centered
    ? height * 0.14
    : type.shape === "group"
      ? Math.min(14, height * 0.22)
      : type.shape === "cylinder"
        ? Math.min(15, height * 0.24)
        : Math.min(6, height * 0.08);
  const bottom = centered
    ? height * 0.14
    : type.shape === "document"
      ? Math.min(13, height * 0.21)
      : Math.min(6, height * 0.08);
  const safeWidth = Math.max(
    1,
    width -
      left -
      right -
      clamp(finite(options.reservedRight), 0, Math.max(0, width - left - right - 12)),
  );
  const reservedBottom = clamp(
    finite(options.reservedBottom),
    0,
    Math.max(0, height - top - bottom - 12),
  );
  const safeHeight = Math.max(
    1,
    Math.min(
      height - top - bottom - reservedBottom,
      options.headerHeight === undefined ? Infinity : Math.max(1, finite(options.headerHeight)),
    ),
  );
  const glyphSize =
    glyphPosition === "none" ? 0 : Math.min(above ? 13 : 18, safeWidth * 0.2, safeHeight * 0.4);
  const leading =
    glyphPosition === "leading" && !above ? Math.min(glyphSize + 7, safeWidth * 0.28) : 0;
  const upperBand = above && glyphSize ? glyphSize + 3 : 0;
  const corner = glyphPosition === "top-right" && !above ? glyphSize + 6 : 0;
  const titleWidth = Math.max(1, safeWidth - leading - corner);
  const typeWidth = titleWidth;
  const label =
    typeof options.status === "string"
      ? options.status.trim().replace(/[_-]+/g, " ").replace(/\s+/g, " ")
      : "";
  const showStatus = !!label && !centered && safeHeight >= 46 && safeWidth >= 52;
  const statusHeight = showStatus ? 15 : 0;
  const textHeight = Math.max(1, safeHeight - upperBand - statusHeight - (showStatus ? 4 : 0));
  let titleFont = Math.min(NODE_STYLE.titleSize, textHeight * 0.44),
    typeFont = Math.min(NODE_STYLE.typeSize, textHeight * 0.34);
  const clearance = Math.min(2, textHeight * 0.04);
  const lineHeight = (font: number, rows: number) => font + (rows - 1) * (font + 2);
  const captionGap = () =>
    options.tightHeader
      ? packedCaptionGap(
          titleFont * 0.3 + typeFont * 0.05,
          typeFont,
          textHeight - lineHeight(titleFont, titleRows) - lineHeight(typeFont, typeRows),
        )
      : titleFont * 0.35 + typeFont * 0.15 + clearance;
  const maxTitleRows = centered ? 1 : 2;
  let titleRows = options.tightHeader
    ? packedTitleRows(options.title ?? "", titleWidth, titleFont, maxTitleRows)
    : maxTitleRows;
  let typeRows = type.typeLabel ? labelRows(type.typeLabel, typeWidth, typeFont) : 0;
  let gap = captionGap();
  let block =
    lineHeight(titleFont, titleRows) + (typeRows ? gap + lineHeight(typeFont, typeRows) : 0);
  if (block > textHeight) {
    titleRows = 1;
    gap = captionGap();
    block = titleFont + (typeRows ? gap + lineHeight(typeFont, typeRows) : 0);
  }
  for (let attempt = 0; block > textHeight && attempt < 48; attempt += 1) {
    titleFont *= 0.94;
    typeFont *= 0.94;
    typeRows = type.typeLabel ? labelRows(type.typeLabel, typeWidth, typeFont) : 0;
    gap = captionGap();
    block = titleFont + (typeRows ? gap + lineHeight(typeFont, typeRows) : 0);
  }
  const slack = Math.max(0, textHeight - block);
  const textTop = top + upperBand + (options.tightHeader ? 0 : slack / 2);
  const anchor = centered || glyphPosition === "top-right" ? "middle" : "start";
  const textX = anchor === "middle" ? left + leading + titleWidth / 2 : left + leading;
  const result = {
    ink,
    typeLabel: type.typeLabel,
    caption: caption(textX, textTop + titleFont, titleWidth, titleRows, titleFont, anchor),
    typeCaption: caption(
      textX,
      textTop + lineHeight(titleFont, titleRows) + gap + typeFont,
      typeWidth,
      typeRows,
      typeFont,
      anchor,
    ),
    glyph: {
      x: above
        ? width / 2
        : glyphPosition === "top-right"
          ? left + safeWidth - glyphSize / 2
          : left + glyphSize / 2,
      y: above
        ? top + glyphSize / 2
        : type.shape === "ellipse" && options.headerHeight === undefined
          ? height / 2
          : glyphPosition === "top-right"
            ? top + glyphSize / 2
            : textTop + titleFont * 0.45,
      size: glyphSize,
      color: glyphInk,
      instanceId: options.instanceId,
    },
  };
  if (!showStatus) return result;
  const statusLabel = label[0]!.toUpperCase() + label.slice(1),
    dark = ink === NODE_STYLE.lightInk;
  const chipWidth = Math.min(
    safeWidth,
    Math.max(26, Math.ceil(Array.from(statusLabel).length * 9 * 0.59) + 13),
  );
  const chipY =
    options.headerHeight === undefined
      ? height - bottom - reservedBottom - statusHeight
      : top + safeHeight - statusHeight - (options.tightHeader ? slack : 0);
  const statusInk = dark ? NODE_STYLE.lightInk : NODE_STYLE.ink;
  const status: NodeStatusAppearance = {
    label: statusLabel,
    ink: statusInk,
    caption: caption(left + 6, chipY + 10.5, Math.max(1, chipWidth - 12), 1, 9, "start"),
    primitives: [
      {
        tag: "rect",
        part: "status-chip",
        outline: false,
        attrs: {
          x: left,
          y: chipY,
          width: chipWidth,
          height: statusHeight,
          rx: 4,
          fill: dark ? "#1F2937" : "#FFFFFF",
          stroke: dark ? "#64748B" : "#94A3B8",
          "stroke-width": 0.85,
        },
      },
    ],
  };
  return { ...result, status };
}
