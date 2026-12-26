import { Schema } from "effect";
import type { ObjectRef, SemanticReference } from "../../lib/model/index.ts";
import type { ObjectDefinition, ReadObject } from "../../lib/types.ts";
import { structreeDefinitions } from "../structree/registry.ts";
import type { Project } from "../structree/schemas/project.ts";

// Binding targets are processed before their dependents. Dependencies, hierarchy
// and supersession do not broaden project scope.
const bindingFields: Readonly<Record<string, readonly string[]>> = {
  prr: ["project"],
  project_goal: ["project"],
  feature: ["project"],
  scenario: ["project"],
  scenario_acceptance_criteria: ["scenario"],
  adr: ["commitment.scenarios", "commitment.requirements"],
  contract: ["commitsTo"],
  interface: ["usedBy", "commitsTo"],
  entity: ["usedBy", "usedIn", "commitsTo"],
  acceptance_test: ["commitsTo"],
  scenario_test: ["commitsTo", "relatesTo"],
  unit_test: ["commitsTo", "relatesTo"],
};
export const projectIntentDefinitions = Object.keys(bindingFields).flatMap((type) =>
  structreeDefinitions.filter((definition) => definition.name === type),
);
export const INTENT_RELATION_SCAN_LIMIT = 256;

export interface IntentProject {
  readonly source: ReadObject;
  readonly object: Project;
}
export type IntentSource = ReadObject & { readonly partial?: false };
export type IntentDiagnostic = Readonly<Record<string, unknown>>;
export type IntentScopeState = "scoped" | "outside-scope" | "unlinked" | "uncertain";
export interface IntentMembership {
  readonly state: IntentScopeState;
  readonly projectIds: readonly string[];
}
export interface IntentNode {
  readonly source: IntentSource;
  readonly references: readonly SemanticReference[];
  readonly membership: IntentMembership;
}
export const sourceRef = (source: ReadObject): ObjectRef => ({
  type: source.type,
  id: source.object.id,
});
export const intentKey = (ref: ObjectRef) => JSON.stringify([ref.type, ref.id.toLowerCase()]);

export function ownField(value: unknown, path: string): unknown {
  return path.split(".").reduce<unknown>((current, field) => {
    if (current === null || typeof current !== "object" || Array.isArray(current)) return undefined;
    return Object.getOwnPropertyDescriptor(current, field)?.value;
  }, value);
}

export function intentAncestors(input: {
  readonly root: IntentProject;
  readonly projects: ReadonlyMap<string, IntentProject>;
  readonly depthLimit: number;
}) {
  const ancestors: IntentProject[] = [];
  const visited = new Set([input.root.object.id.toLowerCase()]);
  let parent = input.root.object.relations.partOf;
  while (parent !== null) {
    const key = parent.toLowerCase();
    const project = input.projects.get(key);
    const code = visited.has(key)
      ? "INTENT_ANCESTOR_CYCLE"
      : ancestors.length >= input.depthLimit
        ? "INTENT_ANCESTOR_LIMIT"
        : project === undefined
          ? "INTENT_ANCESTOR_UNRESOLVED"
          : undefined;
    if (code !== undefined || project === undefined) {
      return { ancestors, diagnosis: { code, type: "project", id: parent } };
    }
    ancestors.push(project);
    visited.add(key);
    parent = project.object.relations.partOf;
  }
  return { ancestors };
}

function referencesOf(source: IntentSource, definition: ObjectDefinition) {
  const references: SemanticReference[] = [];
  let omitted = 0;
  let omittedBindings = 0;
  const isBinding = (field: string) => bindingFields[definition.name]?.includes(field) === true;
  const descriptors = [...(definition.relations ?? [])].sort(
    (left, right) => Number(isBinding(right.path)) - Number(isBinding(left.path)),
  );
  for (const descriptor of descriptors) {
    const value = ownField(source.object, `relations.${descriptor.path}`);
    const ids: readonly unknown[] = Array.isArray(value)
      ? value
      : typeof value === "string"
        ? [value]
        : [];
    const remaining = INTENT_RELATION_SCAN_LIMIT - references.length;
    for (const id of ids.slice(0, remaining)) {
      if (typeof id !== "string") continue;
      references.push({
        field: descriptor.path,
        kind: descriptor.kind,
        target: { type: descriptor.targetType, id },
      });
    }
    const skipped = Math.max(0, ids.length - remaining);
    omitted += skipped;
    if (isBinding(descriptor.path)) omittedBindings += skipped;
  }
  return { references, omitted, omittedBindings };
}

function membershipFor(input: {
  readonly type: string;
  readonly references: readonly SemanticReference[];
  readonly bindings: ReadonlyMap<string, IntentMembership>;
  readonly omittedBindings: number;
}): IntentMembership {
  const applicable = input.references.filter((ref) =>
    bindingFields[input.type]?.includes(ref.field),
  );
  const targets = applicable.map((ref) => input.bindings.get(intentKey(ref.target)));
  const projectIds = [...new Set(targets.flatMap((target) => target?.projectIds ?? []))].sort();
  const scoped = targets.some((target) => target?.state === "scoped");
  const outside = targets.some((target) => target?.state === "outside-scope");
  const ambiguous = targets.some((target) => target === undefined || target.state === "uncertain");
  if (input.omittedBindings || ambiguous || (scoped && outside))
    return { state: "uncertain", projectIds };
  return { state: scoped ? "scoped" : outside ? "outside-scope" : "unlinked", projectIds };
}

export function classifyIntent(input: {
  readonly byType: ReadonlyMap<string, readonly ReadObject[]>;
  readonly projects: ReadonlyMap<string, IntentProject>;
  readonly applicable: ReadonlySet<string>;
  readonly signal?: AbortSignal;
}) {
  const nodes: IntentNode[] = [];
  const diagnostics: IntentDiagnostic[] = [];
  const bindings = new Map<string, IntentMembership>();
  let omittedReferences = 0;
  for (const [key, { source, object }] of input.projects) {
    bindings.set(intentKey(sourceRef(source)), {
      state: input.applicable.has(key) ? "scoped" : "outside-scope",
      projectIds: [object.id],
    });
  }
  for (const definition of projectIntentDefinitions) {
    input.signal?.throwIfAborted();
    const objects = input.byType.get(definition.name) ?? [];
    const observed = new Set<string>();
    const duplicates = new Set<string>();
    for (const source of objects) {
      const key = intentKey(sourceRef(source));
      if (observed.has(key)) duplicates.add(key);
      observed.add(key);
    }
    const valid = Schema.is(definition.schema);
    for (const source of objects) {
      input.signal?.throwIfAborted();
      const key = intentKey(sourceRef(source));
      if (
        duplicates.has(key) ||
        source.type !== definition.name ||
        source.partial ||
        source.assurance ||
        !valid(source.object)
      ) {
        diagnostics.push({ code: "INTENT_SOURCE_UNVERIFIED", ...sourceRef(source) });
        continue;
      }
      const { references, omitted, omittedBindings } = referencesOf(source, definition);
      omittedReferences += omitted;
      const membership = membershipFor({
        type: source.type,
        references,
        bindings,
        omittedBindings,
      });
      bindings.set(key, membership);
      nodes.push({ source, references, membership });
    }
  }
  return { nodes, bindings, diagnostics, omittedReferences };
}
