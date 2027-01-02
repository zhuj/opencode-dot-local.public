import type { NodeType, Profile } from "../contracts.js";
/** Use the registered origin, not the display name or a guessed namespace. */
export declare function isConceptType(profile: Profile, typeId: string): boolean;
export declare function objectConversionTargets(profile: Profile): NodeType[];
