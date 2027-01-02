import type { ModelChangeRecipe } from "../../../model-evolution/contracts.js";
import { isNativeEntity } from "../../../model-evolution/contracts.js";
import {
  edge,
  fail,
  nativeReference,
  node,
  objectParameter,
  occurrenceParameters,
  reconcileChangedOccurrences,
  relationParameter,
  textValue,
} from "../../../model-evolution/recipe-helpers.js";

export const reassignWork: ModelChangeRecipe = {
  id: "safe.reassign-work",
  version: 1,
  systemId: "safe",
  label: "Change assigned team",
  description:
    "Change one canonical assignment’s team, or explicitly reconnect a modeled delivery relationship. Work identity, dependencies and planning interval stay unchanged.",
  parameters: [
    objectParameter("workId", "Assignment or delivered work", [
      "safe_assignment",
      "feature",
      "story",
      "enabler",
      "experiment",
      "aiPrototype",
    ]),
    objectParameter("teamId", "New team", ["safe_team", "agileTeam", "aiNativeTeam"]),
    relationParameter("relationshipId", "Existing modeled delivery relationship", ["delivers"]),
    ...occurrenceParameters,
  ],
  build(context, values) {
    const work = node(context, textValue(values, "workId")),
      team = node(context, textValue(values, "teamId"));
    if (isNativeEntity(work)) {
      nativeReference(work, "safe_assignment");
      return {
        operations: [],
        nativePatches: [
          { entityId: work.id, relations: { team: nativeReference(team, "safe_team") } },
        ],
        warnings: ["The owning native assignment is patched; its work item and PI are retained."],
      };
    }
    if (isNativeEntity(team))
      fail(
        "A modeled delivery relationship cannot be substituted for a canonical native assignment.",
      );
    const relation = edge(context, textValue(values, "relationshipId"), ["delivers"]);
    if (relation.targetId !== work.id)
      fail("The selected delivery relationship must target the selected work.");
    return {
      operations: reconcileChangedOccurrences(
        context,
        [
          {
            kind: "updateRelationship",
            relationshipId: relation.id,
            sourceId: team.id,
            sourcePortId: null,
          },
        ],
        values,
      ),
    };
  },
};
