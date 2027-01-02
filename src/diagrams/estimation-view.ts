import type {
  DiagramView,
  ModelDocument,
  NodeLayoutHint,
  Operation,
  Profile,
} from "./contracts.js";
import { DomainError } from "./contracts.js";
import { applyOperations } from "./domain.js";
import { projectView } from "./projections.js";

export type EstimationBranchSide = NonNullable<NodeLayoutHint["branchSide"]>;

/** A tree renders one row per object; conflicting historical occurrences resolve by stable occurrence ID. */
export function estimationViewBranchSides(
  view: Pick<DiagramView, "nodes" | "nodeHints">,
): Record<string, EstimationBranchSide> {
  const sides: Record<string, EstimationBranchSide> = Object.create(null);
  for (const occurrence of Object.values(view.nodes).sort((left, right) =>
    left.id < right.id ? -1 : left.id > right.id ? 1 : 0,
  )) {
    const side = view.nodeHints?.[occurrence.id]?.branchSide;
    if (side !== undefined && !Object.hasOwn(sides, occurrence.entityId))
      sides[occurrence.entityId] = side;
  }
  return sides;
}

/** Append presentation changes after any preceding include/create operations, preserving all other layout hints. */
export function withEstimationBranchSide(
  document: ModelDocument,
  profile: Profile,
  operations: Operation[],
  input: { nodeId: string; viewId?: string; branchSide?: unknown },
): Operation[] {
  if (input.branchSide === undefined) return operations;
  if (
    !input.viewId ||
    typeof input.branchSide !== "string" ||
    !["auto", "left", "right"].includes(input.branchSide)
  )
    throw new DomainError(
      "ESTIMATION_INVALID_OPERATION",
      "Branch side needs a viewId and a value of auto, left, or right.",
      [],
      422,
    );
  const candidate = operations.length ? applyOperations(document, profile, operations) : document;
  const view = projectView(candidate, profile, input.viewId);
  const occurrences = Object.values(view.nodes).filter((node) => node.entityId === input.nodeId);
  if (!occurrences.length)
    throw new DomainError(
      "ESTIMATION_INVALID_OPERATION",
      "Include this object in the view before setting its branch side.",
      [],
      422,
    );
  const side = input.branchSide as EstimationBranchSide;
  const hints = Object.fromEntries(
    occurrences
      .filter((node) => view.nodeHints?.[node.id]?.branchSide !== side)
      .map((node) => [node.id, { ...view.nodeHints?.[node.id], branchSide: side }]),
  );
  return Object.keys(hints).length
    ? [...operations, { kind: "updateViewLayout", viewId: input.viewId, nodeHints: hints }]
    : operations;
}
