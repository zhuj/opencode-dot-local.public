import type { NotationVocabulary, PropertySpec } from "../../base/notation.ts";
import type {
  PlanningEntity,
  PlanningProfile,
  PlanningRowKind,
  PlanningTypeIdentity,
} from "./contracts.ts";

export const PLANNING_SYSTEM_ID = "planning";
export const PLANNING_NODE_KINDS = ["scope", "phase", "milestone", "syncpoint"] as const;
/** Internal link kinds. `precedes` is synthesized from native dependencies and
 * `requires` only classifies vestigial document edges (ignored by the builder);
 * neither is declared in the vocabulary edgeTypes anymore. */
export const PLANNING_EDGE_KINDS = [
  "contains",
  "schedules",
  "precedes",
  "requires",
  "relates",
] as const;
export type PlanningNodeKind = (typeof PLANNING_NODE_KINDS)[number];
export type PlanningEdgeKind = (typeof PLANNING_EDGE_KINDS)[number];
export const PLANNING_TASK_REFERENCE = "progress:work_item";
/** Native progress source type for each planning kind (dual-read alongside legacy diagram entities). */
export const PLANNING_SOURCE_TYPES: Readonly<Record<PlanningNodeKind, string>> = Object.freeze({
  scope: "planning_scope",
  phase: "planning_phase",
  milestone: "planning_milestone",
  syncpoint: "planning_sync_point",
});
export const PLANNING_NATIVE_REFERENCES: readonly string[] = Object.freeze(
  PLANNING_NODE_KINDS.map((kind) => `progress:${PLANNING_SOURCE_TYPES[kind]}`),
);
export function planningNativeKindForSourceType(sourceType: unknown): PlanningNodeKind | undefined {
  if (typeof sourceType !== "string") return undefined;
  return PLANNING_NODE_KINDS.find((kind) => PLANNING_SOURCE_TYPES[kind] === sourceType);
}
const nativeReference = (kind: PlanningNodeKind): string =>
  `progress:${PLANNING_SOURCE_TYPES[kind]}`;
const text = (label: string): PropertySpec => ({ type: "string", label });
const date = (label: string): PropertySpec => ({
  type: "string",
  label,
  description: "A real calendar date in YYYY-MM-DD form. Blank means unscheduled.",
});
const common = { description: text("Description"), owner: text("Planner / owner") };
const items = [
  "milestone",
  "syncpoint",
  PLANNING_TASK_REFERENCE,
  nativeReference("milestone"),
  nativeReference("syncpoint"),
];
const all = [...PLANNING_NODE_KINDS, PLANNING_TASK_REFERENCE, ...PLANNING_NATIVE_REFERENCES];

export const planningVocabulary: NotationVocabulary = {
  id: PLANNING_SYSTEM_ID,
  version: "1.0.0",
  label: "Planning",
  description:
    "Scopes, phases, milestones and synchronization points over canonical task sources. Gantt and graph views share identities and guarded edits.",
  nodeReferences: [PLANNING_TASK_REFERENCE, ...PLANNING_NATIVE_REFERENCES],
  nodeTypes: [
    {
      id: "scope",
      label: "Planning scope",
      properties: {
        ...common,
        horizonStart: date("Horizon start"),
        horizonFinish: date("Horizon finish"),
        statusDate: date("Status date"),
      },
    },
    { id: "phase", label: "Phase", properties: common },
    {
      id: "milestone",
      label: "Milestone",
      properties: {
        ...common,
        date: date("Milestone date"),
        state: {
          type: "enum",
          label: "State",
          options: ["pending", "reached"],
          default: "pending",
        },
        evidence: text("Completion evidence"),
      },
    },
    {
      id: "syncpoint",
      label: "Synchronization point",
      properties: {
        ...common,
        date: date("Target date"),
        policy: {
          type: "enum",
          label: "Readiness predicate",
          options: ["all", "any", "quorum"],
          default: "all",
        },
        quorum: { type: "number", label: "Required distinct inputs" },
      },
    },
  ],
  edgeTypes: [
    {
      id: "contains",
      label: "Contains",
      sources: ["scope", "phase", nativeReference("scope"), nativeReference("phase")],
      targets: ["phase", nativeReference("phase"), ...items],
      properties: { order: { type: "number", label: "Sibling order" } },
      description:
        "Planning grouping only. Task home project, queue and source parent are unchanged.",
    },
    {
      id: "schedules",
      label: "Schedules task",
      sources: ["scope", nativeReference("scope")],
      targets: [PLANNING_TASK_REFERENCE],
      maxIncoming: 1,
      properties: { startDate: date("Planned start"), finishDate: date("Planned finish") },
      description:
        "One canonical date window per task in this model, reusable by several scopes. Both dates are inclusive calendar days.",
    },
    {
      id: "relates",
      label: "Relates",
      sources: all,
      targets: all,
      description: "Informational planning relationship.",
    },
  ],
  constraints: [{ kind: "acyclic", edgeTypes: ["contains"] }],
};

export function planningNodeKind(
  type: PlanningTypeIdentity | undefined,
  fallback?: string,
): PlanningNodeKind | undefined {
  const kind = type?.localTypeId ?? type?.id;
  return type &&
    (type.systemId ?? fallback) === PLANNING_SYSTEM_ID &&
    PLANNING_NODE_KINDS.includes(kind as PlanningNodeKind)
    ? (kind as PlanningNodeKind)
    : undefined;
}
export function planningRelationshipKind(
  type: PlanningTypeIdentity | undefined,
  fallback?: string,
): PlanningEdgeKind | undefined {
  const kind = type?.localTypeId ?? type?.id;
  return type &&
    (type.systemId ?? fallback) === PLANNING_SYSTEM_ID &&
    PLANNING_EDGE_KINDS.includes(kind as PlanningEdgeKind)
    ? (kind as PlanningEdgeKind)
    : undefined;
}
export function planningKind(
  entity: PlanningEntity | undefined,
  profile: PlanningProfile,
): PlanningRowKind | undefined {
  if (!entity) return;
  const type = profile.nodeTypes.find((type) => type.id === entity.type);
  const kind = planningNodeKind(type, profile.id);
  if (kind) return kind;
  const nativeName = type?.localTypeId ?? type?.id;
  const nativeKind = PLANNING_NODE_KINDS.find(
    (candidate) => nativeName !== undefined && PLANNING_SOURCE_TYPES[candidate] === nativeName,
  );
  if (
    nativeKind &&
    type?.sourceKind === "dot-local" &&
    (type.systemId ?? profile.id) === "progress" &&
    entity.properties.sourceType === PLANNING_SOURCE_TYPES[nativeKind] &&
    typeof entity.properties.sourceId === "string" &&
    entity.properties.sourcePartial === false
  )
    return nativeKind;
  return type?.sourceKind === "dot-local" &&
    (type.systemId ?? profile.id) === "progress" &&
    (type.localTypeId ?? type.id) === "work_item" &&
    entity.properties.sourceType === "work_item" &&
    typeof entity.properties.sourceId === "string" &&
    typeof entity.properties.taskQueueId === "string" &&
    entity.properties.sourcePartial === false
    ? "task"
    : undefined;
}
export const planningNodeType = (profile: PlanningProfile, kind: PlanningNodeKind) =>
  profile.nodeTypes.find((type) => planningNodeKind(type, profile.id) === kind)?.id;
export const planningEdgeType = (profile: PlanningProfile, kind: PlanningEdgeKind) =>
  profile.edgeTypes.find((type) => planningRelationshipKind(type, profile.id) === kind)?.id;
