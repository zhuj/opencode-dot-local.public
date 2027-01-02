import type { Entity, ModelDocument, NodeType, Profile, ViewLayoutSettings } from "../contracts.js";

/** Batch switches are shared by the UI and endpoint; a menu never advertises an unloaded provider. */
export const EMBEDDED_CONTENT_BATCHES = ["core", "modeling", "delivery"] as readonly string[];
const structreeEmbeddedTypes = [
  "project",
  "project_goal",
  "prr",
  "feature",
  "scenario",
  "scenario_acceptance_criteria",
  "adr",
  "contract",
  "interface",
  "entity",
  "experiment",
  "experiment_run",
  "unit_test",
  "scenario_test",
  "acceptance_test",
] as const;
export const NATIVE_EMBEDDED_TYPES = [
  "memory",
  "work_item",
  "task_queue",
  ...structreeEmbeddedTypes,
  "safe_objective",
  "safe_observation",
  "safe_risk",
  "safe_pi",
  "safe_iteration",
  "safe_assignment",
  "safe_capability",
  "safe_team",
  "safe_art",
  "safe_value_stream",
  "safe_portfolio",
] as const;
export const MODELED_EMBEDDED_KINDS: Readonly<Record<string, readonly string[]>> = {
  universal: ["annotation", "relation"],
  class: ["classifier", "operation", "property"],
  "data-type": ["record", "enum", "union", "scalar", "collection", "alias"],
  er: ["entity", "foreign-key", "key", "attribute"],
  "use-case": ["use-case", "system-boundary", "actor"],
  dfd: ["process", "data-store", "external-entity"],
  bpmn: [
    "process",
    "call-activity",
    "text-annotation",
    "message",
    "task",
    "sub-process",
    "data-object",
    "data-store",
    "lane",
    "participant",
    "exclusive-gateway",
    "inclusive-gateway",
    "complex-gateway",
  ],
  sequence: ["interaction", "fragment", "lifeline", "execution"],
  planning: ["scope", "phase", "milestone", "syncpoint"],
  wbs: ["project", "phase", "deliverable", "control-account", "work-package", "planning-package"],
  estimation: ["root", "section", "task", "category", "role", "estimate", "note"],
  safe: [
    "feature",
    "capability",
    "story",
    "epic",
    "specification",
    "nfr",
    "enabler",
    "defect",
    "testCase",
    "definitionOfDone",
    "piObjective",
    "portfolioOutcome",
    "artOutcome",
    "piOutcome",
    "teamOutcome",
    "keyResult",
    "metric",
    "pi",
    "iteration",
    "milestone",
    "release",
    "risk",
    "aiRisk",
    "aiEvaluation",
    "humanReview",
    "aiDecision",
    "embeddedPolicy",
    "hypothesis",
    "experiment",
    "evidence",
    "insight",
    "systemInterface",
    "solutionIntent",
    "complianceRequirement",
    "context",
    "intent",
    "leanBusinessCase",
    "minimumViableProduct",
    "roadmap",
    "integrationPlan",
    "leanBudget",
    "budgetGuardrail",
    "aiWorkflow",
    "aiAgent",
    "aiModel",
    "curatedData",
    "art",
    "agileTeam",
    "safeRole",
    "portfolioBacklog",
    "solutionTrainBacklog",
    "artBacklog",
    "teamBacklog",
    "investmentStrategy",
    "supplierDeliverable",
    "supplierAgreement",
    "designAlternative",
    "assessment",
    "improvementAction",
    "customerFeedback",
    "customerResearch",
    "customerJourney",
    "solutionTrain",
    "product",
    "productVision",
    "productStrategy",
    "developmentValueStream",
    "operationalValueStream",
    "safeEvent",
    "piOutcomePlanning",
    "senseAndRespond",
    "customerDemo",
    "artPlanningBoard",
    "piOutcomePlanningBoard",
    "systemModel",
    "solutionComponent",
    "sharedPlatform",
    "workAgreement",
    "referenceArchitecture",
    "changeInitiative",
  ],
  archimate4: [
    "requirement",
    "principle",
    "assessment",
    "goal",
    "outcome",
    "applicationComponent",
    "service",
    "applicationInterface",
    "businessInterface",
    "technologyInterface",
    "dataObject",
    "businessObject",
    "artifact",
    "capability",
    "valueStream",
    "courseOfAction",
    "workPackage",
    "deliverable",
    "plateau",
    "process",
    "function",
    "event",
  ],
};
const modeling = new Set(["class", "data-type", "er", "use-case", "dfd", "bpmn", "sequence"]);

