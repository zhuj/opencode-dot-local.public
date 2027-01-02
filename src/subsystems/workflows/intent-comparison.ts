import { Schema } from "effect";
import { FrameworkError } from "../../lib/errors.ts";
import { ObjectRegistry } from "../../lib/registry.ts";
import type { ObjectFacade } from "../../lib/types.ts";
import {
  ContentChecksumSchema,
  WorkflowEntryIDSchema,
  WorkflowIDSchema,
  workflowText,
} from "./contracts.ts";
import { assertNoLifecycleValues } from "./object-lifecycle.ts";
import { requireComplete, validateTargetChange, workflowDigest } from "./publication.ts";
import { sourceVisibility } from "./source-visibility.ts";
import { WorkflowTargetChangeSchema } from "./workflow-record-schemas.ts";
import { workflowWorkspaceId } from "./workspace-identity.ts";

const itemSchema = Schema.Struct({
  requestId: WorkflowEntryIDSchema,
  attribution: workflowText(500),
  conflicts: Schema.optionalKey(Schema.Array(workflowText(256)).check(Schema.isMaxLength(4))),
  target: WorkflowTargetChangeSchema,
  dependencies: Schema.optionalKey(
    Schema.Array(
      Schema.Struct({
        type: workflowText(64),
        id: WorkflowIDSchema,
        checksum: ContentChecksumSchema,
      }),
    ).check(Schema.isMaxLength(16)),
  ),
});
export const IntentBatchSchema = Schema.Struct({
  workspaceId: Schema.String.check(Schema.isPattern(/^sha256:[a-f0-9]{64}$/)),
  projectId: WorkflowIDSchema,
  projectChecksum: ContentChecksumSchema,
  items: Schema.Array(itemSchema).check(Schema.isMinLength(1), Schema.isMaxLength(8)),
});
export type IntentBatch = typeof IntentBatchSchema.Type;
export type IntentItem = typeof itemSchema.Type;
export type IntentScope = Omit<IntentBatch, "items">;

function field(value: unknown, key: string): unknown {
  return value && typeof value === "object" && Object.hasOwn(value, key)
    ? Reflect.get(value, key)
    : undefined;
}

function binding(object: unknown) {
  return field(field(object, "relations"), "project");
}

function requireActive(object: unknown) {
  assertNoLifecycleValues(object);
  if (field(object, "retiredAt") != null)
    throw new FrameworkError("LIFECYCLE_CONFLICT", "Routine changes require active sources.");
}

function checkRoutine(type: string, object: unknown) {
  requireActive(object);
  if (type !== "prr") return;
  const approval = field(object, "requirements");
  const supersedes = field(field(object, "relations"), "supersedes");
  if (
    field(approval, "status") !== "proposed" ||
    field(approval, "acceptedAt") !== undefined ||
    field(approval, "source") !== undefined ||
    (Array.isArray(supersedes) && supersedes.length)
  )
    throw new FrameworkError("APPROVAL_REQUIRED", "Use a separate agreement review.");
}

export interface Comparison {
  readonly facade: ObjectFacade;
  readonly scope: IntentScope;
  readonly item: IntentItem;
  readonly signal: AbortSignal;
}

/** Only direct ownership is sufficient for a routine write. No inference from prose or tags. */
export async function compareIntent({ facade, scope, item, signal }: Comparison) {
  const { type, id } = item.target;
  if (workflowWorkspaceId(facade) !== scope.workspaceId)
    throw new FrameworkError("WORKSPACE_MISMATCH", "Reopen context in the intended workspace.");
  if (!["project_goal", "feature", "scenario", "prr"].includes(type))
    throw new FrameworkError("OWNER_UNCERTAIN", "Use the target's own review workflow.");
  if ((await sourceVisibility(facade)).state !== "no-nesting-detected")
    throw new FrameworkError("INCOMPLETE_VISIBILITY", "Validate placement before publication.");
  const project = requireComplete(await facade.get("project", scope.projectId, signal));
  if (project.checksum !== scope.projectChecksum)
    throw new FrameworkError("CHECKSUM_CONFLICT", "Re-read the project.");
  requireActive(project.object);
  const { object, current, encoded } = await validateTargetChange(facade, item.target, signal);
  if (
    binding(object) !== scope.projectId ||
    (current && binding(current.object) !== scope.projectId)
  )
    throw new FrameworkError("PROJECT_MISMATCH", "The project must own both revisions.");
  checkRoutine(type, object);
  if (current) checkRoutine(type, current.object);
  const previous = current
    ? new ObjectRegistry(facade.definitions).encode(type, current.object)
    : {};
  const fields = [...new Set([...Object.keys(previous), ...Object.keys(encoded)])]
    .filter(
      (key) =>
        key !== "relations" && workflowDigest(previous[key]) !== workflowDigest(encoded[key]),
    )
    .sort();
  const relations: string[] = [];
  const impact: { type: string; id: string; checksum: string }[] = [];
  const descriptors = facade.definitions.find((d) => d.name === type)?.relations;
  if (!descriptors?.some((d) => d.path === "project" && d.targetType === "project"))
    throw new FrameworkError("OWNER_UNCERTAIN", "Missing project relation descriptor.");
  for (const descriptor of descriptors) {
    const segments = descriptor.path.split(".");
    const before = segments.reduce<unknown>(field, previous.relations);
    const after = segments.reduce<unknown>(field, encoded.relations);
    if (workflowDigest(before) !== workflowDigest(after)) relations.push(descriptor.path);
    if (descriptor.path === "project" || after == null) continue;
    for (const targetId of Array.isArray(after) ? after : [after]) {
      if (typeof targetId !== "string" || impact.length >= 16)
        throw new FrameworkError("DEPENDENCY_LIMIT", "Review this graph separately.");
      const targetType = descriptor.targetType;
      if (targetType === type && targetId === id)
        throw new FrameworkError("SELF_REFERENCE", "Review a self-reference separately.");
      const dependency = requireComplete(await facade.get(targetType, targetId, signal));
      requireActive(dependency.object);
      if (binding(dependency.object) !== scope.projectId)
        throw new FrameworkError("PROJECT_MISMATCH", "The dependency belongs to another project.");
      impact.push({ type: targetType, id: targetId, checksum: dependency.checksum });
    }
  }
  const bodyChanged = current?.body !== item.target.body;
  return {
    matched: current ? { type, id, checksum: current.checksum } : null,
    fields,
    relations,
    impact,
    bodyChanged,
    unchanged: !bodyChanged && fields.length === 0 && relations.length === 0,
  };
}
