import type { ObjectFacade } from "../../lib/types.ts";
import type { WorkIntentReference } from "./contracts.ts";
import type { IntentReferenceInspection } from "./traceability.ts";
import { getWorkflowContextOwner } from "./workflow-profiles.ts";

export interface ModeledIntentSource {
  type: string;
  id: string;
  title: string;
  path: string;
  checksum: string;
  partial?: boolean;
  retired?: boolean;
  viewTypeId?: string;
  renderer?: string;
  memberReferences?: readonly string[];
  membershipFingerprint?: string;
}
export type ModeledIntentReader = (
  reference: WorkIntentReference,
  signal?: AbortSignal,
) => Promise<ModeledIntentSource>;
const readers = new WeakMap<ObjectFacade, ModeledIntentReader>();
/** Host-supplied scoped source reader. A tool cannot choose roots or bypass an owner. */
export function registerModeledIntentReader(
  facade: ObjectFacade,
  reader: ModeledIntentReader,
): void {
  readers.set(getWorkflowContextOwner(facade), reader);
}
export async function readModeledIntentTarget(
  facade: ObjectFacade,
  reference: WorkIntentReference,
  signal?: AbortSignal,
): Promise<IntentReferenceInspection> {
  const reader = readers.get(getWorkflowContextOwner(facade));
  const finding = (
    state: IntentReferenceInspection["state"],
    code: string,
    message: string,
    source?: ModeledIntentSource,
  ): IntentReferenceInspection => ({
    reference,
    state,
    ...(source ? { source } : {}),
    findings: [{ code, message, referenceId: reference.id, target: reference.target }],
  });
  if (!reader)
    return finding(
      "unavailable",
      "MODELED_INTENT_UNAVAILABLE",
      "This host has no canonical modeled target reader. Open the object storage to resolve this reference.",
    );
  signal?.throwIfAborted();
  try {
    const source = await reader(reference, signal);
    signal?.throwIfAborted();
    if (source.type !== reference.target.type || source.id !== reference.target.id)
      return finding(
        "ambiguous",
        "INTENT_IDENTITY_MISMATCH",
        "The reader returned a different canonical target identity.",
      );
    if (source.partial)
      return finding(
        "partial",
        "PARTIAL_TARGET",
        "The target source is incomplete; it cannot establish coverage.",
        source,
      );
    if (source.retired)
      return finding(
        "retired",
        "RETIRED_TARGET",
        "Review the continued applicability of this retired target.",
        source,
      );
    if (reference.expectedChecksum && source.checksum !== reference.expectedChecksum)
      return finding(
        "changed",
        "TARGET_REVISION_CHANGED",
        "The target has changed since its declared revision.",
        source,
      );
    if (
      reference.binding?.expectedViewTypeId &&
      source.viewTypeId !== reference.binding.expectedViewTypeId
    )
      return finding(
        "changed",
        "VIEW_BINDING_INCOMPATIBLE",
        "The target does not have the expected qualified view type.",
        source,
      );
    if (
      reference.binding?.expectedRenderer &&
      source.renderer !== reference.binding.expectedRenderer
    )
      return finding(
        "changed",
        "VIEW_BINDING_RENDERER",
        "The target does not provide the expected renderer capability.",
        source,
      );
    if (
      reference.binding?.membershipFingerprint &&
      source.membershipFingerprint !== reference.binding.membershipFingerprint
    )
      return finding(
        "changed",
        "VIEW_MEMBERSHIP_CHANGED",
        "The target view membership has changed since review.",
        source,
      );
    if (
      reference.binding?.selectedReferences?.some(
        (member) => !source.memberReferences?.includes(member),
      )
    )
      return finding(
        "changed",
        "VIEW_SELECTION_CHANGED",
        "A selected canonical object or relationship is no longer present in the bound view.",
        source,
      );
    return { reference, state: "resolved", source, findings: [] };
  } catch (error) {
    signal?.throwIfAborted();
    // Missing is reported only by a reader that established complete scoped absence.
    const code = error && typeof error === "object" && "code" in error ? String(error.code) : "";
    return finding(
      code === "INTENT_TARGET_MISSING"
        ? "missing"
        : ["DUPLICATE_ID", "DUPLICATE_SOURCE_ID"].includes(code)
          ? "ambiguous"
          : "unavailable",
      code || "UNREADABLE_TARGET",
      error instanceof Error ? error.message : "Target source is unavailable.",
    );
  }
}