export interface EmbeddedContentDescriptor {
  system: string;
  kind: string;
  source?: { type: string; id: string; checksum: string; partial: boolean };
}

export function isStructreeMarkdownSource(content: EmbeddedContentDescriptor | undefined): boolean {
  return (
    !!content?.source && (structreeEmbeddedTypes as readonly string[]).includes(content.source.type)
  );
}

/** A saved view can force native Structree embeds on or off without changing node hints. */
export function structreeMarkdownOverride(
  content: EmbeddedContentDescriptor | undefined,
  setting: ViewLayoutSettings["structreeMarkdown"],
): "card" | "embed" | undefined {
  if (!setting || setting === "per-node") return;
  if (isStructreeMarkdownSource(content)) return setting === "show" ? "embed" : "card";
}

/** Use original semantic type identity; display lenses cannot change source ownership. */
export function embeddedContentDescriptor(
  entity: Pick<Entity, "properties"> | undefined,
  type: NodeType | undefined,
  fallbackSystemId?: string,
): EmbeddedContentDescriptor | undefined {
  if (!entity || !type || type.special === "view") return;
  const raw = type.localTypeId ?? type.id,
    separator = raw.indexOf(":");
  const system =
    type.systemId ?? (separator < 0 ? (fallbackSystemId ?? "") : raw.slice(0, separator));
  const kind = separator < 0 ? raw : raw.slice(separator + 1);
  if (type.sourceKind === "dot-local" || system === "dot-local") {
    const { sourceType, sourceId, sourceChecksum, sourcePartial } = entity.properties;
    if (
      typeof sourceType !== "string" ||
      typeof sourceId !== "string" ||
      !sourceId.trim() ||
      kind !== sourceType ||
      !(NATIVE_EMBEDDED_TYPES as readonly string[]).includes(sourceType)
    )
      return;
    return {
      system,
      kind,
      source: {
        type: sourceType,
        id: sourceId,
        checksum: typeof sourceChecksum === "string" ? sourceChecksum : "",
        partial: sourcePartial === true,
      },
    };
  }
  const family = system === "safe-core" || system === "safe-ai" ? "safe" : system;
  if (!MODELED_EMBEDDED_KINDS[family]?.includes(kind)) return;
  const batch = family === "universal" ? "core" : modeling.has(family) ? "modeling" : "delivery";
  return EMBEDDED_CONTENT_BATCHES.includes(batch) ? { system: family, kind } : undefined;
}

/** Geometry-independent dependency version: edits to any canonical member or link invalidate joined previews. */
export function embeddedContentRevision(document: ModelDocument): string {
  const data = JSON.stringify([
    document.entities,
    document.relationships,
    document.flexCardTypes ?? {},
  ]);
  let a = 0x811c9dc5,
    b = 0x9e3779b9;
  for (let i = 0; i < data.length; i++) {
    a = Math.imul(a ^ data.charCodeAt(i), 0x01000193);
    b = Math.imul(b ^ data.charCodeAt(i), 0x85ebca6b);
  }
  const value = `${data.length.toString(36)}-${(a >>> 0).toString(36)}-${(b >>> 0).toString(36)}`;
  return value;
}

export function embeddedContext(document: ModelDocument, profile: Profile, entityId: string) {
  const entity = document.entities[entityId],
    type = entity && profile.nodeTypes.find((type) => type.id === entity.type);
  const descriptor = embeddedContentDescriptor(entity, type, profile.id);
  return entity && type && descriptor ? { entity, type, descriptor } : undefined;
}
