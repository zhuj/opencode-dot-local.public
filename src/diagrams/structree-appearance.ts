import type { BpmnCaption, BpmnPrimitive } from "./bpmn-appearance.js";
import type { NodeShape, NodeType, Properties } from "./contracts.js";
import { nodeInk, packedCaptionGap, packedTitleRows } from "./node-style.js";

/** Type identity is deliberately separate from the seven-type legacy Structree profile. */
export interface StructreeTypeIdentity {
  id?: string;
  systemId?: string;
  localTypeId?: string;
  sourceKind?: "dot-local";
  systemVersion?: string;
}

export const STRUCTREE_INK = "#172B4D";
export const STRUCTREE_LIGHT_INK = "#F8FAFC";

export const STRUCTREE_FAMILIES = Object.freeze({
  project: Object.freeze({ label: "Project", fill: "#E8EDF4", color: "#52657C" }),
  intent: Object.freeze({ label: "Intent and requirements", fill: "#FFF0CB", color: "#947016" }),
  delivery: Object.freeze({ label: "Delivery", fill: "#E4EEFC", color: "#466DAB" }),
  decisions: Object.freeze({
    label: "Decisions and agreements",
    fill: "#F0E7F8",
    color: "#79529A",
  }),
  structure: Object.freeze({ label: "Structure", fill: "#DEF1EF", color: "#357C77" }),
  experiments: Object.freeze({ label: "Experiments", fill: "#FBE8DC", color: "#A15E37" }),
  verification: Object.freeze({ label: "Verification", fill: "#E5F0DF", color: "#557942" }),
});
export type StructreeFamily = keyof typeof STRUCTREE_FAMILIES;

export const STRUCTREE_TYPES = Object.freeze({
  project: { label: "Project", family: "project", shape: "group", icon: "structree-project" },
  project_goal: {
    label: "Project goal",
    family: "intent",
    shape: "ellipse",
    icon: "structree-goal",
  },
  prr: { label: "PRR", family: "intent", shape: "document", icon: "structree-requirement" },
  feature: { label: "Feature", family: "delivery", shape: "rounded", icon: "structree-feature" },
  scenario: { label: "Scenario", family: "delivery", shape: "rect", icon: "structree-scenario" },
  scenario_acceptance_criteria: {
    label: "Scenario acceptance criteria",
    family: "intent",
    shape: "rounded",
    icon: "structree-criteria",
  },
  adr: { label: "ADR", family: "decisions", shape: "document", icon: "structree-adr" },
  contract: { label: "Contract", family: "decisions", shape: "rect", icon: "structree-contract" },
  interface: {
    label: "Interface",
    family: "structure",
    shape: "component",
    icon: "structree-interface",
  },
  entity: { label: "Entity", family: "structure", shape: "rect", icon: "structree-entity" },
  experiment: {
    label: "Experiment",
    family: "experiments",
    shape: "hexagon",
    icon: "structree-experiment",
  },
  experiment_run: {
    label: "Experiment run",
    family: "experiments",
    shape: "document",
    icon: "structree-run",
  },
  unit_test: {
    label: "Unit test",
    family: "verification",
    shape: "hexagon",
    icon: "structree-unit-test",
  },
  scenario_test: {
    label: "Scenario test",
    family: "verification",
    shape: "hexagon",
    icon: "structree-scenario-test",
  },
  acceptance_test: {
    label: "Acceptance test",
    family: "verification",
    shape: "hexagon",
    icon: "structree-acceptance-test",
  },
} as const satisfies Record<
  string,
  { label: string; family: StructreeFamily; shape: NodeShape; icon: string }
>);
export type StructreeKind = keyof typeof STRUCTREE_TYPES;

export interface StructreeAppearanceOptions {
  reservedRight?: number;
  reservedBottom?: number;
  headerHeight?: number;
  tightHeader?: boolean;
  title?: string;
  compact?: boolean;
  /** Actual authored status; omitted values never acquire a synthetic lifecycle state. */
  status?: string;
}

export interface StructreeStatusAppearance {
  label: string;
  caption: BpmnCaption;
  primitives: BpmnPrimitive[];
  ink: string;
}

export interface StructreeAppearance {
  kind: StructreeKind;
  family: StructreeFamily;
  shape: NodeShape;
  primitives: BpmnPrimitive[];
  caption: BpmnCaption;
  typeCaption: BpmnCaption;
  typeLabel: string;
  ink: string;
  status?: StructreeStatusAppearance;
}

