import type { DiagramDisplayOptions, ModelDocument, Profile } from "../contracts.js";
/** Every input that can change the displayed paths or the routing quality assessment. */
export declare function liveRoutingSignature(document: ModelDocument, profile: Profile, viewId: string, display?: DiagramDisplayOptions): string;
