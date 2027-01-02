import type { ModelDocument, ModelSnapshot, Operation, Profile } from "../contracts.js";
import { isOlderSnapshot } from "../snapshot-order.js";

export interface ModelObservation {
  snapshot: ModelSnapshot;
  profile?: Profile;
}

interface VersionedProfile {
  revision: number;
  checksum: string;
  profile: Profile;
}

export async function loadModelProfile(
  readSnapshot: () => Promise<ModelSnapshot>,
  readProfile: () => Promise<VersionedProfile>,
  initialSnapshot?: ModelSnapshot,
): Promise<{ snapshot: ModelSnapshot; profile: Profile }> {
  // The endpoints observe independently; retry both after discarding an inconsistent pair.
  for (let attempt = 0; attempt < 3; attempt++) {
    const [snapshot, mounted] = await Promise.all([
      attempt === 0 && initialSnapshot ? initialSnapshot : readSnapshot(),
      readProfile(),
    ]);
    if (snapshot.document.revision === mounted.revision && snapshot.checksum === mounted.checksum)
      return { snapshot, profile: mounted.profile };
  }
  throw new Error("The model changed while loading its profile. Try again.");
}

export async function rebaseModelConflict({
  current,
  readLatest,
  accept,
  rebase,
}: {
  current: () => { snapshot: ModelSnapshot; sequence: number } | undefined;
  readLatest: () => Promise<ModelObservation>;
  accept: (observation: ModelObservation) => void;
  rebase: (snapshot: ModelSnapshot) => Operation[] | undefined;
}): Promise<{ snapshot: ModelSnapshot; operations: Operation[] } | undefined> {
  const before = current();
  if (!before) return;
  const fetched = await readLatest();
  const displayed = current();
  if (!displayed) return;
  let latest = displayed.snapshot;
  if (
    displayed.sequence === before.sequence &&
    latest.checksum === before.snapshot.checksum &&
    !isOlderSnapshot(fetched.snapshot, latest)
  ) {
    accept(fetched);
    latest = fetched.snapshot;
  }
  const operations = rebase(latest);
  if (operations) return { snapshot: latest, operations };
}

function sameTypes<T>(
  left: Record<string, T>,
  right: Record<string, T>,
  typeOf: (record: T) => string | undefined,
  stable: ReadonlySet<string> = new Set(),
) {
  const ids = Object.keys(left).filter((id) => !stable.has(typeOf(left[id]) ?? ""));
  const nextIds = Object.keys(right).filter((id) => !stable.has(typeOf(right[id]) ?? ""));
  return (
    ids.length === nextIds.length &&
    ids.every((id) => Object.hasOwn(right, id) && typeOf(left[id]) === typeOf(right[id]))
  );
}

/** A guarded diagram commit preserves native sources. Its profile can still
 * change when pins or the authored type references used by composition change. */
export function sameDiagramProfileInputs(
  left: ModelDocument,
  right: ModelDocument,
  mounted?: Profile,
): boolean {
  // Universal, estimation and planning are complete, fixed vocabularies in the mounted profile. Adding or
  // deleting its objects does not change type discovery, unlike retained native
  // or historical source references. Keep those other cases conservative.
  const fixed = (types: readonly { id: string; systemId?: string }[] | undefined) =>
    new Set(
      types
        ?.filter((type) =>
          ["universal", "estimation", "planning"].includes(type.systemId ?? mounted?.id ?? ""),
        )
        .map((type) => type.id) ?? [],
    );
  return (
    left.profile.id === right.profile.id &&
    left.profile.version === right.profile.version &&
    JSON.stringify(left.systems) === JSON.stringify(right.systems) &&
    sameTypes(left.entities, right.entities, (entity) => entity.type, fixed(mounted?.nodeTypes)) &&
    sameTypes(
      left.relationships,
      right.relationships,
      (edge) => edge.type,
      fixed(mounted?.edgeTypes),
    ) &&
    sameTypes(left.views, right.views, (view) => view.viewTypeId)
  );
}
