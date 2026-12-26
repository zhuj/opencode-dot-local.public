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

export const changeTeamArt: ModelChangeRecipe = {
  id: "safe.change-team-art",
  version: 1,
  systemId: "safe",
  label: "Move team to an ART",
  description:
    "Change the recorded ART of one team. Existing assignments and PIs remain explicit records; the preview does not silently migrate them.",
  parameters: [
    objectParameter("teamId", "Team", ["safe_team", "agileTeam", "aiNativeTeam"]),
    objectParameter("artId", "New ART", ["safe_art", "art", "aiNativeArt"]),
    relationParameter("relationshipId", "Existing modeled organization relationship", [
      "organizes",
    ]),
    ...occurrenceParameters,
  ],
  build(context, values) {
    const team = node(context, textValue(values, "teamId")),
      art = node(context, textValue(values, "artId"));
    if (isNativeEntity(team))
      return {
        operations: [],
        nativePatches: [
          { entityId: team.id, relations: { art: nativeReference(art, "safe_art") } },
        ],
        warnings: [
          "Existing assignments are not moved. Cross-ART PI/team references must be reviewed before committing.",
        ],
      };
    if (isNativeEntity(art)) fail("Use a canonical native team record for a native ART.");
    const relation = edge(context, textValue(values, "relationshipId"), ["organizes"]);
    if (relation.targetId !== team.id)
      fail("The selected organization relationship must target this team.");
    return {
      operations: reconcileChangedOccurrences(
        context,
        [
          {
            kind: "updateRelationship",
            relationshipId: relation.id,
            sourceId: art.id,
            sourcePortId: null,
          },
        ],
        values,
      ),
    };
  },
};
