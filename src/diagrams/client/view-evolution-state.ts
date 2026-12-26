import type { ModelSnapshot } from "../contracts.js";
import type {
  ViewMembershipDecision,
  ViewReconciliationPlan,
} from "../view-evolution/contracts.js";
import { evolutionDigest, semanticFingerprint } from "../view-evolution/state.js";

/** A review includes placement as well as membership; unrelated view edits do not invalidate it. */
export function viewReviewFingerprint(snapshot: ModelSnapshot, viewIds: readonly string[]): string {
  return evolutionDigest({
    modelId: snapshot.document.id,
    semantic: semanticFingerprint(snapshot.document),
    views: Object.fromEntries(
      [...viewIds].sort().map((id) => [id, snapshot.document.views[id] ?? null]),
    ),
  });
}

/** Optimistic edits can share a confirmed checksum; compare the server's actual reviewed inputs too. */
export function viewReviewMatchesPlan(
  snapshot: ModelSnapshot,
  plan: ViewReconciliationPlan,
): boolean {
  return (
    snapshot.document.id === plan.modelId &&
    semanticFingerprint(snapshot.document) === plan.guards.semanticDigest &&
    Object.entries(plan.guards.viewDigests).every(
      ([id, digest]) => evolutionDigest(snapshot.document.views[id] ?? null) === digest,
    )
  );
}

export type MembershipChoice = "source" | "keep" | "exclude" | "unexclude";
export function withMembershipChoice(
  previous: ViewMembershipDecision,
  kind: "node" | "edge",
  objectId: string,
  choice: MembershipChoice,
): ViewMembershipDecision {
  const next = structuredClone(previous);
  const fields =
    kind === "node"
      ? (["keepEntityIds", "excludeEntityIds", "unexcludeEntityIds"] as const)
      : (["keepRelationshipIds", "excludeRelationshipIds", "unexcludeRelationshipIds"] as const);
  for (const field of fields) {
    const values = (next[field] ?? []).filter((id) => id !== objectId);
    if (values.length) next[field] = values;
    else delete next[field];
  }
  const field =
    choice === "keep"
      ? fields[0]
      : choice === "exclude"
        ? fields[1]
        : choice === "unexclude"
          ? fields[2]
          : undefined;
  if (field) next[field] = [...(next[field] ?? []), objectId];
  return next;
}

export function membershipChoice(
  value: ViewMembershipDecision,
  kind: "node" | "edge",
  objectId: string,
): MembershipChoice {
  if ((kind === "node" ? value.keepEntityIds : value.keepRelationshipIds)?.includes(objectId))
    return "keep";
  if ((kind === "node" ? value.excludeEntityIds : value.excludeRelationshipIds)?.includes(objectId))
    return "exclude";
  if (
    (kind === "node" ? value.unexcludeEntityIds : value.unexcludeRelationshipIds)?.includes(
      objectId,
    )
  )
    return "unexclude";
  return "source";
}
