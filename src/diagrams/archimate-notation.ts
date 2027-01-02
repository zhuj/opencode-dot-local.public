import {
  ARCHIMATE_GLYPHS,
  ARCHIMATE_TYPES,
  type ArchimateTypeDefinition,
} from "./archimate-glyphs.js";
import type { BpmnPrimitive } from "./bpmn-appearance.js";
import type { NodeShape, NodeType } from "./contracts.js";

export interface ArchimateTypeIdentity {
  id?: string;
  systemId?: string;
  localTypeId?: string;
  systemVersion?: string;
}

export type ArchimateKind = keyof typeof ARCHIMATE_TYPES;
export type ArchimateFamily = ArchimateTypeDefinition["family"];
type GraphicType = ArchimateTypeIdentity &
  Partial<Pick<NodeType, "shape" | "color" | "fill" | "icon">>;

export const ARCHIMATE_FAMILIES = Object.freeze({
  Common: Object.freeze({ fill: "#EEEAE2", color: "#706858" }),
  Business: Object.freeze({ fill: "#FFF7D6", color: "#8B742C" }),
  Application: Object.freeze({ fill: "#DDF5F5", color: "#2D7880" }),
  Technology: Object.freeze({ fill: "#E0F1DA", color: "#527745" }),
  Strategy: Object.freeze({ fill: "#F5E6C8", color: "#8B6D3D" }),
  Motivation: Object.freeze({ fill: "#E7E7FA", color: "#6B61A0" }),
  "Implementation and Migration": Object.freeze({ fill: "#FBE5E5", color: "#9A5F63" }),
});

/** Common names such as Process or Service never establish notation ownership. */
export function archimateKind(
  type: ArchimateTypeIdentity,
  fallbackSystemId?: string,
): ArchimateKind | undefined {
  const system = type.systemId ?? fallbackSystemId;
  if (system !== undefined && system !== "archimate4") return;
  if (type.systemVersion !== undefined && !/^4\./.test(type.systemVersion)) return;
  let identified = system === "archimate4";
  for (const value of [type.id, type.localTypeId]) {
    const separator = value?.indexOf(":") ?? -1;
    if (separator < 0) continue;
    if (value!.slice(0, separator) !== "archimate4") return;
    identified = true;
  }
  if (!identified) return;
  const local = type.localTypeId ?? type.id;
  if (!local) return;
  const id = local.startsWith("archimate4:") ? local.slice("archimate4:".length) : local;
  return Object.hasOwn(ARCHIMATE_TYPES, id) ? (id as ArchimateKind) : undefined;
}

export interface ArchimateTypeStyle {
  shape: NodeShape;
  color: string;
  fill: string;
  icon?: string;
  family: ArchimateFamily;
  typeLabel: string;
}

/** Defaults describe the notation; an authored visual override remains authoritative. */
export function archimateTypeStyle(
  type: GraphicType,
  fallbackSystemId?: string,
): ArchimateTypeStyle | undefined {
  const kind = archimateKind(type, fallbackSystemId);
  if (!kind) return;
  const definition: ArchimateTypeDefinition = ARCHIMATE_TYPES[kind];
  const junction = definition.family === "Junctions";
  const family = junction
    ? { color: "#000000", fill: kind === "andJunction" ? "#000000" : "#FFFFFF" }
    : ARCHIMATE_FAMILIES[definition.family as keyof typeof ARCHIMATE_FAMILIES];
  const icon = type.icon ?? (junction ? undefined : kind);
  return {
    shape: type.shape ?? definition.shape,
    color: type.color ?? family.color,
    fill: type.fill ?? (kind === "grouping" ? "#FFFFFF" : family.fill),
    ...(icon !== undefined ? { icon } : {}),
    family: definition.family,
    typeLabel: definition.label,
  };
}

export interface ArchimateGlyphOptions {
  /** Glyph center in the caller's coordinate space. */
  x: number;
  y: number;
  size: number;
  color: string;
  /** Unique within the rendered document, including its preview/palette surface. */
  instanceId: string;
}

function namespace(instanceId: string, kind: ArchimateKind): string {
  // Encoding every code point avoids collisions such as "a:b" versus "a-b".
  return `archimate-${kind}-${Array.from(instanceId, (character) => character.codePointAt(0)!.toString(16)).join("-")}`;
}

/** Typed, pinned source primitives only: no raw SVG parsing or remote image loads. */
export function archimateGlyph(
  kind: ArchimateKind,
  options: ArchimateGlyphOptions,
): BpmnPrimitive[] {
  if (
    ![options.x, options.y, options.size].every(Number.isFinite) ||
    options.size <= 0 ||
    typeof options.instanceId !== "string" ||
    !options.instanceId
  )
    return [];
  const definition: ArchimateTypeDefinition | undefined = ARCHIMATE_TYPES[kind];
  const source = definition?.glyph ? ARCHIMATE_GLYPHS[definition.glyph] : undefined;
  if (!source) return [];
  const prefix = namespace(options.instanceId, kind);
  const copy = (primitive: BpmnPrimitive, inMask = false): BpmnPrimitive => {
    const mask = inMask || primitive.tag === "mask";
    const attrs: BpmnPrimitive["attrs"] = {};
    for (const [attribute, value] of Object.entries(primitive.attrs)) {
      if (attribute === "id") attrs.id = `${prefix}-${value}`;
      else if (attribute === "mask" && typeof value === "string")
        attrs.mask = value.replace(
          /url\(#([A-Za-z_][\w.-]*)\)/g,
          (_, id: string) => `url(#${prefix}-${id})`,
        );
      else if (
        !mask &&
        (attribute === "fill" || attribute === "stroke") &&
        (value === "#333333" || value === "#000000" || value === "black")
      )
        attrs[attribute] = options.color;
      else attrs[attribute] = value;
    }
    return {
      tag: primitive.tag,
      part: primitive.part,
      outline: false,
      attrs,
      ...(primitive.children
        ? { children: primitive.children.map((child) => copy(child, mask)) }
        : {}),
    };
  };
  return [
    {
      tag: "svg",
      part: `archimate-glyph-${kind}`,
      outline: false,
      attrs: {
        x: options.x - options.size / 2,
        y: options.y - options.size / 2,
        width: options.size,
        height: options.size,
        viewBox: source.viewBox,
        preserveAspectRatio: "xMidYMid meet",
        color: options.color,
        fill: options.color,
        stroke: "none",
        "pointer-events": "none",
        "aria-hidden": "true",
        "data-archimate-glyph": kind,
      },
      children: source.children.map((primitive) => copy(primitive)),
    },
  ];
}
