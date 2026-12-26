import type { DiagramSource, SourceObservation } from "../../app/diagram-source.ts";
import { isObjectHidden } from "../../lib/object-visibility.ts";
import type { ReadObject, StoredObject } from "../../lib/types.ts";
import { canonicalObjectType as domainObjectType } from "../../subsystems/domain-objects/storage.ts";
import { hasGraphAnnotations } from "../../subsystems/knowledge-graph/source.ts";
import {
  type Diagnostic,
  DomainError,
  type JsonValue,
  type ModelDocument,
  type Profile,
  type Relationship,
} from "../contracts.js";
import { hashSource } from "../dot-local/source-files.js";
import { nativeId } from "../dot-local/source-identities.js";
import type { ObjectMergeConflict, ObjectMergeRequest, ObjectMergeValue } from "./contracts.js";
import { canonicalObjectType } from "./equivalence.js";
import type { NativeSourceMergeChange, NativeSourceMergePreview } from "./native-contracts.js";
import { mergeConflictId, mergeJsonValues, mergeValuesEqual, stableMergeJson } from "./values.js";

type Wire = Record<string, JsonValue>;
const record = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);
const pathGet = (value: unknown, path: readonly string[]): unknown =>
  path.reduce<unknown>(
    (value, key) => (record(value) && Object.hasOwn(value, key) ? value[key] : undefined),
    value,
  );
function nullableField(schema: Record<string, unknown>, path: readonly string[]): boolean {
  let field: unknown = schema;
  const dereference = (value: unknown): unknown =>
    record(value) && typeof value.$ref === "string" && value.$ref.startsWith("#/")
      ? pathGet(
          schema,
          value.$ref
            .slice(2)
            .split("/")
            .map((part) => part.replaceAll("~1", "/").replaceAll("~0", "~")),
        )
      : value;
  for (const part of path) field = pathGet(dereference(field), ["properties", part]);
  const permitsNull = (value: unknown): boolean => {
    value = dereference(value);
    return (
      record(value) &&
      (value.type === "null" ||
        (Array.isArray(value.type) && value.type.includes("null")) ||
        ["anyOf", "oneOf"].some(
          (key) => Array.isArray(value[key]) && (value[key] as unknown[]).some(permitsNull),
        ))
    );
  };
  return permitsNull(field);
}
function pathSet(value: Record<string, unknown>, path: readonly string[], next: unknown): void {
  let current = value;
  for (const key of path.slice(0, -1)) {
    if (!record(current[key])) current[key] = {};
    current = current[key] as Record<string, unknown>;
  }
  if (next === undefined) delete current[path.at(-1)!];
  else current[path.at(-1)!] = next;
}
const diagnostic = (code: string, message: string, ...elementIds: string[]): Diagnostic => ({
  code,
  message,
  severity: "error",
  elementIds,
});

export interface NativeSourceMergePlan {
  objects: ReadObject[];
  changes: NativeSourceMergeChange[];
  conflicts: ObjectMergeConflict[];
  diagnostics: Diagnostic[];
  warnings: string[];
  aliases: Record<string, string>;
  summaries: NativeSourceMergePreview[];
}

