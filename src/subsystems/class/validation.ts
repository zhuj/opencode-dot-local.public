import {
  createModelingContext,
  type ModelingContext,
  type ModelingDocument,
  type ModelingProfile,
  validateMultiplicity,
} from "../data-type/modeling-context.ts";

export function checkClasses(ctx: ModelingContext): void {
  for (const classifier of ctx.of("class", "classifier")) {
    ctx.uniqueMembers(classifier, "class:owns-property");
    const operations = ctx.uniqueMembers(classifier, "class:owns-operation", false),
      signatures = new Map<string, string>();
    for (const operation of operations) {
      const parameters = ctx
        .children(operation.id, "class:has-parameter")
        .sort((a, b) => ctx.number(a, "ordinal") - ctx.number(b, "ordinal"));
      const args = parameters.filter(
        (parameter) => ctx.text(parameter, "direction", "in") !== "return",
      );
      const types = args.map((parameter) => ctx.target(parameter.id, "class:parameter-type"));
      if (types.every(Boolean)) {
        const signature = JSON.stringify([
          operation.label,
          ...args.map((parameter, index) => [
            ctx.text(parameter, "direction", "in"),
            types[index]?.id,
            ctx.number(parameter, "lower", 1),
            ctx.text(parameter, "upper", "1"),
          ]),
        ]);
        const previous = signatures.get(signature);
        if (previous)
          ctx.report(
            "class_duplicate_signature",
            "Operations in one classifier need distinct names or parameter signatures.",
            [classifier.id, previous, operation.id],
          );
        signatures.set(signature, operation.id);
      }
    }
  }
  for (const property of ctx.of("class", "property")) {
    ctx.owned(property, ["class:owns-property"]);
    ctx.single(property.id, "class:property-type");
    validateMultiplicity(ctx, property);
  }
  for (const operation of ctx.of("class", "operation")) {
    ctx.owned(operation, ["class:owns-operation"]);
    const parameters = ctx.uniqueMembers(operation, "class:has-parameter");
    const returns = parameters.filter((parameter) => ctx.text(parameter, "direction") === "return");
    if (returns.length > 1)
      ctx.report("class_multiple_returns", "An operation has at most one return parameter.", [
        operation.id,
        ...returns.map((item) => item.id),
      ]);
  }
  for (const parameter of ctx.of("class", "parameter")) {
    ctx.owned(parameter, ["class:has-parameter"]);
    ctx.single(parameter.id, "class:parameter-type");
    validateMultiplicity(ctx, parameter);
  }
  for (const relation of ctx.rels("class")) {
    const source = ctx.document.entities[relation.sourceId],
      target = ctx.document.entities[relation.targetId];
    if (!source || !target) continue;
    if (
      ctx.is(relation, "class:generalizes") &&
      ctx.text(source, "classifierKind", "class") !== ctx.text(target, "classifierKind", "class")
    )
      ctx.report(
        "class_generalization_kind",
        "Generalization preserves classifier kind; use realizes from class to interface.",
        [relation.id, source.id, target.id],
      );
    if (
      ctx.is(relation, "class:realizes") &&
      (ctx.text(source, "classifierKind", "class") !== "class" ||
        ctx.text(target, "classifierKind", "class") !== "interface")
    )
      ctx.report("class_realization_kind", "Realization runs from a class to an interface.", [
        relation.id,
        source.id,
        target.id,
      ]);
    if (ctx.is(relation, "class:association")) {
      validateMultiplicity(ctx, relation, "sourceLower", "sourceUpper");
      validateMultiplicity(ctx, relation, "targetLower", "targetUpper");
      if (
        ctx.text(relation, "aggregation", "none") !== "none" &&
        !["source", "target"].includes(ctx.text(relation, "aggregateEnd"))
      )
        ctx.report(
          "class_aggregate_end",
          "Choose the aggregate end of a shared or composite association.",
          [relation.id],
        );
    }
  }
}
export function validateClasses(document: ModelingDocument, profile: ModelingProfile) {
  const ctx = createModelingContext(document, profile);
  checkClasses(ctx);
  return ctx.diagnostics;
}
