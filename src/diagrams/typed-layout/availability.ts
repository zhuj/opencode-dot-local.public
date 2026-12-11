import type { Profile } from "../contracts.js";
import { viewTypeFor } from "../projections.js";
import { typedViewLayouts } from "./catalog.js";
import type { TypedViewLayout } from "./contracts.js";

/** Origin metadata, not namespace guessing, decides which subsystem owns a view. */
export function typedLayoutsForView(profile: Profile, viewTypeId: string): TypedViewLayout[] {
  const type = viewTypeFor(profile, viewTypeId);
  if (!type || type.id === "general") return [];
  const origin = type.systemId ?? profile.id;
  const systemId = origin === "safe-core" || origin === "safe-ai" ? "safe" : origin;
  const localId = type.localTypeId ?? type.id;
  return typedViewLayouts.filter(
    (layout) => layout.systemId === systemId && layout.viewTypes.includes(localId),
  );
}
