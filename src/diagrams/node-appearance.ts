import { archimateGlyph, archimateKind, archimateTypeStyle } from "./archimate-notation.js";
import type { BpmnPrimitive } from "./bpmn-appearance.js";
import type { NodeType, Properties } from "./contracts.js";
import { nodeBodyPrimitives } from "./node-body.js";
import { defaultNodeGlyph, nodeGlyph } from "./node-glyph.js";
import {
  type NodeAppearance,
  type NodeAppearanceOptions,
  nodeColors,
  nodeContentLayout,
} from "./node-style.js";
import { safeAuthoredLabels, safeGlyph, safeKind, safeTypeStyle } from "./safe-notation.js";
import { structreeAppearance, structreeStatus } from "./structree-appearance.js";

/** The canvas, palette, thumbnails and exported SVG consume this same geometry. */
export function nodeAppearance(
  type: NodeType,
  width: number,
  height: number,
  properties: Readonly<Properties> = {},
  options: NodeAppearanceOptions = {},
): NodeAppearance | undefined {
  if (![width, height].every(Number.isFinite) || width <= 0 || height <= 0) return;
  if (type.special === "annotation") return;
  const status =
    options.status ?? (typeof properties.status === "string" ? properties.status : undefined);
  const native = structreeAppearance(type, width, height, {
    ...options,
    status: structreeStatus(type, properties) ?? status,
  });
  if (native) return { notation: "structree", ...native };
  const fallback = options.fallbackSystemId;
  // A projected native source retains its stored (possibly dot-local-qualified)
  // ID. Its decoded display hint and mapped local type establish notation only;
  // source ownership and persistence identity are never replaced.
  const safeIdentity =
    type.sourceKind === "dot-local" &&
    type.systemId === "safe" &&
    properties.safeModeledType === type.localTypeId
      ? { systemId: type.systemId, localTypeId: type.localTypeId }
      : type;
  const safe = safeKind(safeIdentity, fallback),
    archimate = archimateKind(type, fallback);
  const defaults = safe
    ? safeTypeStyle(safeIdentity, fallback)
    : archimate
      ? archimateTypeStyle(type, fallback)
      : undefined;
  const notation = safe ? "safe" : archimate ? "archimate" : "general";
  const shape = type.special === "view" ? "rounded" : (type.shape ?? defaults?.shape ?? "rounded");
  const colors = nodeColors(
    {
      ...type,
      fill:
        type.fill ??
        (type.junction === "and" ? type.color : type.junction === "or" ? "#FFFFFF" : undefined),
    },
    defaults?.fill ? { color: defaults.color, fill: defaults.fill } : undefined,
  );
  const typeLabel = type.label || defaults?.typeLabel || "";
  const qualifications = (
    safe ? safeAuthoredLabels(safeIdentity, properties, fallback) : []
  ).filter((value) => !(value === "AI-Native" && /^AI-Native\b/.test(typeLabel)));
  const label = qualifications.length ? `${typeLabel} · ${qualifications.join(" · ")}` : typeLabel;
  const body = nodeBodyPrimitives({ ...type, ...colors, shape }, width, height).map(
    ({ tag, attributes }, index): BpmnPrimitive => {
      const outline = attributes["data-preview-shell"] !== undefined;
      const attrs = Object.fromEntries(
        Object.entries(attributes).filter(
          (entry): entry is [string, string | number] => entry[1] !== undefined,
        ),
      );
      // Native SAFe containers share the approved solid folder treatment. ArchiMate
      // Grouping uses its own white dashed rectangular notation.
      if (safe && shape === "group") delete attrs["stroke-dasharray"];
      if (archimate === "grouping" && outline) attrs["stroke-dasharray"] = "5 3";
      return { tag, part: outline ? "body" : `detail-${index}`, outline, attrs };
    },
  );
  const junction = shape === "junction";
  const icon =
    type.icon ??
    defaults?.icon ??
    (type.special === "view" ? "view" : defaultNodeGlyph(type, fallback));
  const layout = nodeContentLayout(
    { shape, color: colors.color, fill: colors.fill, typeLabel: junction ? "" : label },
    width,
    height,
    { ...options, status: junction ? undefined : status },
    junction || icon === "" ? "none" : archimate ? "top-right" : "leading",
  );
  const glyph =
    junction || !layout.glyph.size
      ? []
      : safe && icon === defaults?.icon
        ? safeGlyph(safe, layout.glyph)
        : archimate && icon === archimate
          ? archimateGlyph(archimate, {
              ...layout.glyph,
              instanceId: options.instanceId ?? `node-${type.id}`,
            })
          : nodeGlyph(icon, layout.glyph);
  return {
    notation,
    kind: safe ?? archimate ?? type.localTypeId ?? type.id,
    family: defaults?.family,
    shape,
    primitives: [...body, ...glyph],
    caption: junction ? { ...layout.caption, rows: 0 } : layout.caption,
    typeCaption: layout.typeCaption,
    typeLabel: layout.typeLabel,
    ink: layout.ink,
    status: layout.status,
  };
}
