import type { ModeledIntentReader } from "../../subsystems/workflows/intent-target-reader.ts";
import type { ModelSnapshot, Profile } from "../contracts.js";
import type { SourceObject } from "./storage-contracts.js";
export interface ModeledIntentObservation {
    snapshot: ModelSnapshot;
    profile: Profile;
    partial: boolean;
    /** Source inventory acquired with this model observation, before any optimistic projection. */
    sources?: readonly SourceObject[];
}
export interface ModeledIntentHost {
    model(id: string): Promise<ModeledIntentObservation>;
    source(modelId: string, type: string, id: string): Promise<SourceObject>;
}
/** Resolve the declared model scope and source owner; a projection never becomes a second owner. */
export declare function modeledIntentReader(host: ModeledIntentHost): ModeledIntentReader;
