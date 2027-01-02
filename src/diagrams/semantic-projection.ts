import { poolMemberships } from "../subsystems/bpmn/membership.ts";
import { canonicalObjectType } from "../subsystems/domain-objects/storage.ts";
import { objectReference, parseObjectReference } from "../subsystems/object-reference-values.ts";
import {
  authoredPredicateId,
  fieldPredicateId,
  nativePredicateId,
  isNativeSemanticType as nativeType,
  semanticFieldId,
  semanticPropertyValue,
  semanticStatementId,
} from "../subsystems/semantics/catalog.ts";
import type { AssertionValue } from "../subsystems/semantics/contracts.ts";
import type {
  SemanticObject,
  SemanticOrigin,
  SemanticProjection,
  SemanticStatement,
} from "../subsystems/semantics/read-contracts.ts";
import type { Entity, ModelDocument, Profile } from "./contracts.js";
import { relationObjectSourceId } from "./relation-object-identity.js";
import { sha256Hex } from "./sha256.js";

export function semanticEntityReference(
  entity: Entity,
  profile: Profile,
  document?: ModelDocument,
): string {
  const definition = profile.nodeTypes.find((type) => type.id === entity.type);
  if (
    nativeType(definition) &&
    typeof entity.properties.sourceType === "string" &&
    typeof entity.properties.sourceId === "string"
  )
    return objectReference({ type: entity.properties.sourceType, id: entity.properties.sourceId });
  if (
    document &&
    canonicalObjectType("entity", entity, profile) === "universal:relation" &&
    relationObjectSourceId(entity) !== undefined
  ) {
    const edge = document.relationships[relationObjectSourceId(entity) ?? ""];
    if (edge)
      return objectReference({
        type: `edge:${canonicalObjectType("relationship", edge, profile)}`,
        id: edge.id,
      });
  }
  return objectReference({
    type: `node:${canonicalObjectType("entity", entity, profile)}`,
    id: entity.id,
  });
}

const scalar = (value: unknown): value is string | number | boolean =>
  typeof value === "string" ||
  typeof value === "boolean" ||
  (typeof value === "number" && Number.isFinite(value));
