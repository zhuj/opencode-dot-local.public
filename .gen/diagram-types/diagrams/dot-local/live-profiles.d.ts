import type { NativeSourceDefinition, NativeSourceGroup } from "../../app/source-catalog.ts";
import type { Profile } from "../contracts.js";
export declare const sourceOwnerSystem: (group: NativeSourceGroup) => string;
/** Historical profiles supply paint and pins, not the live list of source types or relationships. */
export declare function liveSourceProfiles(definitions: readonly NativeSourceDefinition[]): Profile[];
