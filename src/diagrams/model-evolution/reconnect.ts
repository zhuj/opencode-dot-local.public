import type { ModelChangeRecipe } from "./contracts.js";
import {
  endpointMappings,
  fail,
  mappingOperations,
  occurrenceParameters,
  reconcileChangedOccurrences,
} from "./recipe-helpers.js";

export const reconnectRelationships: ModelChangeRecipe = {
  id: "common.reconnect",
  version: 1,
  systemId: "common",
  label: "Reconnect explicitly selected relationships",
  description:
    "Keep relationship IDs and types while changing selected source/target endpoints. Every row is an explicit decision, validated against the pinned vocabulary.",
  parameters: [
    {
      id: "mappings",
      label: "Relationship endpoint mappings",
      kind: "mapping",
      required: true,
      mapping: { fields: ["relationshipId", "sourceId", "targetId", "remove"] },
    },
    ...occurrenceParameters,
  ],
  build(context, values) {
    const mappings = endpointMappings(context, values);
    if (!mappings.length) fail("Supply at least one relationship mapping.");
    return {
      operations: reconcileChangedOccurrences(
        context,
        mappingOperations(context, mappings),
        values,
      ),
    };
  },
};
