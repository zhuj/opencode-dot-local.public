import type { Diagnostic, ModelDocument, Profile } from "../contracts.js";
import type { ObjectConversionNodeChange, ObjectConversionRelationshipChange, ObjectConversionRequest, ObjectConversionViewImpact } from "./contracts.js";
/** In-place identity changes preserve every placement; copies add new placements only where their types are eligible. */
export declare function projectConvertedViews(before: ModelDocument, proposed: ModelDocument, profile: Profile, request: ObjectConversionRequest, nodes: ObjectConversionNodeChange[], edges: ObjectConversionRelationshipChange[], diagnostics: Diagnostic[]): ObjectConversionViewImpact[];
