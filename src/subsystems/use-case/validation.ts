import {
  createModelingContext,
  type ModelingContext,
  type ModelingDocument,
  type ModelingProfile,
} from "../data-type/modeling-context.ts";

export function checkUseCase(ctx: ModelingContext): void {
  for (const boundary of ctx.of("use-case", "system-boundary"))
    ctx.reference(boundary, "subjectRef", [
      "archimate4:applicationComponent",
      "archimate4:node",
      "archimate4:product",
      "dot-local:project",
    ]);
  for (const edge of ctx.rels("use-case", "generalizes")) {
    const source = ctx.document.entities[edge.sourceId],
      target = ctx.document.entities[edge.targetId];
    if (source && target && ctx.canonical(source) !== ctx.canonical(target))
      ctx.report(
        "use_case_generalization_kind",
        "Generalization joins actors to actors or use cases to use cases.",
        [edge.id, source.id, target.id],
      );
  }
  for (const edge of ctx.rels("use-case", "extends"))
    if (!ctx.text(edge, "condition").trim())
      ctx.report("use_case_extension_condition", "An extension needs its triggering condition.", [
        edge.id,
      ]);
}
export function validateUseCase(document: ModelingDocument, profile: ModelingProfile) {
  const ctx = createModelingContext(document, profile);
  checkUseCase(ctx);
  return ctx.diagnostics;
}
