import type {
  Diagnostic,
  EdgeType,
  ModelDocument,
  NodeType,
  Profile,
  PropertySpec,
  ViewType,
} from "../contracts.js";

/** Bridges describe declared context. They never imply lifecycle, scheduling or equivalence. */
export const INTEGRATION_SYSTEM = "integration";
const claim: Record<string, PropertySpec> = {
  rationale: { type: "string", label: "Rationale" },
  reviewState: {
    type: "enum",
    label: "Review state",
    options: ["proposed", "accepted", "disputed", "superseded"],
    default: "proposed",
  },
  expectedChecksum: { type: "string", label: "Reviewed target checksum" },
};
const viewBinding: Record<string, PropertySpec> = {
  ...claim,
  bindingMode: { type: "enum", label: "Binding", options: ["live", "pinned"], default: "live" },
  expectedViewTypeId: { type: "string", label: "Expected qualified view type" },
  expectedRenderer: { type: "string", label: "Expected renderer" },
};
type Family =
  | "any"
  | "design"
  | "work"
  | "requirement"
  | "decision"
  | "evidence"
  | "estimate"
  | "plan"
  | "outcome"
  | "view"
  | "container";
interface Bridge {
  id: string;
  label: string;
  from: Family;
  to: Family;
  description: string;
  symmetric?: boolean;
  native?: boolean;
  properties?: Record<string, PropertySpec>;
}
export const integrationBridges: readonly Bridge[] = [
  ...["implements", "investigates", "verifies", "constrains"].map((id) => ({
    id,
    label: id[0]!.toUpperCase() + id.slice(1),
    from: "work" as const,
    to: "any" as const,
    native: true,
    description:
      "Read projection of work_item.intentRefs. Edit the canonical work source; this link is intent, not completion or verification evidence.",
  })),
  ...["queued-in", "requires-to-finish", "related-work"].map((id) => ({
    id,
    label: id.split("-").join(" "),
    from: "work" as const,
    to: "any" as const,
    native: true,
    description:
      "Read projection of the native task owner. Edit task fields through their guarded workflow.",
  })),
  {
    id: "addresses-requirement",
    label: "Addresses requirement",
    from: "design",
    to: "requirement",
    description: "Declared design response; evidence and acceptance are separate.",
  },
  {
    id: "changes",
    label: "Changes",
    from: "work",
    to: "design",
    description: "Explicit change scope, without implying implementation or completion.",
  },
  {
    id: "produces",
    label: "Produces",
    from: "work",
    to: "any",
    description: "Intended deliverable; this link does not assert that it has been produced.",
  },
  {
    id: "refines",
    label: "Refines",
    from: "design",
    to: "any",
    description: "A more detailed description of a broader concept; no identity merge.",
  },
  {
    id: "corresponds-to",
    label: "Corresponds to",
    from: "any",
    to: "any",
    symmetric: true,
    description: "Explicit, nontransitive correspondence between distinct canonical objects.",
  },
  {
    id: "represents",
    label: "Represents",
    from: "design",
    to: "any",
    description: "A model represents another source while retaining its own identity.",
  },
  {
    id: "contributes-to",
    label: "Contributes to",
    from: "any",
    to: "outcome",
    description: "Declared contribution; recorded measurements remain separate.",
  },
  {
    id: "enables",
    label: "Enables",
    from: "work",
    to: "design",
    description: "Work enables a capability without equating their meanings.",
  },
  {
    id: "estimates",
    label: "Estimates",
    from: "estimate",
    to: "any",
    description: "Sizing scope. Only canonical estimation contributions enter totals.",
  },
  {
    id: "allocated-to",
    label: "Allocated to",
    from: "estimate",
    to: "any",
    description: "Explicit allocation share, independent of estimation hierarchy.",
    properties: {
      ...claim,
      share: { type: "number", label: "Share", minimum: 0, maximum: 1, required: true },
    },
  },
  {
    id: "plans-delivery-of",
    label: "Plans delivery of",
    from: "plan",
    to: "any",
    description: "Planning context; task windows remain planning:schedules.",
  },
  {
    id: "marks-readiness-of",
    label: "Marks readiness of",
    from: "plan",
    to: "any",
    description: "Readiness subject; only the evidence-bound gate owner accepts readiness.",
  },
  {
    id: "governed-by",
    label: "Governed by",
    from: "any",
    to: "decision",
    description: "Decision applicability with a reviewed revision.",
  },
  {
    id: "supports",
    label: "Supports",
    from: "evidence",
    to: "any",
    description: "Evidence relevant to a claim; does not make the claim accepted.",
  },
  {
    id: "refutes",
    label: "Refutes",
    from: "evidence",
    to: "any",
    description: "Evidence contradicting a claim at a recorded revision.",
  },
  {
    id: "documented-by",
    label: "Documented by",
    from: "any",
    to: "view",
    description: "Navigation and explanatory context without implicit scope expansion.",
    properties: viewBinding,
  },
  {
    id: "uses-design-view",
    label: "Uses design view",
    from: "work",
    to: "view",
    description: "A typed view binding; the view contents do not become task scope.",
    properties: viewBinding,
  },
  {
    id: "explains",
    label: "Explains",
    from: "view",
    to: "any",
    description: "Explanatory view usage; cycles are allowed and preview expansion is bounded.",
  },
  {
    id: "compares",
    label: "Compares",
    from: "view",
    to: "any",
    description: "Comparison context without asserting identity.",
  },
  {
    id: "context-member-of",
    label: "Context member of",
    from: "any",
    to: "container",
    description:
      "Explicit non-owning membership. Does not assign BPMN execution scope or duplicate costs.",
  },
];

