import { type DiagramView, type ModelDocument, type Profile } from "../contracts.js";
/** Stable insertion: existing bodies, port envelopes, and saved route corridors never move. */
export declare function placeAddedOccurrences(document: ModelDocument, profile: Profile, before: DiagramView, candidate: DiagramView): {
    view: DiagramView;
    warnings: string[];
};
