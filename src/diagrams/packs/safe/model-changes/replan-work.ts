import type { ModelChangeRecipe } from "../../../model-evolution/contracts.js";
import { isNativeEntity } from "../../../model-evolution/contracts.js";
import {
  edge,
  fail,
  localType,
  nativeReference,
  node,
  objectParameter,
  occurrenceParameters,
  reconcileChangedOccurrences,
  relationParameter,
  textValue,
} from "../../../model-evolution/recipe-helpers.js";

export const replanWork: ModelChangeRecipe = {
  id: "safe.replan-work",
  version: 1,
  systemId: "safe",
  label: "Move work to a planning timebox",
  description:
    "Change an explicit planning placement. A native assignment names a PI and optional iteration; modeled work reconnects one selected Plans relationship.",
  parameters: [
    objectParameter("workId", "Assignment or planned work", [
      "safe_assignment",
      "feature",
      "story",
      "enabler",
      "capability",
      "piObjective",
    ]),
    objectParameter("timeboxId", "New PI or iteration", [
      "safe_pi",
      "safe_iteration",
      "pi",
      "iteration",
    ]),
    objectParameter("piId", "PI for a native iteration", ["safe_pi"], false),
    relationParameter("relationshipId", "Existing modeled planning relationship", ["plans"]),
    ...occurrenceParameters,
  ],
  build(context, values) {
    const work = node(context, textValue(values, "workId")),
      timebox = node(context, textValue(values, "timeboxId"));
    if (isNativeEntity(work)) {
      nativeReference(work, "safe_assignment");
      const isIteration = localType(context.profile, timebox.type) === "safe_iteration";
      const pi = isIteration ? node(context, textValue(values, "piId")) : timebox;
      return {
        operations: [],
        nativePatches: [
          {
            entityId: work.id,
            relations: {
              pi: nativeReference(pi, "safe_pi"),
              iteration: isIteration ? nativeReference(timebox, "safe_iteration") : null,
            },
          },
        ],
        warnings: [
          "The team and work identity are retained. The selected iteration must explicitly belong to the selected PI.",
        ],
      };
    }
    if (isNativeEntity(timebox)) fail("A native timebox requires a canonical assignment.");
    const relation = edge(context, textValue(values, "relationshipId"), ["plans"]);
    if (relation.targetId !== work.id) fail("The planning relationship must target this work.");
    return {
      operations: reconcileChangedOccurrences(
        context,
        [
          {
            kind: "updateRelationship",
            relationshipId: relation.id,
            sourceId: timebox.id,
            sourcePortId: null,
          },
        ],
        values,
      ),
    };
  },
};