type GraphicType = StructreeTypeIdentity & Partial<Pick<NodeType, "color" | "fill">>;
type Attributes = BpmnPrimitive["attrs"];
const nativeSystems = new Set(["structree", "dot-local"]);

/** A profile name alone is insufficient: legacy Structree uses some of the same IDs. */
export function structreeKind(
  type: StructreeTypeIdentity,
  fallbackSystemId?: string,
): StructreeKind | undefined {
  const system = type.systemId ?? fallbackSystemId;
  if (system !== undefined && !nativeSystems.has(system)) return;
  const source = type.sourceKind === "dot-local";
  const canonical = system === "structree" && /^([2-9]|[1-9]\d+)\./.test(type.systemVersion ?? "");
  if (!source && !canonical) return;
  let id = type.localTypeId ?? type.id;
  if (!id) return;
  const separator = id.indexOf(":");
  if (separator >= 0) {
    if (!nativeSystems.has(id.slice(0, separator))) return;
    id = id.slice(separator + 1);
  }
  return Object.hasOwn(STRUCTREE_TYPES, id) ? (id as StructreeKind) : undefined;
}

export function structreeTypeStyle(
  type: StructreeTypeIdentity,
  fallbackSystemId?: string,
): Pick<NodeType, "shape" | "color" | "fill" | "icon"> | undefined {
  const kind = structreeKind(type, fallbackSystemId);
  if (!kind) return;
  const definition = STRUCTREE_TYPES[kind];
  const family = STRUCTREE_FAMILIES[definition.family];
  return { shape: definition.shape, color: family.color, fill: family.fill, icon: definition.icon };
}

/** Native projection supplies only authored lifecycle values, never a result inferred from links. */
export function structreeStatus(
  type: StructreeTypeIdentity,
  properties: Readonly<Properties>,
): string | undefined {
  if (!structreeKind(type)) return;
  const value = properties.structreeStatus ?? properties.status;
  return typeof value === "string" && value.trim() ? value : undefined;
}

const finite = (value: number | undefined, fallback = 0): number =>
  value !== undefined && Number.isFinite(value) ? value : fallback;
const clamp = (value: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, value));
const primitive = (
  tag: BpmnPrimitive["tag"],
  part: string,
  attrs: Attributes,
  outline = false,
): BpmnPrimitive => ({ tag, part, attrs, outline });

