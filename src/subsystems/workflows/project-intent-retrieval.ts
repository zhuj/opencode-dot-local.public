import { Schema } from "effect";
import type { ObjectListResult, ReadObject } from "../../lib/types.ts";
import { ADRSchema } from "../structree/schemas/adr.ts";
import { PRRSchema } from "../structree/schemas/prr.ts";
import {
  classifyIntent,
  INTENT_RELATION_SCAN_LIMIT,
  type IntentDiagnostic,
  type IntentProject,
  type IntentSource,
  intentAncestors,
  intentKey,
  ownField,
  sourceRef,
} from "./project-intent-scope.ts";

interface IntentInventory {
  readonly type: string;
  readonly objects: readonly ReadObject[];
  readonly complete: boolean;
  readonly page?: ObjectListResult;
  readonly error?: string;
}
const limits = { intentRecords: 80, intentRelations: 160, intentUnlinked: 20, intentUncertain: 20 };
const revision = (source: ReadObject) => ({
  ...sourceRef(source),
  path: source.path,
  checksum: source.checksum,
});

function agreement(source: IntentSource) {
  const { type, object } = source;
  if (type === "prr" && Schema.is(PRRSchema)(object)) {
    return {
      ...object.requirements,
      provenance: object.requirements.source === undefined ? "missing" : "authored",
      verified: false,
    };
  }
  if (type === "adr" && Schema.is(ADRSchema)(object)) {
    return {
      ...(object.decision ?? { status: "unknown" }),
      provenance: object.decision?.source === undefined ? "missing" : "authored",
      verified: false,
    };
  }
  return undefined;
}

/** Project comparison projects decoded native records only; citations are not executed or verified. */
export function projectIntentSections(input: {
  readonly root: IntentProject;
  readonly projects: ReadonlyMap<string, IntentProject>;
  readonly scoped: ReadonlyMap<string, IntentProject>;
  readonly inventories: readonly IntentInventory[];
  readonly projectScopeComplete: boolean;
  readonly depthLimit: number;
  readonly scanLimit: number;
  readonly signal?: AbortSignal;
}) {
  const { ancestors, diagnosis } = intentAncestors(input);
  const ancestorKeys = new Set(ancestors.map(({ object }) => object.id.toLowerCase()));
  const applicable = new Set([...input.scoped.keys(), ...ancestorKeys]);
  const classified = classifyIntent({
    ...input,
    applicable,
    byType: new Map(input.inventories.map(({ type, objects }) => [type, objects])),
  });
  const diagnostics: IntentDiagnostic[] = [...classified.diagnostics];
  if (diagnosis) diagnostics.push(diagnosis);
  const candidates: { group: string; value: Record<string, unknown> }[] = [];
  const omissions: Record<string, number> = { intentRelationScan: classified.omittedReferences };
  const counts = { intentRecords: 0, intentRelations: 0, intentUnlinked: 0, intentUncertain: 0 };
  const add = (group: keyof typeof limits, value: Record<string, unknown>) => {
    counts[group]++;
    if (counts[group] <= limits[group]) candidates.push({ group, value });
    else omissions[group] = (omissions[group] ?? 0) + 1;
  };

  for (const key of applicable) {
    const project = input.projects.get(key);
    if (project === undefined) continue;
    candidates.push({
      group: "intentScope",
      value: {
        kind: "intent-scope-project",
        scope:
          key === input.root.object.id.toLowerCase()
            ? "selected"
            : ancestorKeys.has(key)
              ? "ancestor"
              : "descendant",
        source: revision(project.source),
        parentId: project.object.relations.partOf,
      },
    });
  }

  for (const entry of input.inventories) {
    const { type, complete, objects, page, error } = entry;
    candidates.push({
      group: "intentSourceCoverage",
      value: {
        kind: "intent-source-coverage",
        type,
        complete,
        scanned: objects.length,
        total: page?.total ?? null,
        ...(error === undefined ? {} : { error }),
        issues: page?.issues?.length ?? 0,
        limit: input.scanLimit,
        drillDown: {
          tool: "objects_list",
          arguments: { type, limit: input.scanLimit, includeBody: false },
        },
      },
    });
  }

  let unresolvedReferences = 0;
  for (const { source, references, membership } of classified.nodes) {
    input.signal?.throwIfAborted();
    const endpoint = sourceRef(source);
    const state = membership.state;
    const scoped = state === "scoped";
    if (scoped) {
      const authored = agreement(source);
      add("intentRecords", {
        kind: "intent-record",
        source: revision(source),
        title: source.object.title,
        description: source.object.description,
        projectIds: membership.projectIds,
        retired: source.object.retiredAt !== null,
        ...(authored === undefined ? {} : { agreement: authored }),
        evidences: ownField(source.object, "evidences") ?? [],
        fileBindings: ownField(source.object, "fileBindings") ?? [],
        drillDown: { tool: "objects_get", arguments: endpoint },
      });
    } else if (state === "unlinked" || state === "uncertain") {
      add(state === "unlinked" ? "intentUnlinked" : "intentUncertain", {
        kind: state === "unlinked" ? "intent-unlinked" : "intent-uncertain",
        source: revision(source),
        projectIds: membership.projectIds,
        reason:
          state === "unlinked" ? "no-observed-project-binding" : "unresolved-or-mixed-binding",
      });
    }
    for (const edge of references) {
      const target = classified.bindings.get(intentKey(edge.target))?.state;
      if (!scoped && target !== "scoped") continue;
      const resolution = scoped ? (target ?? "unobserved") : state;
      if (resolution === "uncertain" || resolution === "unobserved") unresolvedReferences++;
      add("intentRelations", {
        kind: "intent-relation",
        field: edge.field,
        relation: edge.kind,
        from: endpoint,
        to: edge.target,
        direction: scoped ? (target === "scoped" ? "both" : "outgoing") : "incoming",
        resolution,
      });
    }
  }

  const sourceComplete =
    classified.diagnostics.length === 0 &&
    input.projectScopeComplete &&
    input.inventories.every((entry) => entry.complete);
  return {
    candidates,
    diagnostics,
    omissions,
    coverage: {
      mode: "registered-source",
      index: { used: false, freshness: "not-assessed" },
      sourceComplete,
      complete:
        sourceComplete &&
        diagnosis === undefined &&
        classified.omittedReferences === 0 &&
        counts.intentUncertain === 0 &&
        unresolvedReferences === 0,
      unresolvedReferences,
      referenceScanLimitPerRecord: INTENT_RELATION_SCAN_LIMIT,
      limits,
    },
  };
}
