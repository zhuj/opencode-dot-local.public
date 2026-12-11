import { Schema } from "effect";
import { FrameworkError } from "../../lib/errors.ts";
import { mutationFingerprint } from "../../lib/mutations.ts";
import type { ObjectFacade, StoredObject } from "../../lib/types.ts";
import { isProgressDefinition } from "../progress/registry.ts";
import { WorkItemSchema } from "../progress/schemas.ts";
import { completeWorkItem } from "../progress/source.ts";
import { guardIntentReferences, withIntentRefs } from "./traceability.ts";

/**
 * Source editors use the same intent owner rules as progress_intent_refs, under
 * their existing source mutation lock. Unchanged historical references remain
 * readable/repairable when an unrelated work field changes.
 */
export async function guardSourceIntentChange(
  facade: ObjectFacade,
  type: string,
  current: StoredObject | null,
  candidate: unknown,
  signal?: AbortSignal,
): Promise<unknown> {
  if (type !== "work_item" || !facade.definitions.some(isProgressDefinition)) return candidate;
  if (!Schema.is(WorkItemSchema)(candidate))
    throw new FrameworkError("VALIDATION_ERROR", "Intent edits require a complete work source.");
  const before = current ? completeWorkItem(current).object : undefined;
  if (
    mutationFingerprint(before?.intentRefs ?? []) ===
    mutationFingerprint(candidate.intentRefs ?? [])
  )
    return candidate;
  const checked = withIntentRefs(before ?? candidate, candidate.intentRefs ?? []);
  await guardIntentReferences(facade, checked.intentRefs ?? [], signal);
  // Keep the author's optional-field choice when the intent list was removed.
  return candidate.intentRefs === undefined
    ? candidate
    : { ...candidate, intentRefs: checked.intentRefs };
}