export const integrationViewTypes: ViewType[] = [
  {
    id: "design-delivery",
    label: "Design and delivery",
    renderer: "graph",
    purpose:
      "Follow design, work, estimates, schedules and verification using existing identities.",
  },
  { id: "objects", label: "Object table", renderer: "table", interaction: "rows" },
  { id: "relationships", label: "Relationship register", renderer: "table", interaction: "rows" },
  { id: "traceability", label: "Traceability matrix", renderer: "matrix", interaction: "rows" },
  { id: "dependencies", label: "Dependency matrix", renderer: "matrix", interaction: "rows" },
  { id: "task-board", label: "Work board", renderer: "kanban", interaction: "lanes" },
  {
    id: "swimlanes",
    label: "Swimlanes",
    renderer: "swimlanes",
    interaction: "lanes",
    purpose: "BPMN pools and lanes, with explicitly grouped cross-subsystem context.",
  },
  ...[
    "wbs-dictionary",
    "program-board",
    "delivery-roadmap",
    "estimate-pivot",
    "synchronization",
    "verification",
    "decisions",
    "experiments",
    "outcomes",
    "view-catalog",
    "changes",
    "responsibilities",
  ].map((id) => ({
    id,
    label: id
      .split("-")
      .map((x) => x[0]!.toUpperCase() + x.slice(1))
      .join(" "),
    renderer: (["synchronization", "verification", "responsibilities"].includes(id)
      ? "matrix"
      : "table") as "matrix" | "table",
    interaction: "rows" as const,
  })),
];
export const integrationProfile: Profile = {
  id: INTEGRATION_SYSTEM,
  version: "0.1.0",
  label: "Cross-subsystem",
  description:
    "Reusable context, explicit bridges and purpose-specific projections over canonical sources.",
  nodeTypes: [
    {
      id: "group",
      label: "Context group",
      shape: "group",
      color: "#64748b",
      fill: "#f8fafc",
      icon: "group",
      description:
        "Non-owning collection. Membership is explicit; geometry never asserts membership.",
    },
  ],
  edgeTypes: [],
  constraints: [],
  viewTypes: integrationViewTypes,
};
function family(type: NodeType, profile: Profile, wanted: Family): boolean {
  const owner = type.systemId ?? profile.id,
    local = type.localTypeId ?? type.id;
  if (wanted === "any") return true;
  if (wanted === "view") return type.special === "view";
  if (wanted === "container")
    return (
      type.shape === "group" ||
      (owner === "archimate4" && local === "grouping") ||
      (owner === "bpmn" &&
        ["participant", "lane", "process", "sub-process", "group"].includes(local)) ||
      (owner === "use-case" && local === "system-boundary")
    );
  if (wanted === "work")
    return (
      (type.sourceKind === "dot-local" && local === "work_item") ||
      (["wbs", "dependencies"].includes(owner) &&
        ["task", "work-package", "deliverable"].includes(local)) ||
      (owner === "archimate4" && local === "workPackage")
    );
  if (wanted === "design")
    return (
      [
        "archimate4",
        "bpmn",
        "dfd",
        "use-case",
        "data-type",
        "class",
        "sequence",
        "er",
        "wbs",
        "dependencies",
      ].includes(owner) ||
      (owner === "universal" && local === "relation") ||
      (type.sourceKind === "dot-local" &&
        ["entity", "interface", "contract", "scenario"].includes(local))
    );
  if (wanted === "requirement")
    return (
      (type.sourceKind === "dot-local" &&
        ["prr", "scenario_acceptance_criteria", "project_goal", "feature"].includes(local)) ||
      (owner === "archimate4" && ["requirement", "constraint", "goal"].includes(local))
    );
  if (wanted === "decision") return type.sourceKind === "dot-local" && local === "adr";
  if (wanted === "evidence")
    return (
      type.sourceKind === "dot-local" &&
      [
        "unit_test",
        "scenario_test",
        "acceptance_test",
        "experiment",
        "experiment_run",
        "memory",
        "work_item",
      ].includes(local)
    );
  if (wanted === "estimate") return owner === "estimation";
  if (wanted === "plan") return owner === "planning";
  return [
    "objective",
    "outcome",
    "goal",
    "capability",
    "safe_pi_objective",
    "project_goal",
    "safe_measure",
  ].includes(local);
}
/** Endpoint rules resolve against the composed catalog, including mounted native schemas. */
export function composeIntegrationBridges(profile: Profile): void {
  if (!profile.systems?.some((system) => system.id === INTEGRATION_SYSTEM)) return;
  for (const bridge of integrationBridges) {
    const sources = profile.nodeTypes
      .filter((type) =>
        bridge.native
          ? type.sourceKind === "dot-local" &&
            type.systemId === "progress" &&
            type.localTypeId === "work_item"
          : bridge.id === "allocated-to"
            ? type.systemId === "estimation" && type.localTypeId === "estimate"
            : family(type, profile, bridge.from),
      )
      .map((type) => type.id);
    const targets = profile.nodeTypes
      .filter((type) =>
        bridge.id === "queued-in"
          ? type.sourceKind === "dot-local" && type.localTypeId === "task_queue"
          : ["requires-to-finish", "related-work"].includes(bridge.id)
            ? type.sourceKind === "dot-local" &&
              type.systemId === "progress" &&
              type.localTypeId === "work_item"
            : ["implements", "verifies"].includes(bridge.id) && type.special === "view"
              ? false
              : family(type, profile, bridge.to),
      )
      .map((type) => type.id);
    if (!sources.length || !targets.length) continue;
    const type: EdgeType = {
      id: `integration:${bridge.id}`,
      localTypeId: bridge.id,
      systemId: INTEGRATION_SYSTEM,
      systemLabel: "Cross-subsystem",
      label: bridge.label,
      description: bridge.description,
      sources,
      targets,
      allowSelf: false,
      allowParallel: true,
      color: "#64748b",
      lineStyle: "dashed",
      targetMarker: bridge.symmetric ? "none" : "open-arrow",
      properties: bridge.properties ?? claim,
      ...(bridge.native ? { sourceKind: "dot-local" as const } : {}),
    };
    if (!profile.edgeTypes.some((edge) => edge.id === type.id)) profile.edgeTypes.push(type);
  }
}

