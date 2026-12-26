import type { Diagnostic, ModelDocument, Profile, ViewSource } from "../contracts.js";
import { modelingReference } from "../modeling-operations.js";
import { nativeMergeEntity, nativeMergeRelationship } from "../object-merge/operations.js";

/** Only declared exact reference fields may be rewritten; native owners and executable queries require their own review. */
export function repairConvertedReferences(
  before: ModelDocument,
  proposed: ModelDocument,
  profile: Profile,
  diagnostics: Diagnostic[],
  warnings: string[],
): void {
  const refs = new Map<string, string>(),
    nodeTypes = new Set<string>(),
    edgeTypes = new Set<string>();
  for (const [kind, edge] of [
    ["entities", false],
    ["relationships", true],
  ] as const) {
    for (const old of Object.values(before[kind])) {
      const next = proposed[kind][old.id];
      if (!next || old.type === next.type) continue;
      const definitions = edge ? profile.edgeTypes : profile.nodeTypes;
      if (
        !definitions.some((type) => type.id === old.type) ||
        !definitions.some((type) => type.id === next.type)
      )
        continue;
      refs.set(modelingReference(profile, old, edge), modelingReference(profile, next, edge));
      (edge ? edgeTypes : nodeTypes).add(old.type);
    }
  }
  if (!refs.size) return;
  for (const [kind, edge] of [
    ["entities", false],
    ["relationships", true],
  ] as const) {
    for (const item of Object.values(proposed[kind])) {
      const definitions = edge ? profile.edgeTypes : profile.nodeTypes;
      const old = before[kind][item.id];
      const specs = {
        ...definitions.find((type) => type.id === old?.type)?.properties,
        ...definitions.find((type) => type.id === item.type)?.properties,
      };
      for (const [key, spec] of Object.entries(specs)) {
        const value = item.properties[key];
        if (spec.format !== "object-reference" || typeof value !== "string" || !refs.has(value))
          continue;
        const native = edge
          ? nativeMergeRelationship(proposed.relationships[item.id]!, profile)
          : nativeMergeEntity(proposed.entities[item.id]!, profile);
        if (native)
          diagnostics.push({
            code: "OBJECT_CONVERSION_NATIVE_REFERENCE",
            severity: "error",
            elementIds: [item.id],
            message: `Source-owned field ${item.id}.${key} contains a typed reference to a converted object. Update it through its owning source or create a related copy.`,
          });
        else item.properties[key] = refs.get(value)!;
      }
    }
  }
  for (const edge of Object.values(proposed.relationships))
    if (edge.assertion) {
      const annotation = edge.assertion;
      if (
        annotation.qualifiers?.some(
          (qualifier) =>
            qualifier.value.kind === "reference" && refs.has(qualifier.value.reference),
        )
      ) {
        if (nativeMergeRelationship(edge, profile))
          diagnostics.push({
            code: "OBJECT_CONVERSION_NATIVE_REFERENCE",
            severity: "error",
            elementIds: [edge.id],
            message:
              "A source-owned assertion qualifier refers to a converted typed identity. Update its owning source or create related copies.",
          });
        else
          edge.assertion = {
            ...annotation,
            qualifiers: annotation.qualifiers.map((qualifier) =>
              qualifier.value.kind === "reference" && refs.has(qualifier.value.reference)
                ? {
                    ...qualifier,
                    value: { ...qualifier.value, reference: refs.get(qualifier.value.reference)! },
                  }
                : qualifier,
            ),
          };
      }
      if (
        [
          ...(annotation.evidence?.map((item) => item.reference) ?? []),
          ...(annotation.derivedFrom ?? []),
          annotation.attributedTo,
        ].some((value) => value && refs.has(value))
      )
        diagnostics.push({
          code: "OBJECT_CONVERSION_PROVENANCE_REFERENCE",
          severity: "error",
          elementIds: [edge.id],
          message:
            "Historical assertion evidence or attribution refers to a converted typed identity. Preserve this history with related copies, or review the source annotation explicitly.",
        });
    }
  const sensitive = (source: ViewSource): boolean =>
    !!source.expression ||
    [...(source.nodeFilters ?? []), ...(source.edgeFilters ?? [])].some(
      (filter) => filter.field === "expression" || filter.field === "type",
    ) ||
    !!source.recipe?.nodeTypeIds.some((id) => nodeTypes.has(id)) ||
    !!source.recipe?.edgeTypeIds.some((id) => edgeTypes.has(id));
  for (const view of Object.values(proposed.views)) {
    for (const source of view.sources ?? [])
      if (source.enabled !== false && sensitive(source)) {
        if (view.generation?.paused)
          warnings.push(
            `Paused source ${view.name}/${source.name ?? source.id} retains its authored type/query semantics; review it before resuming.`,
          );
        else
          diagnostics.push({
            code: "OBJECT_CONVERSION_QUERY_REVIEW",
            severity: "error",
            elementIds: [view.id, source.id],
            message: `Active source ${view.name}/${source.name ?? source.id} can depend on converted types. Pause or materialize the source and review it, or create related copies. No query text was rewritten.`,
          });
      }
    if (view.generation?.templates?.some(sensitive))
      warnings.push(
        `Detached query templates in ${view.name} retain their original type semantics; review them before reuse.`,
      );
    for (const retired of view.generation?.retired.nodes ?? []) {
      const entity = proposed.entities[retired.occurrence.entityId];
      if (entity) retired.type = entity.type;
    }
    for (const retired of view.generation?.retired.edges ?? []) {
      const edge = proposed.relationships[retired.occurrence.relationshipId];
      if (edge) retired.type = edge.type;
    }
  }
}
