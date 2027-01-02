import { DomainError, type ModelDocument } from "../contracts.js";
import type { SourceObject } from "../dot-local/storage-contracts.js";
import { digest, equal } from "./canonical.js";
import type {
  EvolutionDiff,
  EvolutionDifference,
  EvolutionValue,
  MergeConflict,
  MergeResolution,
} from "./contracts.js";
import { record } from "./recipe-helpers.js";

const slot = (object: unknown, key: string): EvolutionValue =>
  record(object) && Object.hasOwn(object, key)
    ? { exists: true, value: object[key] }
    : { exists: false };
const same = (a: EvolutionValue, b: EvolutionValue) =>
  a.exists === b.exists && (!a.exists || equal(a.value, b.value));
function layer(
  kind: EvolutionDifference["objectKind"],
  path: string[],
): EvolutionDifference["layer"] {
  if (kind === "entity" || kind === "relationship") return "semantic";
  if (kind === "model") return "definition";
  if (path[0] === "nodes" || path[0] === "edges") {
    if (
      path.length < 3 ||
      ["id", "entityId", "relationshipId", "sourceOccurrenceId", "targetOccurrenceId"].includes(
        path[2]!,
      )
    )
      return "membership";
    return "geometry";
  }
  if (path[0] === "nodeHints" || path[0] === "layout" || path[0] === "allLayout") return "geometry";
  if (path[0] === "sourceMembership") return "membership";
  return "definition";
}
function boundedPush<T>(rows: T[], value: T, max: number) {
  if (rows.length >= max)
    throw new DomainError(
      "EVOLUTION_DIFF_LIMIT",
      "The comparison exceeds its change limit. Choose a smaller scope.",
      [],
      413,
    );
  rows.push(value);
}
function semanticValue(value: unknown): unknown {
  if (
    !record(value) ||
    !record(value.properties) ||
    typeof value.properties.sourceType !== "string"
  )
    return value;
  const copy = structuredClone(value);
  delete (copy.properties as Record<string, unknown>).sourceChecksum;
  delete (copy.properties as Record<string, unknown>).sourcePath;
  return copy;
}
export function diffDocuments(
  before: ModelDocument,
  after: ModelDocument,
  maxChanges = 200000,
): EvolutionDiff {
  const changes: EvolutionDifference[] = [],
    counts = { semantic: 0, membership: 0, geometry: 0, definition: 0 };
  const walk = (
    a: EvolutionValue,
    b: EvolutionValue,
    objectKind: EvolutionDifference["objectKind"],
    objectId: string,
    path: string[],
  ) => {
    if (same(a, b)) return;
    if (a.exists && b.exists && record(a.value) && record(b.value)) {
      for (const key of [...new Set([...Object.keys(a.value), ...Object.keys(b.value)])].sort())
        walk(slot(a.value, key), slot(b.value, key), objectKind, objectId, [...path, key]);
      return;
    }
    const group = layer(objectKind, path);
    boundedPush(
      changes,
      {
        id: digest([objectKind, objectId, path]).slice(0, 24),
        layer: group,
        objectKind,
        objectId,
        action: !a.exists ? "add" : !b.exists ? "remove" : "change",
        path,
        before: a,
        after: b,
      },
      maxChanges,
    );
    counts[group]++;
  };
  for (const [collection, kind] of [
    ["entities", "entity"],
    ["relationships", "relationship"],
    ["views", "view"],
  ] as const) {
    for (const id of [
      ...new Set([...Object.keys(before[collection]), ...Object.keys(after[collection])]),
    ].sort()) {
      const a = slot(before[collection], id),
        b = slot(after[collection], id);
      if (kind !== "view") {
        if (a.exists) a.value = semanticValue(a.value);
        if (b.exists) b.value = semanticValue(b.value);
      }
      walk(a, b, kind, id, []);
    }
  }
  for (const key of ["name", "profile", "systems", "flexCardTypes"] as const)
    walk(slot(before, key), slot(after, key), "model", before.id, [key]);
  walk(slot(before, "allLayout"), slot(after, "allLayout"), "view", "@all", ["allLayout"]);
  return { changes, counts, complete: true };
}
/** Native records contain authoritative facts not all projected as scalar graph properties. */
export function diffNativeSources(
  document: ModelDocument,
  before: Record<string, SourceObject>,
  after: Record<string, SourceObject>,
  maxChanges = 200000,
): EvolutionDiff {
  const fake = (sources: Record<string, SourceObject>): ModelDocument => ({
    ...structuredClone(document),
    views: {},
    relationships: {},
    allLayout: undefined,
    entities: Object.fromEntries(
      Object.entries(sources).map(([id, source]) => [
        id,
        {
          id,
          type: "captured-native",
          label: id,
          properties: {},
          metadata: {
            nativeSource: source.object as import("../contracts.js").ObjectMetadata,
            nativeBody: source.body,
          },
        },
      ]),
    ),
  });
  const diff = diffDocuments(fake(before), fake(after), maxChanges);
  return {
    ...diff,
    changes: diff.changes.map((change) => ({
      ...change,
      id: `native-${change.id}`,
      path: change.path[0] === "metadata" ? change.path.slice(1) : ["nativeSource", ...change.path],
    })),
  };
}
export function combineDiffs(
  first: EvolutionDiff,
  second: EvolutionDiff,
  maxChanges = 200000,
): EvolutionDiff {
  if (first.changes.length + second.changes.length > maxChanges)
    throw new DomainError(
      "EVOLUTION_DIFF_LIMIT",
      "The comparison exceeds its change limit. Choose a smaller scope.",
      [],
      413,
    );
  return {
    changes: [...first.changes, ...second.changes],
    counts: {
      semantic: first.counts.semantic + second.counts.semantic,
      membership: first.counts.membership + second.counts.membership,
      geometry: first.counts.geometry + second.counts.geometry,
      definition: first.counts.definition + second.counts.definition,
    },
    complete: true,
  };
}
export interface ThreeWayResult {
  document: ModelDocument;
  conflicts: MergeConflict[];
  unresolvedConflictIds: string[];
}
export function mergeDocuments(
  baseline: ModelDocument,
  current: ModelDocument,
  scenario: ModelDocument,
  resolutions: Record<string, MergeResolution> = {},
  maxChanges = 200000,
): ThreeWayResult {
  const document = structuredClone(current),
    conflicts: MergeConflict[] = [],
    unresolvedConflictIds: string[] = [],
    used = new Set<string>();
  const structural = new Set<string>();
  // A new/retargeted relationship conflicts with deleting its endpoint on the other side,
  // even when the endpoint's own fields were not edited. Expose both decisions together.
  for (const [side, other] of [
    [current, scenario],
    [scenario, current],
  ] as const)
    for (const relation of Object.values(side.relationships)) {
      if (equal(baseline.relationships[relation.id], relation)) continue;
      for (const endpoint of [relation.sourceId, relation.targetId])
        if (baseline.entities[endpoint] && side.entities[endpoint] && !other.entities[endpoint]) {
          structural.add(`entity\0${endpoint}`);
          structural.add(`relationship\0${relation.id}`);
        }
    }
  const merge = (
    base: EvolutionValue,
    live: EvolutionValue,
    target: EvolutionValue,
    kind: EvolutionDifference["objectKind"],
    id: string,
    path: string[],
  ): EvolutionValue => {
    const forced = path.length === 0 && structural.has(`${kind}\0${id}`);
    if (!forced && (same(target, base) || same(live, target))) return structuredClone(live);
    if (!forced && same(live, base)) return structuredClone(target);
    if (
      !forced &&
      base.exists &&
      live.exists &&
      target.exists &&
      record(base.value) &&
      record(live.value) &&
      record(target.value)
    ) {
      const result: [string, unknown][] = [];
      for (const key of [
        ...new Set([
          ...Object.keys(base.value),
          ...Object.keys(live.value),
          ...Object.keys(target.value),
        ]),
      ].sort()) {
        const value = merge(
          slot(base.value, key),
          slot(live.value, key),
          slot(target.value, key),
          kind,
          id,
          [...path, key],
        );
        if (value.exists) result.push([key, value.value]);
      }
      return { exists: true, value: Object.fromEntries(result) };
    }
    const conflict: MergeConflict = {
      id: digest([kind, id, path]).slice(0, 24),
      layer: layer(kind, path),
      objectKind: kind,
      objectId: id,
      path,
      baseline: base,
      current: live,
      scenario: target,
      reason: forced
        ? "delete-modify"
        : !base.exists
          ? "add-add"
          : !live.exists || !target.exists
            ? "delete-modify"
            : "both-changed",
    };
    boundedPush(conflicts, conflict, maxChanges);
    const resolution = resolutions[conflict.id];
    if (!resolution) {
      unresolvedConflictIds.push(conflict.id);
      return structuredClone(live);
    }
    used.add(conflict.id);
    if (resolution.choice === "current") return structuredClone(live);
    if (resolution.choice === "scenario") return structuredClone(target);
    if (resolution.choice === "baseline") return structuredClone(base);
    if (resolution.choice === "custom") {
      if (resolution.delete === true) {
        if (Object.hasOwn(resolution, "value"))
          throw new DomainError(
            "EVOLUTION_RESOLUTION_INVALID",
            "Choose a custom value or deletion, not both.",
          );
        return { exists: false };
      }
      if (!Object.hasOwn(resolution, "value"))
        throw new DomainError(
          "EVOLUTION_RESOLUTION_INVALID",
          "A custom resolution requires a value.",
        );
      return { exists: true, value: structuredClone(resolution.value) };
    }
    throw new DomainError("EVOLUTION_RESOLUTION_INVALID", "Unknown conflict resolution.");
  };
  for (const [collection, kind] of [
    ["entities", "entity"],
    ["relationships", "relationship"],
    ["views", "view"],
  ] as const) {
    // A partial baseline only owns its captured IDs and explicitly added scenario IDs.
    for (const id of [
      ...new Set([
        ...Object.keys(baseline[collection]),
        ...Object.keys(scenario[collection]),
        ...Object.keys(current[collection]).filter((id) => structural.has(`${kind}\0${id}`)),
      ]),
    ].sort()) {
      let base = slot(baseline[collection], id),
        live = slot(current[collection], id),
        target = slot(scenario[collection], id);
      if (kind !== "view") {
        base = base.exists ? { exists: true, value: semanticValue(base.value) } : base;
        live = live.exists ? { exists: true, value: semanticValue(live.value) } : live;
        target = target.exists ? { exists: true, value: semanticValue(target.value) } : target;
      }
      const merged = merge(base, live, target, kind, id, []);
      if (merged.exists) {
        const value = merged.value as Record<string, unknown>;
        if (
          kind !== "view" &&
          record(value.properties) &&
          typeof value.properties.sourceType === "string"
        ) {
          const original = (
            current[collection] as Record<string, { properties?: Record<string, unknown> }>
          )[id];
          for (const key of ["sourceChecksum", "sourcePath"])
            if (original?.properties?.[key] !== undefined)
              value.properties[key] = original.properties[key];
        }
        (document[collection] as Record<string, unknown>)[id] = value;
      } else delete document[collection][id];
    }
  }
  for (const key of ["flexCardTypes"] as const) {
    const merged = merge(
      slot(baseline, key),
      slot(current, key),
      slot(scenario, key),
      "model",
      current.id,
      [key],
    );
    if (merged.exists) Object.assign(document, { [key]: merged.value });
    else delete document[key];
  }
  // Geometry for @all is scoped by the artifact; preserve absent live entries in a view-only capture.
  if (baseline.allLayout !== undefined || scenario.allLayout !== undefined) {
    const merged = merge(
      slot(baseline, "allLayout"),
      slot(current, "allLayout"),
      slot(scenario, "allLayout"),
      "view",
      "@all",
      ["allLayout"],
    );
    if (merged.exists) document.allLayout = merged.value as ModelDocument["allLayout"];
    else delete document.allLayout;
  }
  for (const id of Object.keys(resolutions))
    if (!used.has(id))
      throw new DomainError(
        "EVOLUTION_RESOLUTION_STALE",
        "A supplied conflict resolution does not match this comparison. Preview the current states again.",
        [],
        409,
      );
  return { document, conflicts, unresolvedConflictIds };
}
