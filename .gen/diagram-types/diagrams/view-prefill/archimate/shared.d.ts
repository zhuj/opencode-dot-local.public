import type { DocumentationLink } from "../../contracts.js";
import type { PrefillStage } from "../contracts.js";
export declare const behavior: string[];
export declare const spine: string[];
export declare const performers: string[];
export declare const information: string[];
export declare const archimateSources: readonly DocumentationLink[];
/** ArchiMate 4 assigns active structure to roles, then roles to behavior. */
export declare function performerStages(from: string): PrefillStage[];