/** Resolve readable ink for explicit custom fills without changing the user's chosen fill. */
function luminance(color: string): number | undefined {
  let rgb: number[] | undefined;
  let alpha = 1;
  const hex = /^#([\da-f]{3}|[\da-f]{4}|[\da-f]{6}|[\da-f]{8})$/i.exec(color.trim())?.[1];
  if (hex) {
    rgb =
      hex.length <= 4
        ? Array.from(hex.slice(0, 3), (value) => Number.parseInt(value + value, 16))
        : [0, 2, 4].map((index) => Number.parseInt(hex.slice(index, index + 2), 16));
    if (hex.length === 4) alpha = Number.parseInt(hex[3]! + hex[3]!, 16) / 255;
    else if (hex.length === 8) alpha = Number.parseInt(hex.slice(6), 16) / 255;
  } else {
    const match =
      /^rgba?\(\s*([\d.]+)(%)?[,\s]+([\d.]+)(%)?[,\s]+([\d.]+)(%)?(?:\s*[,/]\s*([\d.]+)(%)?)?\s*\)$/i.exec(
        color.trim(),
      );
    if (match) {
      rgb = [1, 3, 5].map((index) => Number(match[index]) * (match[index + 1] ? 2.55 : 1));
      if (match[7] !== undefined) alpha = Number(match[7]) / (match[8] ? 100 : 1);
    } else if (color.trim().toLowerCase() === "transparent") {
      rgb = [0, 0, 0];
      alpha = 0;
    } else if (color.trim().toLowerCase() === "black") rgb = [0, 0, 0];
    else if (color.trim().toLowerCase() === "white") rgb = [255, 255, 255];
  }
  if (!rgb) return;
  // Native canvas and exported document surfaces are light. Transparent fills
  // must be measured after compositing, rather than treating invisible black as dark.
  alpha = clamp(alpha, 0, 1);
  const channels = rgb.map((value) => {
    const channel = clamp(value / 255, 0, 1) * alpha + 1 - alpha;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0]! + 0.7152 * channels[1]! + 0.0722 * channels[2]!;
}

function contrast(a: number, b: number): number {
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

function inkFor(fill: string): string {
  return nodeInk(fill);
}

function glyph(kind: StructreeKind): BpmnPrimitive[] {
  const path = (name: string, d: string) => primitive("path", `mark-${name}`, { d });
  const rect = (name: string, x: number, y: number, width: number, height: number, rx = 0) =>
    primitive("rect", `mark-${name}`, { x, y, width, height, rx });
  switch (kind) {
    case "project":
      return [path("folder", "M -9,-6 H -3 L -1,-3 H 9 V 7 H -9 Z")];
    case "project_goal":
      return [
        primitive("circle", "mark-target-outer", { cx: 0, cy: 0, r: 8 }),
        primitive("circle", "mark-target-inner", { cx: 0, cy: 0, r: 3 }),
      ];
    case "prr":
      return [
        rect("requirement-page", -7, -9, 14, 18, 1),
        path("requirement-lines", "M -4,-4 H 4 M -4,0 H 4 M -4,4 H 2"),
      ];
    case "feature":
      return [
        path("layers", "M -9,-5 L 0,-9 L 9,-5 L 0,-1 Z M -9,0 L 0,4 L 9,0 M -9,5 L 0,9 L 9,5"),
      ];
    case "scenario":
      return [
        path("steps-connectors", "M -5,0 H -2 M 2,0 H 5"),
        rect("step-1", -9, -2, 4, 4, 0.5),
        rect("step-2", -2, -2, 4, 4, 0.5),
        rect("step-3", 5, -2, 4, 4, 0.5),
      ];
    case "scenario_acceptance_criteria":
      return [
        path("criteria-lines", "M -3,-6 H 8 M -3,0 H 8 M -3,6 H 8"),
        ...[-6, 0, 6].map((y, index) => rect(`criterion-${index + 1}`, -9, y - 1.5, 3, 3, 0.5)),
      ];
    case "adr":
      return [
        path(
          "adr",
          "M -13,6 L -10,-6 L -7,6 M -12,2 H -8 M -4,-6 V 6 H -2 Q 3,6 3,0 Q 3,-6 -2,-6 Z M 6,6 V -6 H 9 Q 13,-6 13,-2 Q 13,1 6,1 M 9,1 L 13,6",
        ),
      ];
    case "contract":
      return [path("contract", "M -9,-7 H 9 M -9,-2 H 5 M -9,4 C -6,0 -4,8 -1,4 S 4,1 6,4 H 9")];
    case "interface":
      return [
        path("connector", "M -8,-7 V 7 M -8,-4 H -2 M -8,4 H -2 M 4,0 H 9"),
        rect("connector-body", -2, -7, 6, 14, 1),
      ];
    case "entity":
      return [
        rect("attributes", -9, -8, 18, 16, 0.5),
        path("attribute-rows", "M -9,-3 H 9 M -9,2 H 9 M -3,-3 V 8"),
      ];
    case "experiment":
      return [
        path(
          "flask",
          "M -5,-9 H 5 M -3,-9 V -3 L -8,6 Q -9,9 -6,9 H 6 Q 9,9 8,6 L 3,-3 V -9 M -5,3 H 5",
        ),
      ];
    case "experiment_run":
      return [
        rect("run-report", -7, -9, 14, 18, 1),
        path("run-report-header", "M -3,-5 H 3 M -3,0 H 3 M -3,5 H 3"),
        path("run-report-records", "M -5,0 H -4.5 M -5,5 H -4.5"),
      ];
    case "unit_test":
      return [path("test-u", "M -6,-7 V 2 Q -6,8 0,8 Q 6,8 6,2 V -7")];
    case "scenario_test":
      return [path("test-s", "M 6,-5 C 3,-10 -7,-8 -6,-2 C -5,2 6,0 6,5 C 6,10 -3,10 -6,6")];
    case "acceptance_test":
      return [path("test-a", "M -7,8 L 0,-8 L 7,8 M -4,2 H 4")];
  }
}

function placeGlyph(
  kind: StructreeKind,
  x: number,
  y: number,
  size: number,
  color: string,
): BpmnPrimitive[] {
  const scale = size / (kind === "adr" ? 27 : 20);
  return glyph(kind).map((mark) => ({
    ...mark,
    attrs: {
      fill: "none",
      stroke: color,
      "stroke-width": 1.65,
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
      ...mark.attrs,
      transform: `translate(${x} ${y}) scale(${scale})`,
    },
  }));
}

function labelRows(label: string, width: number, fontSize: number): number {
  const limit = Math.max(2, Math.floor(width / (fontSize * 0.59)));
  let remaining = Array.from(label);
  let rows = 1;
  while (remaining.length > limit) {
    const space = remaining.slice(0, limit + 1).lastIndexOf(" ");
    const split = space > 0 ? space : limit;
    remaining = Array.from(remaining.slice(split).join("").trimStart());
    rows += 1;
  }
  return rows;
}

function caption(x: number, y: number, width: number, rows: number, fontSize: number): BpmnCaption {
  return {
    placement: "header",
    x,
    y,
    width: Math.max(0.1, width),
    rows,
    fontSize,
    anchor: "start",
  };
}

/** Shared native Structree geometry for canvas, thumbnails, palette and SVG export. */
export function structreeAppearance(
  type: GraphicType,
  width: number,
  height: number,
  options: StructreeAppearanceOptions = {},
): StructreeAppearance | undefined {
  const kind = structreeKind(type);
  if (!kind || !Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0)
    return;
  const definition = STRUCTREE_TYPES[kind];
  const family = STRUCTREE_FAMILIES[definition.family];
  const color = type.color ?? family.color;
  const fill = type.fill ?? family.fill;
  const ink = inkFor(fill);
  const fillLuminance = luminance(fill);
  const borderLuminance = luminance(color);
  const markInk =
    fillLuminance !== undefined &&
    borderLuminance !== undefined &&
    contrast(fillLuminance, borderLuminance) < 3
      ? ink
      : color;
  const shell = { fill, stroke: color, "stroke-width": 1.65, "stroke-linejoin": "round" };
  const outline = (tag: BpmnPrimitive["tag"], part: string, attrs: Attributes) =>
    primitive(tag, part, { ...shell, ...attrs }, true);
  const detail = (part: string, d: string) =>
    primitive("path", part, { d, fill: "none", stroke: color, "stroke-width": 1.2 });
  const cut = Math.min(16, width * 0.08, height * 0.24);
  const wave = Math.min(7, height * 0.12);
  const tabHeight = Math.min(9, height * 0.16);
  const primitives: BpmnPrimitive[] = [];
  switch (definition.shape) {
    case "group": {
      const tab = Math.min(52, width * 0.35);
      primitives.push(
        outline("path", "project-folder", {
          d: `M 0,0 H ${tab} L ${tab + Math.min(8, width * 0.08)},${tabHeight} H ${width} V ${height} H 0 Z`,
        }),
      );
      break;
    }
    case "ellipse":
      primitives.push(
        outline("ellipse", "goal-ellipse", {
          cx: width / 2,
          cy: height / 2,
          rx: width / 2,
          ry: height / 2,
        }),
      );
      break;
    case "document":
      primitives.push(
        outline("path", "record-document", {
          d: `M 0,0 H ${width} V ${height - wave} C ${width * 0.66},${height - wave * 2} ${width * 0.38},${height} 0,${height - wave} Z`,
        }),
      );
      break;
    case "component": {
      const inset = Math.min(5, width * 0.1);
      const tabWidth = Math.min(11, width * 0.22);
      const tabSize = Math.min(8, height * 0.16);
      primitives.push(
        outline("rect", "interface-body", {
          x: inset,
          y: 0,
          width: width - inset,
          height,
          rx: Math.min(2, height / 6),
        }),
      );
      primitives.push(
        ...[0.3, 0.62].map((ratio, index) =>
          outline("rect", `interface-tab-${index + 1}`, {
            x: 0,
            y: height * ratio,
            width: tabWidth,
            height: tabSize,
            rx: Math.min(1, height / 12),
          }),
        ),
      );
      break;
    }
    case "hexagon":
      primitives.push(
        outline("polygon", "verification-experiment-hexagon", {
          points: `${cut},0 ${width - cut},0 ${width},${height / 2} ${width - cut},${height} ${cut},${height} 0,${height / 2}`,
        }),
      );
      break;
    default:
      primitives.push(
        outline("rect", `${kind}-body`, {
          x: 0,
          y: 0,
          width,
          height,
          rx: definition.shape === "rounded" ? Math.min(9, width / 8, height / 5) : 0,
        }),
      );
  }
  if (kind === "scenario") {
    const x = Math.min(7, width * 0.08);
    primitives.push(detail("scenario-leading-rule", `M ${x},${height * 0.12} V ${height * 0.88}`));
  }
  const base = {
    kind,
    family: definition.family,
    shape: definition.shape,
    typeLabel: definition.label,
    ink,
  };
  if (options.compact) {
    if (kind === "contract" || kind === "entity")
      primitives.push(detail(`${kind}-header`, `M 0,${height * 0.28} H ${width}`));
    const centerY =
      definition.shape === "group"
        ? height * 0.58
        : kind === "contract" || kind === "entity"
          ? height * 0.61
          : height / 2;
    primitives.push(
      ...placeGlyph(kind, width / 2, centerY, Math.min(width * 0.55, height * 0.65), markInk),
    );
    return {
      ...base,
      primitives,
      caption: caption(2, height / 2, width - 4, 1, Math.min(12, height * 0.3)),
      typeCaption: caption(2, height * 0.8, width - 4, 1, Math.min(10, height * 0.2)),
    };
  }

  const horizontal = Math.min(9, width * 0.07);
  const left =
    definition.shape === "ellipse"
      ? width * 0.14
      : definition.shape === "hexagon"
        ? cut + horizontal * 0.55
        : definition.shape === "component"
          ? Math.min(14, width * 0.15)
          : kind === "scenario"
            ? horizontal + Math.min(6, width * 0.06)
            : horizontal;
  const right =
    definition.shape === "ellipse"
      ? width * 0.14
      : definition.shape === "hexagon"
        ? cut + horizontal * 0.55
        : horizontal;
  const top =
    definition.shape === "ellipse"
      ? height * 0.18
      : definition.shape === "group"
        ? tabHeight + Math.min(5, height * 0.06)
        : Math.min(6, height * 0.08);
  const bottom =
    definition.shape === "ellipse"
      ? height * 0.18
      : definition.shape === "document"
        ? wave * 1.5 + Math.min(3, height * 0.04)
        : Math.min(6, height * 0.08);
  const reservedRight = clamp(
    finite(options.reservedRight),
    0,
    Math.max(0, width - left - right - 12),
  );
  const reservedBottom = clamp(
    finite(options.reservedBottom),
    0,
    Math.max(0, height - top - bottom - 12),
  );
  const safeWidth = Math.max(0.1, width - left - right - reservedRight);
  const availableHeight = Math.max(
    0.1,
    Math.min(
      height - top - bottom - reservedBottom,
      options.headerHeight === undefined ? Infinity : Math.max(0.1, finite(options.headerHeight)),
    ),
  );
  const glyphSize = Math.min(18, safeWidth * 0.2, availableHeight * 0.5);
  const narrow = safeWidth < 110;
  const leading = Math.min(glyphSize + Math.min(7, safeWidth * 0.06), safeWidth * 0.27);
  const titleX = left + leading;
  const titleWidth = Math.max(0.1, safeWidth - leading);
  const typeX = narrow ? left : titleX;
  const typeWidth = narrow ? safeWidth : titleWidth;
  const statusLabel =
    typeof options.status === "string"
      ? options.status.trim().replace(/[_-]+/g, " ").replace(/\s+/g, " ")
      : "";
  const showStatus = statusLabel && availableHeight >= 25 && safeWidth >= 25;
  const statusHeight = showStatus ? Math.min(17, Math.max(11, availableHeight * 0.24)) : 0;
  const statusGap = showStatus ? Math.min(4, availableHeight * 0.06) : 0;
  const textHeight = Math.max(0.1, availableHeight - statusHeight - statusGap);
  let titleFont = Math.min(12, textHeight * 0.4);
  let typeFont = Math.min(10, textHeight * 0.33);
  // Browser text bounds extend below the title baseline and above the type's
  // nominal em box. Reserve those extents plus visible clearance, including
  // when constrained saved bounds require smaller text.
  const tight = options.tightHeader && options.headerHeight !== undefined;
  const hasDivider = kind === "contract" || kind === "entity";
  const clearance = tight ? Math.min(1, textHeight * 0.02) : Math.min(2, textHeight * 0.04);
  const captionGap = () => {
    const minimum =
      tight && !hasDivider
        ? titleFont * 0.3 + typeFont * 0.1 + clearance
        : titleFont * 0.35 + typeFont * 0.15 + clearance;
    return tight
      ? packedCaptionGap(
          minimum,
          typeFont,
          textHeight - lineHeight(titleFont, titleRows) - lineHeight(typeFont, typeRows),
        )
      : minimum;
  };
  // Keep the second title row whenever its measured block fits; document waves
  // and folder tabs reduce height without necessarily requiring a one-line title.
  let titleRows = tight ? packedTitleRows(options.title ?? "", titleWidth, titleFont, 2) : 2;
  let typeRows = labelRows(definition.label, typeWidth, typeFont);
  const lineHeight = (font: number, rows: number) => font + (rows - 1) * (font + 2);
  let gap = captionGap();
  let blockHeight = lineHeight(titleFont, titleRows) + gap + lineHeight(typeFont, typeRows);
  if (blockHeight > textHeight && titleRows > 1) {
    titleRows = 1;
    gap = captionGap();
    blockHeight = titleFont + gap + lineHeight(typeFont, typeRows);
  }
  for (let attempt = 0; blockHeight > textHeight && attempt < 48; attempt += 1) {
    titleFont *= 0.94;
    typeFont *= 0.94;
    typeRows = labelRows(definition.label, typeWidth, typeFont);
    gap = captionGap();
    blockHeight = titleFont + gap + lineHeight(typeFont, typeRows);
  }
  const slack = Math.max(0, textHeight - blockHeight);
  const titleTop = top + (tight ? 0 : slack / 2);
  const titleCaption = caption(titleX, titleTop + titleFont, titleWidth, titleRows, titleFont);
  const typeCaption = caption(
    typeX,
    titleTop + lineHeight(titleFont, titleRows) + gap + typeFont,
    typeWidth,
    typeRows,
    typeFont,
  );
  // Narrow type captions span the glyph column, so their first row limits its height.
  const markBand = tight && narrow ? lineHeight(titleFont, titleRows) + gap : textHeight;
  const markSize = tight && narrow ? Math.min(glyphSize, markBand) : glyphSize;
  const markY = clamp(
    titleTop + titleFont * 0.45,
    top + markSize / 2,
    top + markBand - markSize / 2,
  );
  primitives.push(...placeGlyph(kind, left + glyphSize / 2, markY, markSize, markInk));
  if (hasDivider) {
    const divider = typeCaption.y - typeFont - gap + titleFont * 0.35 + clearance / 2;
    primitives.push(
      detail(`${kind}-header`, `M ${left},${divider} H ${width - right - reservedRight}`),
    );
  }
  let status: StructreeStatusAppearance | undefined;
  if (showStatus) {
    const fontSize = Math.min(9, statusHeight - 4);
    const label = statusLabel[0]!.toUpperCase() + statusLabel.slice(1);
    const chipWidth = Math.min(
      safeWidth,
      Math.max(26, Math.ceil(Array.from(label).length * fontSize * 0.59) + 13),
    );
    const chipSlack = tight ? Math.max(0, slack - Math.max(0, typeFont * 0.3 + 1 - statusGap)) : 0;
    const chipY =
      options.headerHeight === undefined
        ? height - bottom - reservedBottom - statusHeight
        : top + availableHeight - statusHeight - chipSlack;
    const dark = ink === STRUCTREE_LIGHT_INK;
    const statusInk = dark ? STRUCTREE_LIGHT_INK : "#334155";
    status = {
      label,
      ink: statusInk,
      caption: caption(
        left + 6,
        chipY + (statusHeight + fontSize) / 2 - 1,
        Math.max(0.1, chipWidth - 12),
        1,
        fontSize,
      ),
      primitives: [
        primitive("rect", "status-chip", {
          x: left,
          y: chipY,
          width: chipWidth,
          height: statusHeight,
          rx: Math.min(5, statusHeight / 3),
          fill: dark ? "#1F2937" : "#FFFFFF",
          stroke: dark ? "#64748B" : "#94A3B8",
          "stroke-width": 0.85,
        }),
      ],
    };
  }
  return { ...base, primitives, caption: titleCaption, typeCaption, ...(status ? { status } : {}) };
}
