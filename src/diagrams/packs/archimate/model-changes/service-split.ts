import type { ModelChangeRecipe } from "../../../model-evolution/contracts.js";
import {
  endpointMappings,
  fail,
  idValue,
  mappingOperations,
  modeled,
  node,
  objectParameter,
  occurrenceParameters,
  reconcileChangedOccurrences,
  requireIncidentMappings,
  stringParameter,
  textValue,
  unused,
} from "../../../model-evolution/recipe-helpers.js";

export const serviceSplit: ModelChangeRecipe = {
  id: "archimate.service-split",
  version: 1,
  systemId: "archimate",
  label: "Split a service with explicit mappings",
  description:
    "Create two distinct services, then explicitly assign selected consumer/realization relationships to their replacement endpoints. Retiring the original requires every incident relationship to be mapped or removed.",
  parameters: [
    objectParameter("serviceId", "Original service", ["service"]),
    stringParameter("firstId", "First service ID"),
    stringParameter("firstLabel", "First service name"),
    stringParameter("secondId", "Second service ID"),
    stringParameter("secondLabel", "Second service name"),
    {
      id: "mappings",
      label: "Consumer and realization mappings",
      kind: "mapping",
      required: true,
      mapping: { fields: ["relationshipId", "sourceId", "targetId", "remove"] },
      description:
        "Use the new service IDs as explicit endpoints. No consumer is assigned by name or proximity.",
    },
    {
      id: "removeOriginal",
      label: "Remove original after all relationships are mapped",
      kind: "boolean",
      default: false,
    },
    ...occurrenceParameters,
  ],
  build(context, values) {
    const original = node(context, textValue(values, "serviceId"), ["service"]);
    modeled(original);
    const first = idValue(values, "firstId"),
      second = idValue(values, "secondId");
    unused(context, first);
    unused(context, second);
    if (first === second) fail("The replacement services require different IDs.");
    const mappings = endpointMappings(context, values);
    for (const mapping of mappings) {
      const relation = context.document.relationships[mapping.relationshipId];
      if (!relation) fail("The selected relationship no longer exists.");
      if (relation.sourceId !== original.id && relation.targetId !== original.id)
        fail("Each mapping must concern the original service.");
    }
    if (values.removeOriginal === true) requireIncidentMappings(context, [original.id], mappings);
    const operations: import("../../../contracts.js").Operation[] = [
      {
        kind: "createEntity",
        entity: {
          id: first,
          type: original.type,
          label: textValue(values, "firstLabel"),
          properties: {},
        },
      },
      {
        kind: "createEntity",
        entity: {
          id: second,
          type: original.type,
          label: textValue(values, "secondLabel"),
          properties: {},
        },
      },
      ...mappingOperations(context, mappings, [first, second]),
    ];
    if (values.removeOriginal === true)
      operations.push({ kind: "deleteEntity", entityId: original.id, cascade: true });
    return {
      operations: reconcileChangedOccurrences(context, operations, values),
      lineage: [{ kind: "split", from: [original.id], to: [first, second] }],
      warnings: [
        "Replacement services start with only the supplied names and explicit relationships. Existing properties are not copied as presumed facts.",
      ],
    };
  },
};
