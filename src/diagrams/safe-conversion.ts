import { z } from "zod";
import { composeModelProfile, isLegacySafeSystem } from "./composition.js";
import {
  DomainError,
  type Entity,
  type ModelDocument,
  type Profile,
  type SafeConversionReport,
  type SystemPin,
  type TypeOrigin,
} from "./contracts.js";
import { parseDocument, validateDocument } from "./domain.js";
import { safeAiProfile, safeCoreProfile } from "./packs/safe.js";
import {
  safeLegacyEdgeAliases,
  safeLegacyNodeAliases,
  safeLegacyViewAliases,
  safeUnifiedProfile,
} from "./packs/safe-unified.js";
import { GENERAL_VIEW_TYPE_ID } from "./packs/view-types.js";
import { identifierSchema, parseInput } from "./profiles.js";
import { projectView } from "./projections.js";

const copyIdentitySchema = z
  .object({ id: identifierSchema, name: z.string().trim().min(1).max(200) })
  .strict();
export const safeCopyRequestSchema = copyIdentitySchema.extend({
  expectedRevision: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  expectedChecksum: z.string().regex(/^[a-f0-9]{64}$/, "Expected a SHA-256 checksum"),
});

const unifiedPin = { id: safeUnifiedProfile.id, version: safeUnifiedProfile.version };
const legacyVersions = new Map(
  [safeCoreProfile, safeAiProfile].map(({ id, version }) => [id, version]),
);
const legacyPropertyValues = new Map<string, { key: "operatingModel" | "approach"; value: string }>(
  [
    ["art", { key: "operatingModel", value: "Core" }],
    ["agileTeam", { key: "operatingModel", value: "Core" }],
    ["aiNativeArt", { key: "operatingModel", value: "AI-Native" }],
    ["aiNativeTeam", { key: "operatingModel", value: "AI-Native" }],
    ["roadmap", { key: "approach", value: "Delivery" }],
    ["outcomeRoadmap", { key: "approach", value: "Outcome-driven" }],
  ],
);

function requireSupportedVersions(pins: readonly SystemPin[]): void {
  for (const { id, version } of pins) {
    if (isLegacySafeSystem(id) && version !== legacyVersions.get(id)) {
      throw new DomainError(
        "safe_copy_incompatible_version",
        `Legacy SAFe system "${id}" version "${version}" has no copy mapping.`,
      );
    }
    if (id === unifiedPin.id && version !== unifiedPin.version) {
      throw new DomainError(
        "safe_copy_incompatible_version",
        `SAFe system version "${version}" differs from the copy mapping version "${unifiedPin.version}".`,
      );
    }
  }
}

function requireValidCopy(
  document: ModelDocument,
  profile: Profile,
  stage: "source" | "target",
): void {
  const errors = validateDocument(document, profile).filter(
    (diagnostic) => diagnostic.severity === "error",
  );
  if (errors.length) {
    const subject =
      stage === "source" ? "The source model is invalid" : "The converted copy would be invalid";
    throw new DomainError(`safe_copy_invalid_${stage}`, `${subject}. ${errors[0].message}`, errors);
  }
}

function originKey(systemId: string, localTypeId: string): string {
  return JSON.stringify([systemId, localTypeId]);
}

function aliasFor(
  aliases: Readonly<Record<string, string>>,
  systemId: string,
  localTypeId: string,
): string {
  const scoped = `${systemId}:${localTypeId}`;
  if (Object.hasOwn(aliases, scoped)) return aliases[scoped];
  return Object.hasOwn(aliases, localTypeId) ? aliases[localTypeId] : localTypeId;
}

function typeMapper(
  sourceTypes: readonly (TypeOrigin & { id: string })[],
  targetTypes: readonly (TypeOrigin & { id: string })[],
  aliases: Readonly<Record<string, string>>,
) {
  const sourceIds = new Map(sourceTypes.map((type) => [type.id, type]));
  const targetIds = new Map(
    targetTypes.map((type) => [originKey(type.systemId!, type.localTypeId!), type.id]),
  );
  return (id: string, objectId: string) => {
    const source = sourceIds.get(id);
    if (source?.systemId && source.localTypeId) {
      const { systemId, localTypeId } = source;
      const legacy = isLegacySafeSystem(systemId);
      const targetLocalId = legacy ? aliasFor(aliases, systemId, localTypeId) : localTypeId;
      const mapped = targetIds.get(originKey(legacy ? unifiedPin.id : systemId, targetLocalId));
      if (mapped) return { id: mapped, legacy, localTypeId };
    }
    const code = "safe_copy_unmapped_type";
    const message = `Type "${id}" has no matching type in the converted copy.`;
    throw new DomainError(code, message, [
      { code, message, severity: "error", elementIds: [objectId] },
    ]);
  };
}

function preserveLegacyMeaning(
  entity: Entity,
  localTypeId: string,
  report: SafeConversionReport,
): void {
  const meaning = legacyPropertyValues.get(localTypeId);
  if (!meaning) return;
  const { key, value } = meaning;
  if (Object.hasOwn(entity.properties, key)) {
    if (entity.properties[key] === value) return;
    const code = "safe_copy_property_conflict";
    const message = `Entity "${entity.id}" already has a value for ${key} that differs from the mapped value "${value}".`;
    throw new DomainError(code, message, [
      { code, message, severity: "error", elementIds: [entity.id] },
    ]);
  }
  entity.properties[key] = value;
  if (key === "operatingModel") report.operatingModelCount++;
}