/** Canonical codecs and workflow guards remain authoritative; diagram display fields are never written back. */
export async function planNativeSources(input: {
  document: ModelDocument;
  profile: Profile;
  native: SourceObservation;
  framework: DiagramSource;
  request: ObjectMergeRequest;
  now: Date;
}): Promise<NativeSourceMergePlan> {
  const { document, profile, native, framework, request, now } = input;
  const result: NativeSourceMergePlan = {
    objects: [...native.objects],
    changes: [],
    conflicts: [],
    diagnostics: [],
    warnings: [],
    aliases: {},
    summaries: [],
  };
  const byNode = new Map(
    native.objects.map((value) => [nativeId(value.type, value.object.id), value]),
  );
  const replacements = new Map<string, { wire: Wire; body: string; action: "update" | "delete" }>();
  const resolutions = request.resolutions ?? {};
  if (
    !native.complete ||
    !native.graph.complete ||
    native.objects.some((value) => value.partial || value.assurance?.complete === false)
  ) {
    result.diagnostics.push(
      diagnostic(
        "OBJECT_MERGE_SOURCE_INCOMPLETE",
        "Repair partial, ambiguous or incomplete native sources before merging; all incoming references must be inspectable.",
      ),
    );
    return result;
  }
  for (const group of request.groups) {
    const ids = [...new Set([group.survivorId, ...group.memberIds])];
    const survivor = document.entities[group.survivorId];
    if (!survivor || ids.some((id) => !document.entities[id])) continue; // Pure core reports identities.
    const type = canonicalObjectType(document, profile, survivor);
    if (
      ids.some(
        (id) => canonicalObjectType(document, profile, document.entities[id]!).key !== type.key,
      )
    )
      continue;
    for (const id of ids) if (id !== group.survivorId) result.aliases[id] = group.survivorId;
    if (type.sourceKind !== "dot-local") continue;
    const records = ids.map((id) => byNode.get(id));
    if (records.some((value) => !value || value.partial || isObjectHidden(value.object))) {
      result.diagnostics.push(
        diagnostic(
          "OBJECT_MERGE_NATIVE_UNAVAILABLE",
          "Every native member must have one complete visible source.",
          ...ids,
        ),
      );
      continue;
    }
    const ordered = records as StoredObject[];
    const keep = ordered[0]!;
    if (ordered.some((value) => value.type !== keep.type)) {
      result.diagnostics.push(
        diagnostic(
          "OBJECT_MERGE_NATIVE_TYPE",
          "Native members must use the same registered source schema.",
          ...ids,
        ),
      );
      continue;
    }
    const wire = ordered.map((value) => framework.encode(value.type, value.object) as Wire);
    // These fields belong to the survivor's durable identity/lifecycle, not mergeable content.
    const intrinsic = new Set(["id", "createdAt", "updatedAt", "archivedAt", "deletedAt"]);
    const stripped = wire.map(
      (value) =>
        Object.fromEntries(Object.entries(value).filter(([key]) => !intrinsic.has(key))) as Wire,
    );
    const definition = framework.definition(keep.type)!;
    const setPaths = definition.relations
      .filter((value) => value.cardinality === "many")
      .map((value) => `relations.${value.path}`);
    setPaths.push("knowledgeGraph.relations", "knowledgeGraph.observations");
    // A managed knowledge-graph identity is tied to its canonical source ID and incarnation.
    const keepIdentity = pathGet(wire[0], ["knowledgeGraph", "entity"]);
    if (
      keepIdentity !== undefined ||
      wire.some((value) => pathGet(value, ["knowledgeGraph", "entity"]) !== undefined)
    ) {
      if (keepIdentity === undefined) {
        result.diagnostics.push(
          diagnostic(
            "OBJECT_MERGE_GRAPH_IDENTITY",
            "Choose the graph-owned object as survivor to preserve its canonical graph identity and instance.",
            ...ids,
          ),
        );
        continue;
      }
      for (const value of stripped)
        if (record(value.knowledgeGraph)) delete value.knowledgeGraph.entity;
      result.warnings.push(
        `Graph identity and incarnation of ${group.survivorId} are retained; incoming instance-qualified links are redirected explicitly.`,
      );
    }
    const merged = mergeJsonValues(
      stripped.map((value, index) => ({
        memberId: ids[index]!,
        label: ordered[index]!.object.title,
        present: true,
        value,
      })),
      { kind: "native", objectId: group.survivorId, resolutions, setPaths },
    );
    result.conflicts.push(...merged.conflicts);
    const next = { ...(merged.value as Wire) };
    for (const key of intrinsic) {
      if (Object.hasOwn(wire[0]!, key)) next[key] = wire[0]![key]!;
      else delete next[key];
    }
    if (keepIdentity !== undefined) pathSet(next, ["knowledgeGraph", "entity"], keepIdentity);
    next.updatedAt = now.toISOString();
    const bodies: ObjectMergeValue[] = ordered.map((value, index) => ({
      memberId: ids[index]!,
      label: value.object.title,
      present: value.body.length > 0,
      ...(value.body.length ? { value: value.body } : {}),
    }));
    const uniqueBodies = [...new Set(ordered.map((value) => value.body).filter(Boolean))];
    if (uniqueBodies.length > 1)
      bodies.push({
        memberId: "merge-combined-bodies",
        label: "Combine all Markdown bodies",
        present: true,
        value: ordered
          .filter(
            (value, index) =>
              value.body && ordered.findIndex((other) => other.body === value.body) === index,
          )
          .map((value) => `## ${value.object.title || value.object.id}\n\n${value.body}`)
          .join("\n\n"),
      });
    const body = mergeJsonValues(bodies, {
      kind: "native",
      objectId: group.survivorId,
      path: ["body"],
      resolutions,
    });
    result.conflicts.push(...body.conflicts);
    if (body.present && typeof body.value !== "string") {
      result.diagnostics.push(
        diagnostic(
          "OBJECT_MERGE_MARKDOWN_INVALID",
          "A Markdown body must be a string.",
          group.survivorId,
        ),
      );
      continue;
    }
    replacements.set(group.survivorId, {
      wire: next,
      body: body.present ? (body.value as string) : "",
      action: "update",
    });
    for (const id of ids.slice(1)) {
      const value = byNode.get(id)!;
      replacements.set(id, {
        wire: framework.encode(value.type, value.object) as Wire,
        body: value.body,
        action: "delete",
      });
    }
  }
  const resolveTarget = (type: string, id: string, instance?: unknown) => {
    const nativeTarget = byNode.get(nativeId(type, id));
    const graphId = nativeTarget ? nativeId(type, id) : type.startsWith("node:") ? id : undefined;
    const targetId = graphId && result.aliases[graphId];
    if (!targetId) return;
    if (!nativeTarget) {
      const original = document.entities[id],
        target = document.entities[targetId];
      if (
        instance !== undefined ||
        !original ||
        !target ||
        domainObjectType("entity", original, profile) !== type.slice(5)
      )
        return;
      return { type: `node:${domainObjectType("entity", target, profile)}`, id: targetId };
    }
    const currentInstance = pathGet(nativeTarget.object, ["knowledgeGraph", "entity", "instance"]);
    if (currentInstance !== instance) return;
    const target = byNode.get(targetId)!;
    const targetInstance = pathGet(target.object, ["knowledgeGraph", "entity", "instance"]);
    return {
      type: target.type,
      id: target.object.id,
      ...(targetInstance !== undefined ? { instance: targetInstance } : {}),
    };
  };
  const selfReference = (
    objectId: string,
    path: string[],
    old: unknown,
    value: unknown,
  ): boolean => {
    const id = mergeConflictId("native", objectId, path),
      resolution = resolutions[id];
    const resolved = resolution?.choice === "drop" || resolution?.choice === "retain";
    result.conflicts.push({
      id,
      kind: "native",
      code: "MERGED_SELF_REFERENCE",
      objectId,
      path,
      message:
        "This native relationship becomes a self-reference after merging. Choose whether to retain or remove it.",
      values: [
        { memberId: objectId, label: "Before", present: true, value: old as JsonValue },
        { memberId: "merge-after", label: "After", present: true, value: value as JsonValue },
      ],
      allowedChoices: ["retain", "drop"],
      resolved,
      ...(resolution ? { resolution } : {}),
    });
    return resolution?.choice === "drop";
  };
  for (const source of native.objects) {
    if (source.partial) continue;
    const graphId = nativeId(source.type, source.object.id);
    if (replacements.get(graphId)?.action === "delete") continue;
    const original = framework.encode(source.type, source.object) as Wire;
    const next = structuredClone(replacements.get(graphId)?.wire ?? original);
    const definition = framework.definition(source.type)!;
    for (const relation of definition.relations) {
      const path = ["relations", ...relation.path.split(".")],
        value = pathGet(next, path);
      const targets = typeof value === "string" ? [value] : Array.isArray(value) ? value : [];
      const oldValue = pathGet(original, path),
        oldTargets = Array.isArray(oldValue) ? oldValue : [oldValue];
      const rewritten = targets.flatMap((target) => {
        if (typeof target !== "string") return [target];
        const alias = result.aliases[nativeId(relation.targetType, target)];
        const destination = alias ? byNode.get(alias) : undefined;
        const targetId = destination?.type === relation.targetType ? destination.object.id : target;
        if (
          nativeId(relation.targetType, targetId) === graphId &&
          !oldTargets.includes(source.object.id) &&
          selfReference(graphId, [...path, target], target, targetId)
        )
          return [];
        return [targetId];
      });
      if (!mergeValuesEqual(targets, rewritten))
        pathSet(
          next,
          path,
          relation.cardinality === "many"
            ? [...new Set(rewritten)]
            : (rewritten[0] ?? (nullableField(definition.schema, path) ? null : undefined)),
        );
    }
    const actualDefinition = framework.definitions.find((value) => value.name === source.type)!;
    if (hasGraphAnnotations(actualDefinition)) {
      const relations = pathGet(next, ["knowledgeGraph", "relations"]);
      if (Array.isArray(relations)) {
        const rewritten = relations.flatMap((relation: unknown) => {
          if (!record(relation) || !record(relation.target)) return [relation];
          const { type, id, instance } = relation.target;
          if (typeof type !== "string" || typeof id !== "string") return [relation];
          const target = resolveTarget(type, id, instance) ?? relation.target;
          const originalRelations = pathGet(original, ["knowledgeGraph", "relations"]);
          const existingSelf =
            Array.isArray(originalRelations) &&
            originalRelations.some(
              (value) =>
                record(value) &&
                record(value.target) &&
                value.relationType === relation.relationType &&
                value.target.type === source.type &&
                value.target.id === source.object.id,
            );
          if (
            typeof target.type === "string" &&
            typeof target.id === "string" &&
            nativeId(target.type, target.id) === graphId &&
            !existingSelf &&
            selfReference(
              graphId,
              ["knowledgeGraph", "relations", String(relation.relationType), type, id],
              relation.target,
              target,
            )
          )
            return [];
          return [{ ...relation, target }];
        });
        pathSet(
          next,
          ["knowledgeGraph", "relations"],
          [...new Map(rewritten.map((value) => [stableMergeJson(value), value])).values()],
        );
      }
    }
    if (!mergeValuesEqual(original, next)) {
      next.updatedAt = now.toISOString();
      replacements.set(graphId, {
        wire: next,
        body: replacements.get(graphId)?.body ?? source.body,
        action: "update",
      });
    }
  }
  for (const [graphId, change] of replacements) {
    const source = byNode.get(graphId)!;
    if (source.partial) continue;
    try {
      const object = framework.decode(source.type, change.wire);
      const guarded = await framework.guardChange(
        source.type,
        source.object.id,
        source.checksum,
        change.action === "delete" ? { delete: true } : { object, body: change.body },
        now,
      );
      const candidate =
        "delete" in guarded
          ? undefined
          : framework.candidate(source.type, guarded.object, guarded.body, source.path);
      const wire = candidate ? framework.encode(source.type, candidate.object) : undefined;
      result.changes.push({
        type: source.type,
        id: source.object.id,
        path: source.path,
        expectedChecksum: source.checksum,
        action: change.action,
        ...(change.action === "update" ? { object: change.wire, body: change.body } : {}),
        contents: candidate?.raw ?? null,
      });
      result.objects = result.objects.filter((value) => value.path !== source.path);
      if (candidate) result.objects.push({ ...candidate, checksum: hashSource(candidate.raw) });
      result.summaries.push({
        type: source.type,
        id: source.object.id,
        path: source.path,
        action: change.action === "delete" && candidate ? "soft-delete" : change.action,
        before: framework.encode(source.type, source.object),
        after: wire ?? null,
        bodyBefore: source.body,
        bodyAfter: candidate?.body ?? null,
      });
    } catch (error) {
      result.diagnostics.push(
        diagnostic(
          error instanceof DomainError
            ? error.code
            : record(error) && typeof error.code === "string"
              ? error.code
              : "OBJECT_MERGE_NATIVE_INVALID",
          error instanceof Error
            ? error.message
            : "The native schema or workflow rejected this change.",
          graphId,
        ),
      );
    }
  }
  return result;
}

/** Native relation IDs are derived from the source field; map by that semantic identity after rewriting. */
export function nativeRelationshipAliases(
  before: ModelDocument,
  after: ModelDocument,
  nativeIds: ReadonlySet<string>,
  aliases: Readonly<Record<string, string>>,
): Record<string, string | null> {
  const key = (edge: Relationship, remap: boolean) =>
    stableMergeJson([
      edge.type,
      remap ? (aliases[edge.sourceId] ?? edge.sourceId) : edge.sourceId,
      remap ? (aliases[edge.targetId] ?? edge.targetId) : edge.targetId,
      edge.sourcePortId ?? null,
      edge.targetPortId ?? null,
      edge.label ?? null,
      edge.properties.verb ?? null,
    ]);
  const next = new Map(
    Object.values(after.relationships).map((edge) => [key(edge, false), edge.id]),
  );
  return Object.fromEntries(
    [...nativeIds].flatMap((id) => {
      const edge = before.relationships[id];
      if (!edge) return [];
      const target = next.get(key(edge, true)) ?? null;
      return target === id ? [] : [[id, target]];
    }),
  );
}
