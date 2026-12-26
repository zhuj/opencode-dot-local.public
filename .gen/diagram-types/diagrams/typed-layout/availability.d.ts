import type { LayoutDirection, Profile, RelationDirection, ViewLayoutSettings } from "../contracts.js";
import type { TypedViewLayout } from "./contracts.js";
/** Origin metadata, not namespace guessing, decides which subsystem owns a view. */
export declare function typedLayoutsForView(profile: Profile, viewTypeId: string): TypedViewLayout[];
/** Resolve one purpose only when saved or unambiguous. Never infer purpose from catalog order. */
export declare function preferredLayout(available: readonly TypedViewLayout[], saved?: ViewLayoutSettings): TypedViewLayout | undefined;
export declare function archimateDefaults(saved?: ViewLayoutSettings): {
    relationDirection: "forward" | "reverse";
    respectPins: boolean;
    preserveManualRoutes: boolean;
    preserveGroups: boolean;
};
export declare function typedDefaults(layout: TypedViewLayout | undefined, saved?: ViewLayoutSettings): {
    relationDirection: "forward" | "reverse";
    respectPins: boolean;
    preserveManualRoutes: boolean;
    preserveGroups: boolean;
    direction: "down" | "left" | "right" | "up";
} | {
    direction: "down" | "left" | "right" | "up";
};
export declare function visibleLayoutDirection(direction: LayoutDirection, order: RelationDirection): LayoutDirection;
