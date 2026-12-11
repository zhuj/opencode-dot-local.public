import type { DiagramLegacyEdgeKind, DiagramLegacyNodeKind } from "./convert-diagram-types.ts";
import { isRecord, sha256Hex } from "./convert-diagram-types.ts";
import type { PlanningEntity, PlanningProfile, PlanningRelationship } from "./planning/model.ts";
import { planningKind, planningRelationshipKind } from "./planning/model.ts";

const typeSegment = (typeId: string): string => typeId.split(":").at(-1) ?? typeId;

/**
 * Classify a diagram entity as a convertible legacy node. Profile identity
 * wins; raw type-id segments are the fallback for stored documents whose
 * retired vocabulary profile no longer composes.
 */
export function classifyLegacyDiagramEntity(
  entity: PlanningEntity,
  profile?: PlanningProfile,
  primarySystemId?: string,
): DiagramLegacyNodeKind | undefined {
  const profileType = profile?.nodeTypes.find((type) => type.id === entity.type);
  if (profile && profileType) {
    const kind = planningKind(entity, profile);
    if (kind) return kind;
    if ((profileType.systemId ?? profile.id) === "dependencies") {
      const local = profileType.localTypeId ?? profileType.id;
      if (local === "task" || local === "milestone") return local;
      return undefined;
    }
    return undefined;
  }
  // Profile-less fallback (doctor findings on stored documents) requires an
  // exact qualified legacy type id; a bare final segment is another
  // notation's type (e.g. a WBS phase) and never suffices — except when the
  // manifest primary pin proves bare local ids are that system's storage
  // form (composition stores the primary system's types unqualified).
  const separator = entity.type.indexOf(":");
  if (separator < 0) {
    if (
      primarySystemId === "dependencies" &&
      (entity.type === "task" || entity.type === "milestone")
    )
      return entity.type;
    if (
      primarySystemId === "planning" &&
      (entity.type === "scope" ||
        entity.type === "phase" ||
        entity.type === "milestone" ||
        entity.type === "syncpoint")
    )
      return entity.type;
    return undefined;
  }
  const system = entity.type.slice(0, separator);
  const segment = typeSegment(entity.type);
  if (system === "dependencies" && (segment === "task" || segment === "milestone")) return segment;
  if (
    system === "planning" &&
    (segment === "scope" ||
      segment === "phase" ||
      segment === "milestone" ||
      segment === "syncpoint")
  )
    return segment;
  return undefined;
}

export function classifyLegacyDiagramEdge(
  relationship: PlanningRelationship,
  profile?: PlanningProfile,
  primarySystemId?: string,
): DiagramLegacyEdgeKind | undefined {
  const profileType = profile?.edgeTypes.find((type) => type.id === relationship.type);
  if (profile && profileType) {
    const kind = planningRelationshipKind(profileType, profile.id);
    if (kind) return kind;
    if ((profileType.systemId ?? profile.id) === "dependencies") return "dependsOn";
    return undefined;
  }
  const separator = relationship.type.indexOf(":");
  if (separator < 0) {
    if (primarySystemId === "dependencies")
      return relationship.type === "dependsOn" ? "dependsOn" : undefined;
    if (primarySystemId !== "planning") return undefined;
    return (["precedes", "requires", "contains", "schedules", "relates"] as const).includes(
      relationship.type as "precedes" | "requires" | "contains" | "schedules" | "relates",
    )
      ? (relationship.type as DiagramLegacyEdgeKind)
      : undefined;
  }
  const system = relationship.type.slice(0, separator);
  const segment = typeSegment(relationship.type);
  if (system === "dependencies") return segment === "dependsOn" ? "dependsOn" : undefined;
  if (system !== "planning") return undefined;
  return (["precedes", "requires", "contains", "schedules", "relates"] as const).includes(
    segment as "precedes" | "requires" | "contains" | "schedules" | "relates",
  )
    ? (segment as DiagramLegacyEdgeKind)
    : undefined;
}

/** Primary system pin from a storage manifest config (modeler.profile is the primary pin). */
export function diagramPrimarySystemId(config: {
  readonly modeler: {
    readonly profile: { readonly id: string };
    readonly systems?: readonly { readonly id: string }[];
  };
}): string {
  return config.modeler.profile.id || config.modeler.systems?.[0]?.id || "";
}

/** Content preimage shared by engine and deletion hosts for divergence checks. */
export function diagramArtifactPreimage(value: unknown): string {
  return sha256Hex(JSON.stringify(value));
}

/**
 * Full historical binding recorded by the old decide path:
 * metadata.planningDecision {decision, evidence, target:{...}} (the
 * example decide shape), with properties.pinnedTarget as the pin source
 * fallback. Transfer requires every recorded component to match.
 */
export interface LegacyDecisionBinding {
  readonly sourceId?: string;
  readonly sourceChecksum?: string;
  readonly decision?: string;
  readonly evidence?: string;
}
export function legacyPinOf(relationship: PlanningRelationship): LegacyDecisionBinding | undefined {
  const metadata = relationship.metadata;
  const decision = isRecord(metadata?.planningDecision) ? metadata.planningDecision : undefined;
  const target = isRecord(decision?.target) ? decision.target : undefined;
  const fromProperties = isRecord(relationship.properties.pinnedTarget)
    ? relationship.properties.pinnedTarget
    : undefined;
  const source = target ?? fromProperties;
  if (!source && !decision) return undefined;
  return {
    ...(typeof source?.sourceId === "string"
      ? { sourceId: source.sourceId }
      : typeof source?.id === "string" && target !== undefined
        ? { sourceId: source.id }
        : {}),
    ...(typeof source?.sourceChecksum === "string"
      ? { sourceChecksum: source.sourceChecksum }
      : {}),
    ...(typeof decision?.decision === "string" ? { decision: decision.decision } : {}),
    ...(typeof decision?.evidence === "string" ? { evidence: decision.evidence } : {}),
  };
}

/** True only when the full recorded binding still matches at read time. */
export function decidedBindingMatches(
  pin: LegacyDecisionBinding | undefined,
  decision: string,
  evidence: string | undefined,
  sourceId: string,
  checksum: string | undefined,
): boolean {
  return (
    pin !== undefined &&
    pin.decision === decision &&
    pin.evidence !== undefined &&
    evidence !== undefined &&
    pin.evidence === evidence &&
    pin.sourceId === sourceId &&
    pin.sourceChecksum !== undefined &&
    checksum !== undefined &&
    pin.sourceChecksum === checksum
  );
}
