import type { ModelChangeRecipe } from "../../../model-evolution/contracts.js";
import {
  edge,
  fail,
  idValue,
  modeled,
  node,
  objectParameter,
  occurrenceParameters,
  reconcileChangedOccurrences,
  relationParameter,
  textValue,
  unused,
} from "../../../model-evolution/recipe-helpers.js";

export const deploymentMove: ModelChangeRecipe = {
  id: "archimate.deployment-move",
  version: 1,
  systemId: "archimate",
  label: "Move an artifact to a runtime host",
  description:
    "Move one selected device/system-software Assignment, or add an explicitly identified coexisting deployment of the same artifact. Application identity is retained.",
  parameters: [
    objectParameter("artifactId", "Deployed artifact", ["artifact"]),
    objectParameter("hostId", "New runtime host", ["device", "systemSoftware"]),
    relationParameter("relationshipId", "Existing Assignment", ["assignment"], true),
    {
      id: "mode",
      label: "Migration mode",
      kind: "select",
      default: "move",
      options: [
        { value: "move", label: "Move the selected deployment" },
        { value: "coexist", label: "Keep the old deployment and add another" },
      ],
    },
    {
      id: "newRelationshipId",
      label: "New relationship ID for coexistence",
      kind: "string",
      description: "Required when both deployments remain.",
    },
    ...occurrenceParameters,
  ],
  build(context, values) {
    const artifact = node(context, textValue(values, "artifactId"), ["artifact"]),
      host = node(context, textValue(values, "hostId"), ["device", "systemSoftware"]);
    modeled(artifact);
    modeled(host);
    const relation = edge(context, textValue(values, "relationshipId"), ["assignment"]);
    if (relation.targetId !== artifact.id)
      fail("The selected Assignment must target the artifact.");
    if (values.mode === "coexist") {
      const id = idValue(values, "newRelationshipId");
      unused(context, id);
      return {
        operations: [
          {
            kind: "createRelationship",
            relationship: {
              id,
              type: relation.type,
              sourceId: host.id,
              targetId: artifact.id,
              properties: {},
            },
          },
        ],
        warnings: [
          "Both runtime assignments remain explicit; dates, completion and cutover are not inferred.",
        ],
      };
    }
    return {
      operations: reconcileChangedOccurrences(
        context,
        [
          {
            kind: "updateRelationship",
            relationshipId: relation.id,
            sourceId: host.id,
            sourcePortId: null,
          },
        ],
        values,
      ),
    };
  },
};
