import type { ModelDocument, Profile } from "../contracts.js";
import "./identity-picker.css";
export declare function confirmRelationshipReversal(model: ModelDocument, profile: Profile, ids: string[]): Promise<boolean>;
