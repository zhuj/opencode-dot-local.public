import { type DiagramView, type ModelDocument, type Profile } from "../contracts.js";
/** Route additions/retargeting and obstructed automatic paths; established valid/manual paths remain fixed. */
export declare function routeAddedConnections(document: ModelDocument, profile: Profile, before: DiagramView, candidate: DiagramView): Promise<{
    view: DiagramView;
    warnings: string[];
}>;
