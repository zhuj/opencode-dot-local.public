import { DomainError } from "../contracts.js";
import type { ModelChangeRecipe } from "./contracts.js";
import { objectParameter, occurrenceParameters } from "./recipe-helpers.js";

export const mergeObjects: ModelChangeRecipe = {
  id: "common.merge-objects",
  version: 1,
  systemId: "common",
  label: "Merge objects with reviewed consolidation",
  description:
    "Use the dedicated object-merge preview to consolidate facts, resolve conflicts, rewrite declared references, and preserve every saved view. The former cascade recipe no longer applies merges.",
  parameters: [
    objectParameter("survivorId", "Object to keep", []),
    {
      id: "removeIds",
      label: "Objects to merge into the survivor",
      kind: "objects",
      objectKind: "entity",
      required: true,
    },
    {
      id: "mappings",
      label: "All incident relationship decisions",
      kind: "mapping",
      required: true,
      mapping: { fields: ["relationshipId", "sourceId", "targetId", "remove"] },
    },
    ...occurrenceParameters,
  ],
  build() {
    throw new DomainError(
      "OBJECT_MERGE_REVIEW_REQUIRED",
      "Use the dedicated object-merge preview and apply workflow. It reviews property conflicts, native references, aliases, and every saved view before consolidation.",
    );
  },
};
