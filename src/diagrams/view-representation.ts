import type {
  DiagramDisplayOptions,
  EdgeType,
  Entity,
  NodeType,
  PresentationMode,
  Relationship,
  ViewRepresentation,
} from "./contracts.js";
import { safeUnifiedProfile } from "./packs/safe-unified.js";
import { planningTypeStyle, taskKindStyle } from "./planning-notation.js";
import { structreeKind } from "./structree-appearance.js";

const safeNodes = new Map(safeUnifiedProfile.nodeTypes.map((type) => [type.id, type]));
const safeEdges = new Map(safeUnifiedProfile.edgeTypes.map((type) => [type.id, type]));
const nodeAppearances = new WeakMap<NodeType, Map<string, NodeType>>();
const edgeAppearances = new WeakMap<EdgeType, Map<string, EdgeType>>();

export function presentationMode(display: DiagramDisplayOptions = {}): PresentationMode {
  return display.mode ?? "subsystem";
}

export function viewRepresentation(display: DiagramDisplayOptions = {}): ViewRepresentation {
  return presentationMode(display) === "subsystem" ? "presentation" : "structree";
}

const nativeSafe = (type: NodeType | EdgeType): boolean =>
  type.sourceKind === "dot-local" && /^(?:rel-)?safe_/.test(type.localTypeId ?? type.id);

/** Appearance only: IDs, property definitions, slots and write ownership are retained. */
export function nodeTypeForView(
  type: NodeType,
  display: DiagramDisplayOptions = {},
  entity?: Pick<Entity, "properties">,
): NodeType {
  if (type.special) return type;
  // Native Structree records keep their type notation in both subsystem and
  // source/slot presentations. Other vocabularies still use generic source cards.
  if (structreeKind(type)) return type;
  const representation = viewRepresentation(display);
  const task =
    representation === "presentation" ? taskKindStyle(type, entity?.properties) : undefined;
  if (task) {
    const key = `task:${task.kind}`;
    let cache = nodeAppearances.get(type);
    if (!cache) {
      cache = new Map();
      nodeAppearances.set(type, cache);
    }
    const previous = cache.get(key);
    if (previous) return previous;
    const defaults = planningTypeStyle(type)!;
    const appearance: NodeType = {
      ...type,
      label: task.typeLabel,
      shape: type.shape === undefined || type.shape === defaults.shape ? task.shape : type.shape,
      color: type.color === undefined || type.color === defaults.color ? task.color : type.color,
      fill: type.fill === undefined || type.fill === defaults.fill ? task.fill : type.fill,
      icon: type.icon === undefined || type.icon === defaults.icon ? task.icon : type.icon,
    };
    cache.set(key, appearance);
    return appearance;
  }
  const modeledId =
    nativeSafe(type) && typeof entity?.properties.safeModeledType === "string"
      ? entity.properties.safeModeledType
      : undefined;
  const modeled =
    representation === "presentation" && modeledId ? safeNodes.get(modeledId) : undefined;
  if (representation === "presentation" && !modeled) return type;
  const key = representation === "structree" ? "structree" : `safe:${modeledId}`;
  let cache = nodeAppearances.get(type);
  if (!cache) {
    cache = new Map();
    nodeAppearances.set(type, cache);
  }
  const previous = cache.get(key);
  if (previous) return previous;
  const appearance: NodeType = modeled
    ? {
        ...type,
        label: modeled.label,
        shape: modeled.shape,
        color: modeled.color,
        fill: modeled.fill,
        icon: modeled.icon,
        systemId: "safe",
        systemLabel: "SAFe",
        localTypeId: modeled.id,
      }
    : {
        ...type,
        shape: "rounded",
        color: "#52637a",
        fill: "#f8fafc",
        icon: "object",
        junction: undefined,
        label:
          type.systemLabel && type.systemId !== "structree"
            ? `${type.systemLabel} · ${type.label}`
            : type.label,
        systemId: "structree",
        localTypeId: "source-object",
      };
  cache.set(key, appearance);
  return appearance;
}

/** Structree shows the stored reference direction; subsystem display may use a mapped inverse glyph. */
export function edgeTypeForView(
  type: EdgeType,
  display: DiagramDisplayOptions = {},
  relationship?: Pick<Relationship, "properties">,
): EdgeType {
  const representation = viewRepresentation(display);
  const modeledId =
    nativeSafe(type) && typeof relationship?.properties.safeModeledEdge === "string"
      ? relationship.properties.safeModeledEdge
      : undefined;
  const modeled =
    representation === "presentation" && modeledId ? safeEdges.get(modeledId) : undefined;
  if (representation === "presentation" && !modeled) return type;
  const reverse = !!modeled && relationship?.properties.safeModeledDirection === "reverse";
  const key = representation === "structree" ? "structree" : `safe:${modeledId}:${reverse}`;
  let cache = edgeAppearances.get(type);
  if (!cache) {
    cache = new Map();
    edgeAppearances.set(type, cache);
  }
  const previous = cache.get(key);
  if (previous) return previous;
  const appearance: EdgeType = modeled
    ? {
        ...type,
        label: modeled.label,
        color: modeled.color,
        lineStyle: modeled.lineStyle,
        sourceMarker: reverse
          ? (modeled.targetMarker ?? "open-arrow")
          : (modeled.sourceMarker ?? "none"),
        targetMarker: reverse
          ? (modeled.sourceMarker ?? "none")
          : (modeled.targetMarker ?? "open-arrow"),
        systemId: "safe",
        systemLabel: "SAFe",
        localTypeId: modeled.id,
      }
    : {
        ...type,
        color: "#64748b",
        lineStyle: "solid",
        sourceMarker: "none",
        targetMarker:
          type.universalKind === "relates" || type.universalKind === "is-the-same"
            ? "none"
            : "open-arrow",
        systemId: "structree",
        localTypeId: "source-reference",
      };
  cache.set(key, appearance);
  return appearance;
}
