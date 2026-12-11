import {
  createModelingContext,
  type ModelingContext,
  type ModelingDocument,
  type ModelingNode,
  type ModelingProfile,
  topologicalRanks,
} from "./modeling-context.ts";

/** Transparent aliases may be followed for compatibility; opaque aliases keep their identity. */
export function resolvedDataType(
  ctx: ModelingContext,
  node: ModelingNode | undefined,
): ModelingNode | undefined {
  const seen = new Set<string>();
  let current = node;
  while (current && ctx.is(current, "data-type:alias") && !ctx.property(current, "opaque")) {
    if (seen.has(current.id)) return;
    seen.add(current.id);
    current = ctx.target(current.id, "data-type:alias-of");
  }
  return current;
}
export function dataTypeCompatibility(
  ctx: ModelingContext,
  left: ModelingNode | undefined,
  right: ModelingNode | undefined,
): "same" | "incompatible" | "unknown" {
  const a = resolvedDataType(ctx, left),
    b = resolvedDataType(ctx, right);
  if (!a || !b) return "unknown";
  if (a.id === b.id) return "same";
  if (ctx.is(a, "data-type:scalar") && ctx.is(b, "data-type:scalar")) {
    const x = ctx.text(a, "scalarKind"),
      y = ctx.text(b, "scalarKind");
    if (!["custom", "unknown"].includes(x) && !["custom", "unknown"].includes(y) && x !== y)
      return "incompatible";
  }
  return "unknown";
}
function finiteBounds(ctx: ModelingContext, item: ModelingNode, lower: string, upper: string) {
  const a = ctx.property(item, lower),
    b = ctx.property(item, upper);
  if (typeof a === "number" && typeof b === "number" && a > b)
    ctx.report("data_type_bounds", `${lower} cannot exceed ${upper}.`, [item.id]);
}
function literalValue(kind: string, text: string): string | undefined {
  if (kind === "string") return `string:${text}`;
  if (kind === "null") return text === "null" ? "null:null" : undefined;
  if (kind === "boolean")
    return text === "true" || text === "false" ? `boolean:${text}` : undefined;
  if (!/^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(text)) return;
  const n = Number(text);
  if (!Number.isFinite(n) || (kind === "integer" && !Number.isSafeInteger(n))) return;
  return `number:${n}`;
}
export function checkDataTypes(ctx: ModelingContext): void {
  for (const item of ctx.of("data-type")) {
    switch (ctx.canonical(item)) {
      case "data-type:scalar": {
        finiteBounds(ctx, item, "minimum", "maximum");
        finiteBounds(ctx, item, "minLength", "maxLength");
        const scalarKind = ctx.text(item, "scalarKind", "string");
        if (
          ["minimum", "maximum"].some((key) => ctx.property(item, key) !== undefined) &&
          !["integer", "number"].includes(scalarKind)
        )
          ctx.report(
            "data_type_scalar_constraint_kind",
            "Numeric bounds apply to integer or number scalar types.",
            [item.id],
          );
        if (
          ["minLength", "maxLength"].some((key) => ctx.property(item, key) !== undefined) &&
          !["string", "bytes"].includes(scalarKind)
        )
          ctx.report(
            "data_type_scalar_constraint_kind",
            "Length bounds apply to string or bytes scalar types.",
            [item.id],
          );
        const pattern = ctx.property(item, "pattern");
        if (pattern !== undefined && scalarKind !== "string")
          ctx.report(
            "data_type_scalar_constraint_kind",
            "A regular-expression pattern applies to a string scalar.",
            [item.id],
          );
        if (typeof pattern === "string")
          try {
            new RegExp(pattern, "u");
          } catch {
            ctx.report(
              "data_type_pattern",
              "The scalar pattern is not a valid Unicode regular expression.",
              [item.id],
            );
          }
        break;
      }
      case "data-type:record": {
        const fields = ctx.uniqueMembers(item, "data-type:has-field");
        const wireNames = new Map<string, string>();
        for (const field of fields) {
          const wireName = ctx.text(field, "wireName", field.label ?? "");
          const previous = wireNames.get(wireName);
          if (previous)
            ctx.report("data_type_duplicate_wire_name", "Record wire names must be distinct.", [
              item.id,
              previous,
              field.id,
            ]);
          wireNames.set(wireName, field.id);
        }
        break;
      }
      case "data-type:field":
        ctx.owned(item, ["data-type:has-field"]);
        ctx.single(item.id, "data-type:field-type");
        break;
      case "data-type:enum": {
        const values = ctx.uniqueMembers(item, "data-type:has-value"),
          literals = new Map<string, string>();
        const domain = ctx.text(item, "literalDomain", "string");
        for (const value of values) {
          const kind = ctx.text(value, "literalKind", "string"),
            literal = literalValue(kind, ctx.text(value, "literal"));
          if (literal === undefined)
            ctx.report(
              "data_type_literal",
              "Enum literal text must represent its declared literal kind.",
              [value.id],
            );
          if (domain !== "mixed" && kind !== domain && !(domain === "number" && kind === "integer"))
            ctx.report(
              "data_type_literal_domain",
              "Enum value kind must fit the enum's literal domain.",
              [item.id, value.id],
            );
          if (literal !== undefined) {
            const previous = literals.get(literal);
            if (previous)
              ctx.report(
                "data_type_duplicate_literal",
                "An enum cannot declare the same literal twice.",
                [item.id, previous, value.id],
              );
            literals.set(literal, value.id);
          }
        }
        break;
      }
      case "data-type:enum-value":
        ctx.owned(item, ["data-type:has-value"]);
        break;
      case "data-type:alias":
        ctx.single(item.id, "data-type:alias-of");
        break;
      case "data-type:collection": {
        finiteBounds(ctx, item, "minItems", "maxItems");
        const map = ctx.text(item, "collectionKind", "list") === "map";
        if (map) {
          ctx.single(item.id, "data-type:key-type");
          ctx.single(item.id, "data-type:value-type");
        } else ctx.single(item.id, "data-type:item-type");
        for (const forbidden of map ? ["item-type"] : ["key-type", "value-type"])
          if (ctx.outgoing(item.id, `data-type:${forbidden}`).length)
            ctx.report(
              "data_type_collection_slot",
              `${forbidden} does not apply to this collection kind.`,
              [item.id],
            );
        let key = ctx.target(item.id, "data-type:key-type");
        const seen = new Set<string>();
        // Inspect the key's value domain without making opaque aliases identical.
        while (key && ctx.is(key, "data-type:alias") && !seen.has(key.id)) {
          seen.add(key.id);
          key = ctx.target(key.id, "data-type:alias-of");
        }
        if (key && !["data-type:scalar", "data-type:enum"].includes(ctx.canonical(key)))
          ctx.report(
            "data_type_map_key",
            "A transparent map-key alias must resolve to a scalar or enum.",
            [item.id, key.id],
          );
        break;
      }
      case "data-type:union": {
        const variants = ctx.uniqueMembers(item, "data-type:has-variant"),
          tags = new Map<string, string>();
        if (!variants.length)
          ctx.report(
            "data_type_empty_union",
            "Add at least one union variant.",
            [item.id],
            "warning",
          );
        if (ctx.text(item, "unionKind") === "tagged") {
          if (!ctx.text(item, "discriminator").trim())
            ctx.report(
              "data_type_discriminator",
              "A tagged union needs its discriminator field name.",
              [item.id],
              "warning",
            );
          for (const variant of variants) {
            const tag = ctx.text(variant, "tagValue");
            if (!tag)
              ctx.report(
                "data_type_missing_tag",
                "A tagged union variant needs a tag value.",
                [variant.id],
                "warning",
              );
            const previous = tags.get(tag);
            if (tag && previous)
              ctx.report("data_type_duplicate_tag", "Tagged union values must be distinct.", [
                item.id,
                previous,
                variant.id,
              ]);
            tags.set(tag, variant.id);
          }
        }
        break;
      }
      case "data-type:variant":
        ctx.owned(item, ["data-type:has-variant"]);
        ctx.single(item.id, "data-type:variant-type");
        break;
    }
  }
  const aliases = ctx.of("data-type", "alias").map((item) => item.id);
  const cyclic = topologicalRanks(aliases, ctx.rels("data-type", "alias-of")).cyclic;
  if (cyclic.length)
    ctx.report(
      "data_type_alias_cycle",
      "Aliases alone cannot form a cycle. Recursive records and collections remain valid.",
      cyclic,
    );
}
export function validateDataTypes(document: ModelingDocument, profile: ModelingProfile) {
  const ctx = createModelingContext(document, profile);
  checkDataTypes(ctx);
  return ctx.diagnostics;
}
