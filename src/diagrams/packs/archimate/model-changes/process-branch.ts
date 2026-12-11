import type { ModelChangeRecipe } from "../../../model-evolution/contracts.js";
import {
  idValue,
  modeled,
  node,
  objectParameter,
  stringParameter,
  textValue,
  typeId,
  unused,
} from "../../../model-evolution/recipe-helpers.js";

export const processBranch: ModelChangeRecipe = {
  id: "archimate.process-branch",
  version: 1,
  systemId: "archimate",
  label: "Add an explicit process branch",
  description:
    "Create a named process and explicit Triggering links from a selected event or behavior, optionally rejoining existing behavior. Existing paths are retained; no exclusive/parallel decision is inferred.",
  parameters: [
    objectParameter("fromId", "Starting event or behavior", [
      "event",
      "process",
      "function",
      "andJunction",
      "orJunction",
    ]),
    stringParameter("newId", "New process ID"),
    stringParameter("label", "New process name"),
    objectParameter(
      "toId",
      "Optional rejoin behavior",
      ["event", "process", "function", "andJunction", "orJunction"],
      false,
    ),
  ],
  build(context, values) {
    const from = node(context, textValue(values, "fromId"));
    modeled(from);
    const id = idValue(values, "newId");
    unused(context, id);
    unused(context, `${id}-from`);
    const process = typeId(context.profile, "process", "archimate"),
      triggering = typeId(context.profile, "triggering", "archimate", "relationship");
    const operations: import("../../../contracts.js").Operation[] = [
      {
        kind: "createEntity",
        entity: { id, type: process, label: textValue(values, "label"), properties: {} },
      },
      {
        kind: "createRelationship",
        relationship: {
          id: `${id}-from`,
          type: triggering,
          sourceId: from.id,
          targetId: id,
          properties: {},
        },
      },
    ];
    const toId = textValue(values, "toId", true);
    if (toId) {
      modeled(node(context, toId));
      unused(context, `${id}-to`);
      operations.push({
        kind: "createRelationship",
        relationship: {
          id: `${id}-to`,
          type: triggering,
          sourceId: id,
          targetId: toId,
          properties: {},
        },
      });
    }
    return {
      operations,
      warnings: [
        "Triggering records an authored causal/temporal relationship. Choose explicit junction semantics separately if needed.",
      ],
    };
  },
};
