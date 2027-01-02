import type {
  JsonValue,
  ModelDocument,
  ModelSnapshot,
  Profile,
  ViewProjection,
} from "../contracts.js";
import { evolutionDigest } from "../view-evolution/state.js";

export interface ObjectMergeCandidateGroup {
  typeId: string;
  label: string;
  memberIds: string[];
}

/** Repeated canvas placements represent one identity, not multiple merge candidates. */
export function selectedMergeObjectIds(
  view: Pick<ViewProjection, "nodes"> | undefined,
  keys: readonly string[],
): string[] {
  return [
    ...new Set(
      keys.flatMap((key) =>
        key.startsWith("node:") && view?.nodes[key.slice(5)]
          ? [view.nodes[key.slice(5)].entityId]
          : [],
      ),
    ),
  ];
}

/** Exact profile type IDs keep native and imported or similarly named vocabularies separate. */
export function objectMergeCandidateGroups(
  document: ModelDocument,
  profile: Profile,
  memberIds: readonly string[],
): ObjectMergeCandidateGroup[] {
  const groups = new Map<string, string[]>();
  for (const id of new Set(memberIds)) {
    const entity = document.entities[id];
    if (!entity) continue;
    const members = groups.get(entity.type) ?? [];
    members.push(id);
    groups.set(entity.type, members);
  }
  return [...groups]
    .map(([typeId, ids]) => {
      const type = profile.nodeTypes.find((value) => value.id === typeId);
      return {
        typeId,
        label: `${type?.label ?? typeId}${type?.systemLabel ? ` · ${type.systemLabel}` : ""}`,
        memberIds: ids.sort(
          (a, b) =>
            (document.entities[a].label || a).localeCompare(document.entities[b].label || b) ||
            a.localeCompare(b),
        ),
      };
    })
    .sort((a, b) => a.label.localeCompare(b.label) || a.typeId.localeCompare(b.typeId));
}

export function mergeGroupProblem(
  document: ModelDocument,
  memberIds: readonly string[],
  survivorId: string,
): string | undefined {
  const ids = [...new Set(memberIds)];
  if (ids.length < 2) return "Choose at least two distinct objects to merge.";
  if (ids.some((id) => !document.entities[id]))
    return "One of these objects is no longer in the model. Choose the group again.";
  if (new Set(ids.map((id) => document.entities[id].type)).size !== 1)
    return "Choose objects with the same exact node type. An equivalence class may contain several types.";
  if (!ids.includes(survivorId)) return "Choose which object will survive the merge.";
}

export interface ObjectMergePreviewTicket {
  sequence: number;
  base: ModelSnapshot;
  digest: string;
}

/** Fence late previews and optimistic edits even before a new confirmed checksum arrives. */
export class ObjectMergePreviewFence {
  private sequence = 0;
  invalidate(): void {
    this.sequence++;
  }
  begin(base: ModelSnapshot): ObjectMergePreviewTicket {
    return { sequence: ++this.sequence, base, digest: evolutionDigest(base.document) };
  }
  current(ticket: ObjectMergePreviewTicket, snapshot: ModelSnapshot | undefined): boolean {
    return (
      ticket.sequence === this.sequence &&
      !!snapshot &&
      snapshot.document.id === ticket.base.document.id &&
      snapshot.document.revision === ticket.base.document.revision &&
      snapshot.checksum === ticket.base.checksum &&
      (snapshot.document === ticket.base.document ||
        evolutionDigest(snapshot.document) === ticket.digest)
    );
  }
}

export function parseMergeCustomValue(value: string, format: "text" | "json"): JsonValue {
  if (format === "text") return value;
  try {
    return JSON.parse(value);
  } catch {
    throw new Error(
      "Enter valid JSON for this value, such as a number, true, null, an array, or an object.",
    );
  }
}