/** Bounded pure read projection usable by the UI and MCP. It never mutates the model. */
export function projectModelStatements(
  document: ModelDocument,
  profile: Profile,
  maximum = 10_000,
): SemanticProjection {
  const objects: SemanticObject[] = [];
  const statements: SemanticStatement[] = [];
  const issues: SemanticProjection["issues"] = [];
  const refs = new Map<string, string>();
  let inspected = 0;
  let truncated = false;
  const add = (statement: SemanticStatement) => {
    if (statements.length >= maximum) {
      truncated = true;
      return;
    }
    statements.push(statement);
  };
  const originFor = (entity: Entity): SemanticOrigin => {
    const native =
      typeof entity.properties.sourceType === "string" &&
      typeof entity.properties.sourceId === "string" &&
      profile.nodeTypes.some((t) => t.id === entity.type && t.sourceKind === "dot-local");
    const definition = profile.nodeTypes.find((t) => t.id === entity.type);
    const owner = definition?.systemId ?? profile.id;
    return {
      owner,
      sourceKind: native ? "native" : definition?.special === "view" ? "projection" : "modeled",
      modelId: document.id,
      sourceRef: semanticEntityReference(entity, profile, document),
      ...(native && typeof entity.properties.sourcePath === "string"
        ? { path: entity.properties.sourcePath }
        : {}),
      ...(native && typeof entity.properties.sourceChecksum === "string"
        ? { checksum: entity.properties.sourceChecksum }
        : {}),
    };
  };
  for (const entity of Object.values(document.entities)) {
    if (inspected++ >= maximum) {
      truncated = true;
      break;
    }
    const reference = semanticEntityReference(entity, profile, document);
    if (
      canonicalObjectType("entity", entity, profile) === "universal:relation" &&
      !reference.startsWith("dot-local://object/edge%3A")
    ) {
      issues.push({
        code: "SEMANTIC_RELATION_SOURCE_UNAVAILABLE",
        message: "A relation-object pointer has no verified backing edge identity.",
        reference,
        severity: "warning",
      });
      continue;
    }
    refs.set(entity.id, reference);
    // The node-shaped relation pointer is the same existing edge, never another fact owner.
    if (reference.startsWith("dot-local://object/edge%3A")) continue;
    const origin = originFor(entity);
    const type =
      origin.sourceKind === "native"
        ? String(entity.properties.sourceType)
        : canonicalObjectType("entity", entity, profile);
    objects.push({
      reference,
      kind: origin.sourceKind === "native" ? "object" : "node",
      type,
      id: origin.sourceKind === "native" ? String(entity.properties.sourceId) : entity.id,
      label: entity.label,
      origin,
    });
    if (origin.sourceKind === "native" && entity.properties.sourcePartial === true) {
      issues.push({
        code: "SEMANTIC_SOURCE_PARTIAL",
        message: "The object's source is partial; its fields are not asserted.",
        reference,
        severity: "warning",
      });
      continue;
    }
    for (const [field, value] of Object.entries(entity.properties)) {
      if (
        !scalar(value) ||
        (origin.sourceKind === "native" && field.startsWith("source")) ||
        field.startsWith("safeModeled") ||
        field === "relationshipId"
      )
        continue;
      const predicate = fieldPredicateId(type, field),
        object = semanticPropertyValue(
          value,
          profile.nodeTypes.find((value) => value.id === entity.type)?.properties?.[field],
        );
      add({
        id: semanticFieldId(reference, predicate),
        subject: reference,
        predicate,
        object,
        origin: {
          ...origin,
          fieldPath: `${origin.sourceKind === "native" ? "" : "properties."}${field}`,
        },
      });
    }
  }
  for (const membership of poolMemberships(document, profile)) {
    const subject = refs.get(membership.memberId);
    if (!subject) continue;
    if (membership.basis === "ambiguous") {
      issues.push({
        code: "SEMANTIC_BPMN_POOL_AMBIGUOUS",
        message: "Pool membership is ambiguous in the canonical BPMN scope fields.",
        reference: subject,
        severity: "warning",
      });
      continue;
    }
    const target = membership.poolId && refs.get(membership.poolId);
    if (!target) continue;
    const derivedFrom = membership.sourceFields.flatMap((field) => {
      const source = refs.get(field.entityId),
        entity = document.entities[field.entityId];
      return source && entity
        ? [
            semanticFieldId(
              source,
              fieldPredicateId(canonicalObjectType("entity", entity, profile), field.field),
            ),
          ]
        : [];
    });
    if (derivedFrom.length > 32) {
      issues.push({
        code: "SEMANTIC_BPMN_PROVENANCE_LIMIT",
        message:
          "Pool membership provenance exceeds the bounded assertion budget; inspect the canonical scope fields.",
        reference: subject,
        severity: "warning",
      });
      truncated = true;
      continue;
    }
    const predicate = "bpmn:member-of-pool",
      object: AssertionValue = { kind: "reference", reference: target };
    add({
      id: semanticStatementId(subject, predicate, object),
      subject,
      predicate,
      object,
      origin: { owner: "bpmn", sourceKind: "projection", modelId: document.id, sourceRef: subject },
      annotation: {
        origin: "inferred",
        derivedFrom,
        rule: { id: "bpmn:resolved-pool-membership", version: "1" },
        reason: `Resolved from canonical scope fields (${membership.basis}); geometry is not membership.`,
      },
    });
  }
  for (const edge of Object.values(document.relationships)) {
    if (inspected++ >= maximum) {
      truncated = true;
      break;
    }
    const source = refs.get(edge.sourceId),
      target = refs.get(edge.targetId);
    if (!source || !target) {
      issues.push({
        code: "SEMANTIC_TARGET_UNRESOLVED",
        message: "A relationship endpoint is unavailable in this bounded model observation.",
        statementId: edge.id,
        severity: "warning",
      });
      continue;
    }
    const type = canonicalObjectType("relationship", edge, profile);
    const definition = profile.edgeTypes.find((t) => t.id === edge.type);
    const sourceEntity = document.entities[edge.sourceId];
    if (!sourceEntity) continue;
    const workSlot =
      definition?.systemId === "integration" && definition.sourceKind === "dot-local"
        ? (
            {
              implements: "intentRefs.implements",
              investigates: "intentRefs.investigates",
              verifies: "intentRefs.verifies",
              constrains: "intentRefs.constrains",
              "queued-in": "task.queueId",
              "requires-to-finish": "task.requiresToFinish",
              "related-work": "task.relatesTo",
            } as Record<string, string>
          )[definition.localTypeId ?? ""]
        : undefined;
    const field =
      workSlot ??
      (edge.sourcePortId?.startsWith("relations.") ? edge.sourcePortId.slice(10) : undefined);
    const native =
      definition?.sourceKind === "dot-local" &&
      field &&
      typeof sourceEntity.properties.sourceType === "string";
    const verb =
      definition?.universalKind === "custom" && typeof edge.properties.verb === "string"
        ? edge.properties.verb
        : undefined;
    const sourceAddress = parseObjectReference(source),
      targetAddress = parseObjectReference(target);
    // Match the source projector's exact identity, rather than treating every custom edge from a native node as native-owned.
    const nativeGeneric =
      verb !== undefined &&
      originFor(sourceEntity).sourceKind === "native" &&
      sourceAddress?.kind === "object" &&
      targetAddress?.kind === "object" &&
      edge.id ===
        `relation-${sha256Hex(new TextEncoder().encode(JSON.stringify([sourceAddress.type, sourceAddress.id, JSON.stringify(["knowledgeGraph.relations", verb, null]), targetAddress.type, targetAddress.id]))).slice(0, 40)}`;
    if (
      verb !== undefined &&
      !nativeGeneric &&
      originFor(sourceEntity).sourceKind === "native" &&
      /^relation-[a-f0-9]{40}$/.test(edge.id)
    ) {
      issues.push({
        code: "SEMANTIC_SOURCE_PROJECTION_UNRESOLVED",
        message:
          "This source-derived generic edge carries an instance-qualified identity not available in the model projection. Read its native source assertion to verify the instance.",
        statementId: edge.id,
        severity: "warning",
      });
      continue;
    }
    if (
      (native || nativeGeneric) &&
      (sourceEntity.properties.sourcePartial === true ||
        document.entities[edge.targetId]?.properties.sourcePartial === true)
    )
      continue;
    const predicate = native
      ? nativePredicateId(String(sourceEntity.properties.sourceType), field)
      : verb !== undefined
        ? authoredPredicateId(verb)
        : type;
    const reference = objectReference({ type: `edge:${type}`, id: edge.id });
    const object: AssertionValue = { kind: "reference", reference: target };
    const origin: SemanticOrigin = native
      ? { ...originFor(sourceEntity), fieldPath: workSlot ? field : `relations.${field}` }
      : nativeGeneric
        ? { ...originFor(sourceEntity), fieldPath: "knowledgeGraph.relations" }
        : {
            owner: definition?.systemId ?? profile.id,
            sourceKind: "modeled",
            sourceRef: reference,
            modelId: document.id,
          };
    const id = native || nativeGeneric ? semanticStatementId(source, predicate, object) : reference;
    add({
      id,
      subject: source,
      predicate,
      object,
      origin,
      ...(edge.assertion ? { annotation: edge.assertion } : {}),
    });
    objects.push({
      reference,
      kind: "edge",
      type,
      id: edge.id,
      label: edge.label ?? definition?.label ?? edge.id,
      origin,
    });
    if (native || nativeGeneric) continue;
    for (const [field, value] of Object.entries(edge.properties))
      if (scalar(value) && !field.startsWith("safeModeled")) {
        const property = fieldPredicateId(type, field),
          propertyObject = semanticPropertyValue(value, definition?.properties?.[field]);
        add({
          id: semanticFieldId(reference, property),
          subject: reference,
          predicate: property,
          object: propertyObject,
          origin: { ...origin, fieldPath: `properties.${field}` },
        });
      }
  }
  return {
    objects,
    statements,
    issues: issues.slice(0, 100),
    inspected: Math.min(inspected, maximum),
    truncated,
  };
}
