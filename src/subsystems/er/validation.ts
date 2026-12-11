import {
  createModelingContext,
  type ModelingContext,
  type ModelingDocument,
  type ModelingNode,
  type ModelingProfile,
  validateMultiplicity,
} from "../data-type/modeling-context.ts";
import { dataTypeCompatibility } from "../data-type/validation.ts";

export function checkEr(ctx: ModelingContext): void {
  const entityOfAttribute = (item: ModelingNode) => ctx.parent(item.id, ["er:owns-attribute"]);
  const entityOfKey = (item: ModelingNode) => ctx.parent(item.id, ["er:owns-key"]);
  for (const entity of ctx.of("er", "entity")) {
    ctx.uniqueMembers(entity, "er:owns-attribute");
    const keys = ctx.children(entity.id, "er:owns-key"),
      primary = keys.filter((key) => ctx.text(key, "kind") === "primary");
    if (primary.length > 1)
      ctx.report("er_multiple_primary_keys", "An entity can declare at most one primary key.", [
        entity.id,
        ...primary.map((item) => item.id),
      ]);
    for (const kind of ["er:owns-key", "er:owns-foreign-key"]) {
      const names = new Map<string, string>();
      for (const member of ctx.children(entity.id, kind)) {
        const previous = names.get(member.label ?? "");
        if (previous)
          ctx.report(
            "er_duplicate_constraint_name",
            "Key names must be distinct within their kind and entity.",
            [entity.id, previous, member.id],
          );
        names.set(member.label ?? "", member.id);
      }
    }
  }
  for (const attribute of ctx.of("er", "attribute")) {
    ctx.owned(attribute, ["er:owns-attribute"]);
    ctx.single(attribute.id, "er:attribute-type");
  }
  for (const key of ctx.of("er", "key")) {
    const owner = ctx.owned(key, ["er:owns-key"]),
      members = ctx.uniqueMembers(key, "er:has-key-member", false);
    if (!members.length)
      ctx.report("er_empty_key", "Choose at least one key attribute.", [key.id], "warning");
    const attributes = new Set<string>();
    for (const member of members) {
      const attribute = ctx.target(member.id, "er:key-member-attribute");
      if (!attribute) continue;
      if (attributes.has(attribute.id))
        ctx.report("er_duplicate_key_attribute", "A composite key selects each attribute once.", [
          key.id,
          attribute.id,
        ]);
      attributes.add(attribute.id);
      const attributeOwner = entityOfAttribute(attribute);
      if (owner && attributeOwner && owner.id !== attributeOwner.id)
        ctx.report("er_key_attribute_scope", "Key attributes must belong to the key's entity.", [
          key.id,
          member.id,
          attribute.id,
        ]);
      if (ctx.text(key, "kind") === "primary" && ctx.property(attribute, "nullable") === true)
        ctx.report("er_nullable_primary_key", "Primary-key attributes cannot be nullable.", [
          key.id,
          attribute.id,
        ]);
    }
  }
  for (const member of ctx.of("er", "key-member")) {
    ctx.owned(member, ["er:has-key-member"]);
    ctx.single(member.id, "er:key-member-attribute");
  }
  for (const fk of ctx.of("er", "foreign-key")) {
    const owner = ctx.owned(fk, ["er:owns-foreign-key"]),
      key = ctx.single(fk.id, "er:references-key");
    const mappings = ctx.uniqueMembers(fk, "er:has-foreign-key-member", false);
    const targets = key
      ? ctx
          .children(key.id, "er:has-key-member")
          .sort((a, b) => ctx.number(a, "ordinal") - ctx.number(b, "ordinal"))
      : [];
    const sourceIds = new Set<string>(),
      targetIds = new Set<string>();
    if (!mappings.length || (key && mappings.length !== targets.length))
      ctx.report(
        "er_incomplete_foreign_key",
        "Map each referenced key member to one source attribute in key order.",
        [fk.id],
        "warning",
      );
    for (const [index, mapping] of mappings.entries()) {
      const source = ctx.target(mapping.id, "er:source-attribute"),
        target = ctx.target(mapping.id, "er:target-key-member");
      if (source) {
        const sourceOwner = entityOfAttribute(source);
        if (owner && sourceOwner && owner.id !== sourceOwner.id)
          ctx.report(
            "er_foreign_key_source_scope",
            "Foreign-key source attributes must belong to its entity.",
            [fk.id, source.id],
          );
        if (sourceIds.has(source.id))
          ctx.report(
            "er_duplicate_foreign_key_source",
            "Each source attribute appears once in a composite foreign key.",
            [fk.id, source.id],
          );
        sourceIds.add(source.id);
      }
      if (target) {
        const targetKey = ctx.parent(target.id, ["er:has-key-member"]);
        if (key && targetKey && key.id !== targetKey.id)
          ctx.report(
            "er_foreign_key_target_scope",
            "Each mapping must target a member of the referenced key.",
            [fk.id, target.id],
          );
        if (targetIds.has(target.id))
          ctx.report("er_duplicate_foreign_key_target", "Each target key member is mapped once.", [
            fk.id,
            target.id,
          ]);
        targetIds.add(target.id);
        if (mappings.length === targets.length && targets[index]?.id !== target.id)
          ctx.report(
            "er_foreign_key_order",
            "Foreign-key mappings preserve the referenced key's authored member order.",
            [fk.id, mapping.id, target.id],
          );
      }
      const targetAttribute = target && ctx.target(target.id, "er:key-member-attribute");
      if (source && targetAttribute) {
        const compatibility = dataTypeCompatibility(
          ctx,
          ctx.target(source.id, "er:attribute-type"),
          ctx.target(targetAttribute.id, "er:attribute-type"),
        );
        if (compatibility === "incompatible")
          ctx.report("er_foreign_key_type", "Mapped attributes have incompatible scalar types.", [
            mapping.id,
            source.id,
            targetAttribute.id,
          ]);
        if (compatibility === "unknown")
          ctx.report(
            "er_foreign_key_type_unverified",
            "Type compatibility needs review; distinct type declarations are not automatically equivalent.",
            [mapping.id, source.id, targetAttribute.id],
            "warning",
          );
      }
    }
    const actions = [
      ctx.text(fk, "onDelete", "unspecified"),
      ctx.text(fk, "onUpdate", "unspecified"),
    ];
    if (
      actions.some((action) => action !== "unspecified") &&
      owner &&
      (ctx.text(owner, "modelLevel") !== "physical" ||
        ctx.text(owner, "storageFamily") !== "relational")
    )
      ctx.report(
        "er_physical_action",
        "Referential actions require a physical relational source model.",
        [fk.id, owner.id],
      );
    if (actions.includes("set-null"))
      for (const sourceId of sourceIds) {
        const attribute = ctx.document.entities[sourceId];
        if (attribute && !ctx.property(attribute, "nullable"))
          ctx.report("er_set_null_nonnullable", "SET NULL requires nullable source attributes.", [
            fk.id,
            sourceId,
          ]);
      }
    for (const link of ctx.outgoing(fk.id, "er:implements-relationship")) {
      const pointer = ctx.document.entities[link.targetId];
      const relationId = pointer?.properties.relationshipId;
      const relation =
        typeof relationId === "string" ? ctx.document.relationships[relationId] : undefined;
      const targetOwner = key && entityOfKey(key);
      if (!relation || !ctx.is(relation, "er:relationship"))
        ctx.report(
          "er_relation_pointer",
          "A foreign-key refinement must point to a canonical ER relationship.",
          [link.id, link.targetId],
        );
      else if (
        owner &&
        targetOwner &&
        !(
          (relation.sourceId === owner.id && relation.targetId === targetOwner.id) ||
          (relation.targetId === owner.id && relation.sourceId === targetOwner.id)
        )
      )
        ctx.report(
          "er_refinement_endpoints",
          "The logical relation must join the foreign-key owner and referenced-key owner.",
          [link.id, relation.id, fk.id],
        );
    }
  }
  for (const member of ctx.of("er", "foreign-key-member")) {
    ctx.owned(member, ["er:has-foreign-key-member"]);
    ctx.single(member.id, "er:source-attribute");
    ctx.single(member.id, "er:target-key-member");
  }
  for (const edge of ctx.rels("er", "relationship")) {
    validateMultiplicity(ctx, edge, "sourceLower", "sourceUpper");
    validateMultiplicity(ctx, edge, "targetLower", "targetUpper");
  }
}
export function validateEr(document: ModelingDocument, profile: ModelingProfile) {
  const ctx = createModelingContext(document, profile);
  checkEr(ctx);
  return ctx.diagnostics;
}
