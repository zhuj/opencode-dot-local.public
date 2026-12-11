import { canonicalObjectType } from "../../subsystems/domain-objects/storage.ts";
import { parseObjectReference } from "../../subsystems/object-reference-values.ts";
import type { Diagnostic, ModelDocument, Profile } from "../contracts.js";

const record = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);
export function convertedTypeReferences(
  before: ModelDocument,
  after: ModelDocument,
  profile: Profile,
): Map<string, string> {
  const changed = new Map<string, string>();
  for (const [collection, kind, prefix] of [
    ["entities", "entity", "node"],
    ["relationships", "relationship", "edge"],
  ] as const)
    for (const old of Object.values(before[collection])) {
      const next = after[collection][old.id];
      if (next && old.type !== next.type)
        changed.set(
          `${prefix}:${canonicalObjectType(kind, old, profile)}\0${old.id}`,
          `${prefix}:${canonicalObjectType(kind, next, profile)}`,
        );
    }
  return changed;
}

/** Native reference fields belong to their source workflows. An authored type
 * change must not leave those fields addressing the old canonical type. */
export function sourceConversionReferenceDiagnostics(input: {
  modelId: string;
  changed: ReadonlyMap<string, string>;
  complete: boolean;
  sources: readonly { type: string; id: string; data: unknown; partial?: boolean }[];
}): Diagnostic[] {
  if (!input.changed.size) return [];
  if (!input.complete || input.sources.some((source) => source.partial))
    return [
      {
        code: "OBJECT_CONVERSION_SOURCE_INCOMPLETE",
        severity: "error",
        elementIds: [],
        message:
          "Inspect and repair incomplete source records before changing canonical types, or create related copies. All incoming references must be verifiable.",
      },
    ];
  const issues: Diagnostic[] = [];
  for (const source of input.sources) {
    const seen = new Set<string>();
    const target = (value: unknown, path: string, modelId?: unknown) => {
      if (!record(value) || typeof value.type !== "string" || typeof value.id !== "string") return;
      const scope = value.modelId ?? modelId;
      if (typeof scope === "string" && scope !== input.modelId) return;
      const next = input.changed.get(`${value.type}\0${value.id}`);
      if (!next || seen.has(path) || issues.length >= 100) return;
      seen.add(path);
      issues.push({
        code: "OBJECT_CONVERSION_NATIVE_REFERENCE",
        severity: "error",
        elementIds: [value.id],
        message: `Source ${source.type}/${source.id}, field ${path}, addresses ${value.type}/${value.id}. Conversion to ${next} requires review in that source; create a related copy to preserve its existing reference.`,
      });
    };
    const reference = (value: unknown, path: string, modelId?: unknown) => {
      const parsed = parseObjectReference(value);
      if (parsed?.kind === "object") target(parsed, path, modelId);
    };
    const annotation = (value: unknown, path: string) => {
      if (!record(value)) return;
      for (const [index, item] of (Array.isArray(value.qualifiers)
        ? value.qualifiers
        : []
      ).entries())
        if (record(item) && record(item.value) && item.value.kind === "reference")
          reference(item.value.reference, `${path}.qualifiers[${index}].value.reference`);
      for (const [index, item] of (Array.isArray(value.evidence) ? value.evidence : []).entries())
        if (record(item)) reference(item.reference, `${path}.evidence[${index}].reference`);
      for (const [index, item] of (Array.isArray(value.derivedFrom)
        ? value.derivedFrom
        : []
      ).entries())
        reference(item, `${path}.derivedFrom[${index}]`);
    };
    const visit = (value: unknown, path: string) => {
      if (Array.isArray(value)) {
        value.forEach((item, index) => visit(item, `${path}[${index}]`));
        return;
      }
      if (!record(value)) return;
      if (Array.isArray(value.intentRefs))
        for (const [index, intent] of value.intentRefs.entries()) {
          if (!record(intent)) continue;
          const field = `${path}intentRefs[${index}]`;
          target(intent.target, `${field}.target`);
          if (record(intent.binding) && Array.isArray(intent.binding.selectedReferences))
            intent.binding.selectedReferences.forEach((item, selected) =>
              reference(
                item,
                `${field}.binding.selectedReferences[${selected}]`,
                record(intent.target) ? intent.target.modelId : undefined,
              ),
            );
        }
      if (record(value.knowledgeGraph) && Array.isArray(value.knowledgeGraph.relations))
        value.knowledgeGraph.relations.forEach((item, index) => {
          if (record(item)) target(item.target, `${path}knowledgeGraph.relations[${index}].target`);
        });
      if (Array.isArray(value.assertions))
        value.assertions.forEach((item, index) => {
          if (!record(item)) return;
          const field = `${path}assertions[${index}]`;
          reference(item.subject, `${field}.subject`);
          if (record(item.object) && item.object.kind === "reference")
            reference(item.object.reference, `${field}.object.reference`);
          annotation(item.annotation, `${field}.annotation`);
        });
      for (const [key, item] of Object.entries(value)) {
        // These envelopes are user content, not declared native reference slots.
        if (
          ["metadata", "tags", "flex", "intentRefs", "knowledgeGraph", "assertions"].includes(key)
        )
          continue;
        if (item && typeof item === "object") visit(item, `${path}${key}.`);
      }
    };
    visit(source.data, "");
  }
  return issues;
}
