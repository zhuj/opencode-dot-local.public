import type {
  EdgeType,
  LayoutEdgeRole,
  NodeLayoutHint,
  NodeType,
  Profile,
  ViewLayoutSettings,
} from "./contracts.js";
import { activeDotLocalDefinitions } from "./dot-local/catalog.js";

export interface SchematicEdgeRole {
  role: LayoutEdgeRole;
  direction: "forward" | "reverse";
}
export interface SchematicBand {
  id: string;
  order: number;
  annotation?: boolean;
}

const nativeRelations = new Map(
  activeDotLocalDefinitions.flatMap((definition) =>
    definition.relations.map((relation) => [relation.edgeId, relation] as const),
  ),
);
const localId = (type: { id: string; localTypeId?: string }) =>
  type.localTypeId ?? type.id.split(":").at(-1)!;

/** Only relationships with ownership/decomposition semantics constrain hierarchy. */
export function schematicEdgeRole(
  profile: Profile,
  type: EdgeType,
  overrides?: ViewLayoutSettings["edgeRoles"],
): SchematicEdgeRole {
  const override = overrides?.[type.id];
  if (override) return { role: override.role, direction: override.direction ?? "forward" };
  if (type.universalKind)
    return {
      role:
        type.universalKind === "annotates"
          ? "annotation"
          : type.universalKind === "depends-on"
            ? "dependency"
            : "association",
      direction: "forward",
    };
  const id = localId(type);
  const native = nativeRelations.get(id);
  if (
    native &&
    (type.sourceKind === "dot-local" ||
      ["structree", "memory", "progress", "dot-local"].includes(type.systemId ?? profile.id))
  ) {
    return {
      role:
        native.kind === "contains" || native.kind === "owns" || native.path === "parent"
          ? "hierarchy"
          : native.kind === "depends"
            ? "dependency"
            : native.kind === "justifies"
              ? "traceability"
              : "association",
      direction:
        native.kind === "contains" || native.kind === "owns" || native.path === "parent"
          ? "reverse"
          : "forward",
    };
  }
  if (
    profile.constraints.some(
      (constraint) => constraint.kind === "forest" && constraint.edgeTypes.includes(type.id),
    )
  )
    return { role: "hierarchy", direction: "forward" };
  const system = type.systemId ?? profile.id;
  if (
    ((system === "archimate" || system === "archimate4") &&
      (id === "composition" || id === "aggregation")) ||
    (system === "wbs" && id === "decomposition")
  )
    return { role: "hierarchy", direction: "forward" };
  if (["dependency", "depends-on", "dependsOn"].includes(id))
    return { role: "dependency", direction: "forward" };
  if (["realization", "implements", "covers", "traces-to"].includes(id))
    return { role: "traceability", direction: "forward" };
  return { role: "association", direction: "forward" };
}

// Native schema IDs are stable vocabulary, never inferred from an object's label.
const structreeBands: Record<string, [string, number]> = {
  project: ["Intent", 0],
  project_goal: ["Goals", 10],
  prr: ["Requirements", 20],
  feature: ["Features", 30],
  scenario: ["Behavior", 40],
  scenario_acceptance_criteria: ["Acceptance", 50],
  experiment: ["Experiments", 55],
  experiment_run: ["Experiments", 55],
  adr: ["Decisions", 60],
  contract: ["Contracts", 70],
  interface: ["Interfaces", 80],
  entity: ["Domain", 90],
  unit_test: ["Verification", 110],
  scenario_test: ["Verification", 110],
  acceptance_test: ["Verification", 110],
};

export function schematicBand(
  profile: Profile,
  type: NodeType,
  hint?: NodeLayoutHint,
): SchematicBand {
  if (hint?.band?.trim()) return { id: hint.band.trim(), order: 100 };
  if (type.special === "annotation") return { id: "Annotations", order: 1000, annotation: true };
  const system = type.systemId ?? profile.id;
  const id = localId(type);
  const native = structreeBands[id];
  if (native && (system === "structree" || type.sourceKind === "dot-local"))
    return { id: `Structree · ${native[0]}`, order: native[1] };
  if (system === "progress") return { id: `${type.systemLabel ?? system} · Work`, order: 100 };
  return { id: [type.systemLabel ?? system, type.group].filter(Boolean).join(" · "), order: 100 };
}
