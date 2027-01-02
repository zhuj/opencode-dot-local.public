import type { EmbeddedContentProvider } from "./contracts.js";
import { ContentBuilder, entityLabel, label, record } from "./helpers.js";

export const universalEmbeddedContent: EmbeddedContentProvider = (context) => {
  if (context.system !== "universal") return;
  const result = new ContentBuilder();
  if (context.kind === "annotation")
    return result.markdown("", context.entity.properties.text).build();
  if (context.kind !== "relation") return;
  const id = context.entity.properties.relationshipId;
  const relation = typeof id === "string" ? context.document.relationships[id] : undefined;
  if (!relation) return result.notice("The referenced relationship is unavailable.").build();
  const type = context.profile.edgeTypes.find((type) => type.id === relation.type);
  result.facts(
    "Relationship",
    [
      ["From", entityLabel(context, relation.sourceId)],
      ["Type", type?.label ?? relation.type],
      ["To", entityLabel(context, relation.targetId)],
      ["Label", relation.label],
    ],
    "linked",
  );
  const prose = new Set(["description", "rationale", "evidence", "summary"]);
  const properties: [string, unknown][] = [];
  for (const [key, spec] of Object.entries(type?.properties ?? {})) {
    if (/checksum|binding|sourcePath/i.test(key)) continue;
    if (prose.has(key)) result.markdown(spec.label ?? label(key), relation.properties[key]);
    else properties.push([spec.label ?? label(key), relation.properties[key]]);
  }
  result.facts("Properties", properties, "linked");
  const assertion = record(relation.assertion);
  result.fields("Review", assertion, ["reviewState", "origin", "reason"], "linked");
  return result.build();
};
