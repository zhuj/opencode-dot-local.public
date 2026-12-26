import { Schema } from "effect";
import { DomainError } from "./contracts.js";
import { relationshipOptions, relationshipTypeDiagnostics } from "./domain.js";
import { isRetiredDotLocalType } from "./dot-local/catalog.js";
import type { DiagramToolContext } from "./mcp-context.ts";
import { identifier, model, record, revision, revisionOf, typeId, viewId } from "./mcp-schemas.ts";
import { isLegacyStructreeType } from "./packs/structree.js";
import { profileIdentity } from "./profile-discovery.ts";
import { allowsEdgeType, projectView } from "./projections.js";

const ports = {
  sourcePortId: Schema.optionalKey(identifier),
  targetPortId: Schema.optionalKey(identifier),
};
const budget = Schema.optionalKey(
  Schema.Int.check(Schema.isBetween({ minimum: 1024, maximum: 1048576 })),
);
const existingEndpoints = Schema.Struct({
  ...model,
  sourceId: identifier,
  targetId: identifier,
  viewId: Schema.optionalKey(viewId),
  ...ports,
  maxBytes: budget,
});
const proposedEndpoints = Schema.Struct({
  ...model,
  sourceTypeId: typeId,
  targetTypeId: typeId,
  edgeType: Schema.optionalKey(typeId),
  maxBytes: budget,
});

export function registerDiagramRelationships({
  register,
  diagram,
  readModel,
}: DiagramToolContext): void {
  register({
    name: "diagram_get_relationship_options",
    description:
      "Discover relationships for existing sourceId/targetId, or proposed sourceTypeId/targetTypeId before creating entities. Proposed types check the mounted profile's direct authoring rules and required properties; ports, values, topology and instance/view restrictions remain for preview. Optional edgeType explains that type in both directions. Existing IDs can include viewId and ports. Type lookup defaults to a bounded 16 KiB result.",
    request: Schema.Union([existingEndpoints, proposedEndpoints]),
    output: Schema.Struct({
      ...revision,
      stage: Schema.optionalKey(Schema.String),
      profile: Schema.optionalKey(record),
      checks: Schema.optionalKey(Schema.Array(record)),
      remainingChecks: Schema.optionalKey(Schema.Array(Schema.String)),
      options: Schema.Array(
        Schema.Struct({
          typeId,
          direction: Schema.Literals(["forward", "reverse"]),
          requiredProperties: record,
        }),
      ),
    }),
    budget: (args) =>
      "sourceTypeId" in args || args.maxBytes !== undefined
        ? { maxBytes: args.maxBytes ?? 16384, arrays: [["checks"], ["options"]] }
        : undefined,
    async run(args) {
      const { modelId } = args;
      const { snapshot, document, profile } = await readModel(modelId);
      if ("sourceTypeId" in args) {
        const { sourceTypeId, targetTypeId, edgeType } = args;
        if (
          ![sourceTypeId, targetTypeId].every((id) =>
            profile.nodeTypes.some((type) => type.id === id),
          ) ||
          (edgeType && !profile.edgeTypes.some((type) => type.id === edgeType))
        )
          throw new DomainError(
            "INVALID_TYPE",
            "A requested type is not available in the composed profile.",
          );
        const checks: Record<string, unknown>[] = [];
        const options: {
          typeId: string;
          direction: "forward" | "reverse";
          requiredProperties: Record<string, unknown>;
        }[] = [];
        for (const type of profile.edgeTypes) {
          if (
            isLegacyStructreeType(type) ||
            isRetiredDotLocalType(type) ||
            (edgeType && type.id !== edgeType)
          )
            continue;
          for (const direction of ["forward", "reverse"] as const) {
            const diagnostics = relationshipTypeDiagnostics(
              type,
              direction === "forward" ? sourceTypeId : targetTypeId,
              direction === "forward" ? targetTypeId : sourceTypeId,
            );
            if (edgeType)
              checks.push({
                typeId: type.id,
                direction,
                allowed: diagnostics.length === 0,
                ruleId: "direct-endpoint-types",
                diagnostics,
                systemId: type.systemId ?? profile.id,
                localTypeId: type.localTypeId ?? type.id,
              });
            if (diagnostics.length === 0)
              options.push({
                typeId: type.id,
                direction,
                requiredProperties: Object.fromEntries(
                  Object.entries(type.properties ?? {}).filter(
                    ([, spec]) => spec.required && spec.default === undefined,
                  ),
                ),
              });
          }
        }
        return {
          ...revisionOf(snapshot),
          stage: "type-compatibility",
          profile: profileIdentity(profile),
          options,
          checks,
          remainingChecks: [
            "instance-identity",
            "ports",
            "properties",
            "graph-constraints",
            "view-membership",
          ],
        };
      }
      const { sourceId, targetId, viewId, maxBytes: _maxBytes, modelId: _modelId, ...ports } = args;
      let options = relationshipOptions(document, profile, sourceId, targetId, ports);
      if (viewId) {
        const view = projectView(document, profile, viewId);
        const visible = new Set(Object.values(view.nodes).map((node) => node.entityId));
        if (!visible.has(sourceId) || !visible.has(targetId)) {
          throw new DomainError(
            "ENDPOINT_NOT_VISIBLE",
            "Both endpoints must be visible in the selected view.",
          );
        }
        options = options.filter((option) =>
          allowsEdgeType(profile, view.viewTypeId, option.typeId),
        );
      }
      return { ...revisionOf(snapshot), options };
    },
  });
  register({
    name: "diagram_explain_allowed_relationships",
    description:
      "Check graph, endpoint, and port constraints for one edge type. Omit targetId to check all targets; targetPortId requires targetId. Verify properties with diagram_preview_changes.",
    request: Schema.Struct({
      ...model,
      edgeType: typeId,
      sourceId: identifier,
      targetId: Schema.optionalKey(identifier),
      ...ports,
    }),
    output: Schema.Struct({
      targets: Schema.Array(
        Schema.Struct({
          targetId: identifier,
          allowed: Schema.Boolean,
          reason: Schema.optionalKey(Schema.String),
        }),
      ),
    }),
    async run({ modelId, edgeType, sourceId, targetId, ...ports }) {
      if (ports.targetPortId && !targetId) {
        throw new DomainError(
          "TARGET_REQUIRED",
          "targetId is required to check targetPortId.",
          [],
          400,
        );
      }
      const service = await diagram();
      if (!targetId) {
        return {
          targets: await service.allowedTargets(modelId, edgeType, sourceId, ports.sourcePortId),
        };
      }
      const result = await service.checkRelationship(modelId, edgeType, sourceId, targetId, ports);
      return { targets: [{ targetId, ...result }] };
    },
  });
}