/** Build and validate a separate revision-zero document. The source document is never mutated. */
export function convertSafeModel(
  source: ModelDocument,
  availableProfiles: readonly Profile[],
  input: { id: string; name: string },
): { document: ModelDocument; profile: Profile; report: SafeConversionReport } {
  const { id, name } = parseInput(
    copyIdentitySchema,
    input,
    "safe_copy_input_invalid",
    "SAFe copy input is invalid",
  );
  const document = parseDocument(source);
  if (document.id === id)
    throw new DomainError("safe_copy_same_id", "Choose a new model ID for the SAFe copy.", [], 409);
  const pins = [document.profile, ...(document.systems ?? [])];
  if (!pins.some((pin) => isLegacySafeSystem(pin.id))) {
    throw new DomainError("safe_copy_unavailable", "This model does not use a legacy SAFe system.");
  }
  requireSupportedVersions(pins);
  if (
    document.systems?.some(
      (pin) => pin.id === document.profile.id && pin.version !== document.profile.version,
    )
  ) {
    throw new DomainError(
      "safe_copy_incompatible_version",
      "The source model has conflicting versions for its starting system.",
    );
  }
  const original = composeModelProfile(document, availableProfiles);
  requireSupportedVersions(original.systems!);
  requireValidCopy(document, original, "source");
  const sourceVisibility = new Map(
    Object.keys(document.views).map((viewId) => {
      const view = projectView(document, original, viewId);
      return [
        viewId,
        { nodes: new Set(Object.keys(view.nodes)), edges: new Set(Object.keys(view.edges)) },
      ];
    }),
  );

  document.profile = isLegacySafeSystem(document.profile.id) ? { ...unifiedPin } : document.profile;
  const targetPins = new Map<string, SystemPin>();
  for (const pin of original.systems!) {
    const target = isLegacySafeSystem(pin.id) ? unifiedPin : pin;
    targetPins.set(target.id, target);
  }
  document.systems = [...targetPins.values()];
  const profile = composeModelProfile(document, availableProfiles);
  document.systems = profile.systems;

  const mapNodeType = typeMapper(original.nodeTypes, profile.nodeTypes, safeLegacyNodeAliases);
  const mapEdgeType = typeMapper(original.edgeTypes, profile.edgeTypes, safeLegacyEdgeAliases);
  const mapViewType = typeMapper(
    original.viewTypes ?? [],
    profile.viewTypes ?? [],
    safeLegacyViewAliases,
  );
  const report: SafeConversionReport = {
    sourceId: document.id,
    sourceRevision: document.revision,
    entityCount: Object.keys(document.entities).length,
    relationshipCount: Object.keys(document.relationships).length,
    viewCount: Object.keys(document.views).length,
    nodeOccurrenceCount: 0,
    edgeOccurrenceCount: 0,
    remappedEntityCount: 0,
    remappedRelationshipCount: 0,
    remappedViewCount: 0,
    remappedPortCount: 0,
    operatingModelCount: 0,
    revealedNodeOccurrenceCount: 0,
    revealedEdgeOccurrenceCount: 0,
    hiddenNodeOccurrenceCount: 0,
    hiddenEdgeOccurrenceCount: 0,
  };
  for (const entity of Object.values(document.entities)) {
    const mapped = mapNodeType(entity.type, entity.id);
    if (mapped.id !== entity.type) report.remappedEntityCount++;
    entity.type = mapped.id;
    if (mapped.legacy) preserveLegacyMeaning(entity, mapped.localTypeId, report);
    for (const port of entity.ports ?? []) {
      const edgeTypes = port.edgeTypes;
      if (!edgeTypes) continue;
      const mappedTypes = [...new Set(edgeTypes.map((type) => mapEdgeType(type, entity.id).id))];
      if (
        mappedTypes.length !== edgeTypes.length ||
        mappedTypes.some((type, index) => type !== edgeTypes[index])
      ) {
        port.edgeTypes = mappedTypes;
        report.remappedPortCount++;
      }
    }
  }
  for (const relationship of Object.values(document.relationships)) {
    const mapped = mapEdgeType(relationship.type, relationship.id).id;
    if (mapped !== relationship.type) report.remappedRelationshipCount++;
    relationship.type = mapped;
  }
  for (const view of Object.values(document.views)) {
    report.nodeOccurrenceCount += Object.keys(view.nodes).length;
    report.edgeOccurrenceCount += Object.keys(view.edges).length;
    if (view.viewTypeId === undefined || view.viewTypeId === GENERAL_VIEW_TYPE_ID) continue;
    const mapped = mapViewType(view.viewTypeId, view.id).id;
    if (mapped !== view.viewTypeId) report.remappedViewCount++;
    view.viewTypeId = mapped;
  }
  document.id = id;
  document.name = name;
  document.revision = 0;
  const converted = parseDocument(document);
  requireValidCopy(converted, profile, "target");
  for (const [viewId, before] of sourceVisibility) {
    const after = projectView(converted, profile, viewId);
    report.revealedNodeOccurrenceCount += Object.keys(after.nodes).filter(
      (id) => !before.nodes.has(id),
    ).length;
    report.revealedEdgeOccurrenceCount += Object.keys(after.edges).filter(
      (id) => !before.edges.has(id),
    ).length;
    report.hiddenNodeOccurrenceCount += [...before.nodes].filter(
      (id) => !Object.hasOwn(after.nodes, id),
    ).length;
    report.hiddenEdgeOccurrenceCount += [...before.edges].filter(
      (id) => !Object.hasOwn(after.edges, id),
    ).length;
  }
  return { document: converted, profile, report };
}
