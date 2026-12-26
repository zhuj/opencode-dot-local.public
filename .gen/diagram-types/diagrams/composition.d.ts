import { type ModelDocument, type Profile, type SystemPin } from "./contracts.js";
import { UNIVERSAL_SYSTEM_ID } from "./packs/universal.js";
export { UNIVERSAL_SYSTEM_ID };
export declare const maximumModelSystems = 256;
/** An unavailable pin for this system is repairable only when it is secondary and unused. */
export declare function isRetiredDiagramSystem(id: string): boolean;
/** Qualified references that keep a secondary system pin live. */
export declare function qualifiedSystemReferenceIds(document: Pick<CompositionSource, "entities" | "relationships" | "views">, systemId: string): string[];
type CompositionSource = Pick<ModelDocument, "profile" | "systems"> & Partial<Pick<ModelDocument, "entities" | "relationships" | "views">> & {
    nativeSourceTypes?: readonly string[];
};
/** Historical SAFe catalogs remain available for their stored pins, not new-model discovery. */
export declare function isLegacySafeSystem(id: string): boolean;
/**
 * Explicit pins (document profile + systems[]) that composition cannot
 * resolve — the same availability semantics resolveSystems applies
 * (canonical/legacy-safe skip rules operate on auto-appended systems,
 * never on explicit pins). Doctor diagnosis reuses this so its retired
 * pin findings cannot diverge from editor composition.
 */
export declare function unavailablePinnedSystems(pins: readonly SystemPin[], availableProfiles: readonly Profile[]): SystemPin[];
/** Compose raw vocabulary packs for a model without modifying the document or the packs. */
export declare function composeModelProfile(document: CompositionSource, availableProfiles: readonly Profile[]): Profile;