export function validateIntegration(document: ModelDocument, profile: Profile): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];
  const types = new Map(profile.edgeTypes.map((type) => [type.id, type]));
  const allocations = new Map<string, { sum: number; ids: string[]; targets: Set<string> }>();
  for (const edge of Object.values(document.relationships)) {
    const type = types.get(edge.type);
    if (type?.systemId !== INTEGRATION_SYSTEM) continue;
    const fail = (code: string, message: string, severity: "error" | "warning" = "error") =>
      diagnostics.push({ code, message, severity, elementIds: [edge.id] });
    if (
      type.localTypeId === "allocated-to" &&
      !["superseded", "disputed", "retracted"].includes(
        String(edge.assertion?.reviewState ?? edge.properties.reviewState),
      )
    ) {
      const current = allocations.get(edge.sourceId) ?? {
        sum: 0,
        ids: [],
        targets: new Set<string>(),
      };
      if (current.targets.has(edge.targetId))
        fail(
          "allocation_duplicate",
          "Use one active allocation per canonical estimate and target.",
        );
      const share = edge.properties.share;
      if (typeof share !== "number" || !Number.isFinite(share) || share < 0 || share > 1)
        fail(
          "allocation_invalid_share",
          "An active allocation requires one finite share between 0 and 1.",
        );
      else current.sum += share;
      const source = document.entities[edge.sourceId],
        sourceType = profile.nodeTypes.find((type) => type.id === source?.type);
      if (sourceType?.systemId !== "estimation" || sourceType.localTypeId !== "estimate")
        fail(
          "allocation_invalid_source",
          "An allocation must identify one canonical estimate contribution.",
        );
      if (!document.entities[edge.targetId])
        fail("allocation_invalid_target", "An allocation requires an existing canonical target.");
      current.ids.push(edge.id);
      current.targets.add(edge.targetId);
      allocations.set(edge.sourceId, current);
    }
    if (type.localTypeId === "context-member-of") {
      const source = document.entities[edge.sourceId],
        target = document.entities[edge.targetId];
      const sourceType = profile.nodeTypes.find((type) => type.id === source?.type),
        targetType = profile.nodeTypes.find((type) => type.id === target?.type);
      if (
        sourceType?.systemId === "bpmn" &&
        sourceType.properties?.participantId &&
        targetType?.systemId === "bpmn" &&
        ["participant", "lane"].includes(targetType.localTypeId ?? "")
      )
        fail(
          "bpmn_membership_owner",
          "Assign BPMN nodes to a pool or lane using their canonical scope fields. Context membership is for foreign context.",
        );
    }
    if (!["uses-design-view", "documented-by"].includes(type.localTypeId ?? "")) continue;
    if (
      edge.properties.bindingMode === "pinned" &&
      !/^[a-f0-9]{64}$/.test(String(edge.properties.expectedChecksum ?? ""))
    )
      fail(
        "view_binding_revision",
        "A pinned design-view binding requires a reviewed target checksum.",
      );
    const target = document.entities[edge.targetId];
    const address =
      target && typeof target.properties.viewId === "string"
        ? {
            modelId: String(target.properties.modelId ?? document.id),
            viewId: target.properties.viewId,
          }
        : undefined;
    if (!address) {
      fail("view_binding_target", "A design-view binding must target a strict view reference.");
      continue;
    }
    if (address.modelId !== document.id) continue; // Cross-model health is resolved by the host, never guessed.
    const view = address.viewId === "@all" ? undefined : document.views[address.viewId];
    if (address.viewId !== "@all" && !view) {
      fail("view_binding_missing", "The bound view is missing.", "warning");
      continue;
    }
    const capability =
      profile.viewTypes?.find((type) => type.id === view?.viewTypeId) ??
      ({ id: "general", renderer: "graph" } as ViewType);
    const qualified = capability?.systemId
      ? `${capability.systemId}:${capability.localTypeId ?? capability.id}`
      : capability?.id;
    if (
      edge.properties.expectedViewTypeId &&
      edge.properties.expectedViewTypeId !== qualified &&
      edge.properties.expectedViewTypeId !== capability?.id
    )
      fail(
        "view_binding_incompatible",
        "The target no longer has the expected view type.",
        "warning",
      );
    if (
      edge.properties.expectedRenderer &&
      edge.properties.expectedRenderer !== (capability?.renderer ?? "graph")
    )
      fail(
        "view_binding_renderer",
        "The target no longer has the expected renderer capability.",
        "warning",
      );
  }
  for (const allocation of allocations.values())
    if (allocation.sum > 1 + 1e-9)
      diagnostics.push({
        code: "allocation_exceeds_total",
        message: "Active allocation shares for one canonical estimate cannot exceed 1.",
        severity: "error",
        elementIds: allocation.ids,
      });
  return diagnostics;
}
