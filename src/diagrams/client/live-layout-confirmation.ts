import type { ModelSnapshot, Profile } from "../contracts.js";
import { ALL_VIEW_ID, projectView } from "../projections.js";
import type { OptimisticEdit } from "./optimistic-edits.js";

export interface LiveLayoutPlacement {
  occurrenceId: string;
  x: number;
  y: number;
}
export interface LiveLayoutConfirmationState {
  confirmed: ModelSnapshot;
  working: ModelSnapshot;
  profile: Profile;
  pending: readonly OptimisticEdit[];
}
export interface LiveLayoutConfirmationOptions {
  modelId: string;
  viewId: string;
  positions: readonly LiveLayoutPlacement[];
  /** Optional automatic routes whose exact working geometry must also reach storage. */
  edgeIds?: readonly string[];
  signal: AbortSignal;
  idle(): Promise<void>;
  current(): boolean;
  read(): LiveLayoutConfirmationState | undefined;
}

/** Same precision and canvas bounds as bufferLayout's submitted coordinates. */
const savedCoordinate = (value: number) =>
  Math.round(Math.max(-1_000_000, Math.min(1_000_000, value)) * 100) / 100;

/** A rendered optimistic preview is not evidence that its geometry was saved. */
export async function confirmLiveLayout(options: LiveLayoutConfirmationOptions): Promise<boolean> {
  const { modelId, viewId, positions, signal } = options;
  if (signal.aborted || !options.current()) return false;
  const before = options.read();
  if (
    !before ||
    before.working.document.id !== modelId ||
    (viewId !== ALL_VIEW_ID && !before.working.document.views[viewId])
  )
    return false;
  const expectedView = projectView(before.working.document, before.profile, viewId);
  const identities = new Map(
    positions.map((position) => {
      const node = expectedView.nodes[position.occurrenceId];
      return [
        position.occurrenceId,
        node && {
          entityId: node.entityId,
          type: before.working.document.entities[node.entityId]?.type,
        },
      ];
    }),
  );
  const edgeSignature = (view: typeof expectedView, id: string): string | undefined => {
    const edge = view.edges[id];
    return (
      edge &&
      JSON.stringify([
        edge.relationshipId,
        edge.sourceOccurrenceId,
        edge.targetOccurrenceId,
        edge.routing ?? null,
        edge.routeMode ?? null,
        edge.routingPoints ?? [],
        edge.labelPlacement ?? null,
      ])
    );
  };
  const edges = new Map((options.edgeIds ?? []).map((id) => [id, edgeSignature(expectedView, id)]));
  if (
    positions.some(
      (position) =>
        !Number.isFinite(position.x) ||
        !Number.isFinite(position.y) ||
        !identities.get(position.occurrenceId),
    )
  )
    return false;
  if ([...edges.values()].some((value) => value === undefined)) return false;

  let abort!: () => void;
  const cancelled = new Promise<false>((resolve) => {
    abort = () => resolve(false);
    signal.addEventListener("abort", abort, { once: true });
  });
  try {
    if (signal.aborted) return false;
    if (
      !(await Promise.race([options.idle().then(() => true), cancelled])) ||
      signal.aborted ||
      !options.current()
    )
      return false;
    const saved = options.read();
    if (
      !saved ||
      saved.confirmed.document.id !== modelId ||
      (viewId !== ALL_VIEW_ID && !saved.confirmed.document.views[viewId])
    )
      return false;
    // A known rejected edit can be superseded by an explicit successful retry.
    // Unknown, queued, or conflicting geometry still needs its own resolution.
    if (
      saved.pending.some(
        (edit) =>
          edit.status !== "failed" &&
          (edit.affected.viewIds.includes(viewId) ||
            edit.affected.occurrences.some((occurrence) => occurrence.viewId === viewId)),
      )
    )
      return false;
    const confirmed = projectView(saved.confirmed.document, saved.profile, viewId);
    return (
      [...edges].every(([id, signature]) => edgeSignature(confirmed, id) === signature) &&
      positions.every((position) => {
        const node = confirmed.nodes[position.occurrenceId],
          identity = identities.get(position.occurrenceId);
        return (
          !!node &&
          !!identity &&
          node.entityId === identity.entityId &&
          saved.confirmed.document.entities[node.entityId]?.type === identity.type &&
          Math.abs(node.x - savedCoordinate(position.x)) < 0.000001 &&
          Math.abs(node.y - savedCoordinate(position.y)) < 0.000001
        );
      })
    );
  } finally {
    signal.removeEventListener("abort", abort);
  }
}
