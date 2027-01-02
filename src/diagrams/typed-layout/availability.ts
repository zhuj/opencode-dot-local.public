import type {
  LayoutDirection,
  Profile,
  RelationDirection,
  ViewLayoutSettings,
} from "../contracts.js";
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

/** Resolve one purpose only when saved or unambiguous. Never infer purpose from catalog order. */
export function preferredLayout(available: readonly TypedViewLayout[], saved?: ViewLayoutSettings) {
  const chosen =
    saved?.preset === "typed" && available.find((item) => item.id === saved.typedLayout?.id);
  const automatic = available.filter((item) => !item.explicitOnly);
  return chosen || (automatic.length === 1 ? automatic[0] : undefined);
}

export function archimateDefaults(saved?: ViewLayoutSettings) {
  return {
    relationDirection: saved?.relationDirection ?? ("forward" as const),
    respectPins: true,
    preserveManualRoutes: true,
    preserveGroups: true,
  };
}

export function typedDefaults(layout: TypedViewLayout | undefined, saved?: ViewLayoutSettings) {
  return layout?.systemId === "archimate4"
    ? { ...archimateDefaults(saved), direction: saved?.direction ?? layout.defaultDirection }
    : { direction: layout?.defaultDirection ?? "right" };
}

export function visibleLayoutDirection(
  direction: LayoutDirection,
  order: RelationDirection,
): LayoutDirection {
  return order === "reverse"
    ? ({ right: "left", left: "right", down: "up", up: "down" } as const)[direction]
    : direction;
}
